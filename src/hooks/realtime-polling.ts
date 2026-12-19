/**
 * Polling fallback controller for realtime subscriptions.
 *
 * Kept free of React/Supabase so the timing rules can be unit tested
 * directly:
 * - Polling runs only while realtime is not healthy. Once the channel
 *   reports SUBSCRIBED the timer stops; a channel error, timeout or
 *   close restarts it, so a dropped connection never leaves the board
 *   stale and a healthy one never pays for redundant requests.
 * - Polls never overlap. If a refresh is still running when the next
 *   tick (or a realtime event) arrives, one trailing refresh is queued
 *   instead of firing a second concurrent request, so responses cannot
 *   land out of order and overwrite fresher tickets with older ones.
 * - dispose() clears the timer and drops any queued refresh, so
 *   unmounting or switching restaurant cannot leak timers or fire a
 *   refresh for the previous restaurant.
 */
export type RealtimeChannelStatus =
  | 'SUBSCRIBED'
  | 'CHANNEL_ERROR'
  | 'TIMED_OUT'
  | 'CLOSED'
  | (string & {});

export type RealtimeConnectionMode = 'LIVE' | 'RECONNECTING' | 'POLLING';

/**
 * UI connection mode for a channel status, or null to leave the mode
 * unchanged (unknown/transient statuses). CLOSED counts as
 * RECONNECTING, same as CHANNEL_ERROR/TIMED_OUT: the channel is down
 * and fallback polling is running, so the badge must not keep
 * claiming "Realtime Live" (or plain polling, which is reserved for
 * when realtime was never attempted, e.g. PIN auth).
 */
export function connectionModeForChannelStatus(
  status: RealtimeChannelStatus
): RealtimeConnectionMode | null {
  if (status === 'SUBSCRIBED') return 'LIVE';
  if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
    return 'RECONNECTING';
  }
  return null;
}

export interface RealtimePollingController {
  /** Feed every Supabase channel status change through here. */
  handleChannelStatus: (status: RealtimeChannelStatus) => void;
  /** Ask for a refresh now (realtime event, manual retry, ...). */
  requestRefresh: () => void;
  /** True while the fallback timer is armed. */
  isPolling: () => boolean;
  /** Stop timers and ignore everything after this call. */
  dispose: () => void;
}

export function createRealtimePollingController(options: {
  pollIntervalMs: number;
  /** Whether a realtime subscription is even attempted. */
  realtimeEnabled: boolean;
  onRefresh: () => void | Promise<void>;
}): RealtimePollingController {
  const { realtimeEnabled, onRefresh } = options;
  // A non-positive/NaN interval would turn setInterval into a busy loop
  // hammering the API; fall back to the usual 5s cadence instead.
  const pollIntervalMs =
    Number.isFinite(options.pollIntervalMs) && options.pollIntervalMs > 0
      ? options.pollIntervalMs
      : 5000;

  let disposed = false;
  let realtimeHealthy = false;
  let hasConnectedOnce = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  let refreshInFlight = false;
  let trailingRefreshQueued = false;

  const runRefresh = async (): Promise<void> => {
    if (disposed) return;
    if (refreshInFlight) {
      trailingRefreshQueued = true;
      return;
    }
    refreshInFlight = true;
    try {
      await onRefresh();
    } catch {
      // A failed refresh must not kill the fallback loop; the next
      // tick (or realtime event) retries.
    } finally {
      refreshInFlight = false;
      if (trailingRefreshQueued && !disposed) {
        trailingRefreshQueued = false;
        void runRefresh();
      }
    }
  };

  const stopPolling = () => {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };

  const startPolling = () => {
    if (disposed || realtimeHealthy || timer !== null) return;
    timer = setInterval(() => {
      void runRefresh();
    }, pollIntervalMs);
  };

  // Until realtime proves itself healthy (or when it is not attempted
  // at all, e.g. PIN auth), polling is the only update path.
  startPolling();

  return {
    handleChannelStatus(status) {
      // When realtime is not attempted (PIN auth) polling is the only
      // update path, so a stray status must never stop it.
      if (disposed || !realtimeEnabled) return;
      if (status === 'SUBSCRIBED') {
        const wasHealthy = realtimeHealthy;
        const isReconnect = hasConnectedOnce && !wasHealthy;
        realtimeHealthy = true;
        hasConnectedOnce = true;
        stopPolling();
        // Catch up on anything missed while disconnected. The first
        // subscribe does not refetch (the board already loaded), and a
        // duplicate SUBSCRIBED on a healthy channel does not either.
        if (isReconnect) void runRefresh();
      } else if (
        status === 'CHANNEL_ERROR' ||
        status === 'TIMED_OUT' ||
        status === 'CLOSED'
      ) {
        realtimeHealthy = false;
        startPolling();
      }
    },
    requestRefresh() {
      void runRefresh();
    },
    isPolling() {
      return timer !== null;
    },
    dispose() {
      disposed = true;
      trailingRefreshQueued = false;
      stopPolling();
    },
  };
}

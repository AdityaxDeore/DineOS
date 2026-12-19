import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  connectionModeForChannelStatus,
  createRealtimePollingController,
} from '@/hooks/realtime-polling';

describe('createRealtimePollingController', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('polls while realtime is unavailable and stops once subscribed', async () => {
    const onRefresh = vi.fn();
    const controller = createRealtimePollingController({
      pollIntervalMs: 5000,
      realtimeEnabled: true,
      onRefresh,
    });

    expect(controller.isPolling()).toBe(true);
    await vi.advanceTimersByTimeAsync(15000);
    expect(onRefresh).toHaveBeenCalledTimes(3);

    controller.handleChannelStatus('SUBSCRIBED');
    expect(controller.isPolling()).toBe(false);
    // First subscribe does not refetch (the board already loaded), and
    // no poll ticks fire while realtime is healthy.
    await vi.advanceTimersByTimeAsync(30000);
    expect(onRefresh).toHaveBeenCalledTimes(3);

    controller.dispose();
  });

  it('resumes polling on disconnect and stops again on reconnect', async () => {
    const onRefresh = vi.fn();
    const controller = createRealtimePollingController({
      pollIntervalMs: 5000,
      realtimeEnabled: true,
      onRefresh,
    });

    controller.handleChannelStatus('SUBSCRIBED');
    await vi.advanceTimersByTimeAsync(0);
    onRefresh.mockClear();

    controller.handleChannelStatus('CHANNEL_ERROR');
    expect(controller.isPolling()).toBe(true);
    await vi.advanceTimersByTimeAsync(10000);
    expect(onRefresh).toHaveBeenCalledTimes(2);

    controller.handleChannelStatus('CLOSED');
    await vi.advanceTimersByTimeAsync(5000);
    expect(onRefresh).toHaveBeenCalledTimes(3);

    controller.handleChannelStatus('SUBSCRIBED');
    expect(controller.isPolling()).toBe(false);
    // Exactly one catch-up refresh for the disconnected window.
    expect(onRefresh).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(20000);
    expect(onRefresh).toHaveBeenCalledTimes(4);

    controller.dispose();
  });

  it('keeps polling when realtime is not attempted (PIN auth)', async () => {
    const onRefresh = vi.fn();
    const controller = createRealtimePollingController({
      pollIntervalMs: 5000,
      realtimeEnabled: false,
      onRefresh,
    });

    await vi.advanceTimersByTimeAsync(10000);
    expect(onRefresh).toHaveBeenCalledTimes(2);
    expect(controller.isPolling()).toBe(true);

    controller.dispose();
  });

  it('never overlaps refreshes and runs one trailing refresh', async () => {
    let release: () => void = () => {};
    const onRefresh = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        })
    );
    const controller = createRealtimePollingController({
      pollIntervalMs: 5000,
      realtimeEnabled: false,
      onRefresh,
    });

    // First tick starts a slow refresh; later ticks must not pile up.
    await vi.advanceTimersByTimeAsync(15000);
    expect(onRefresh).toHaveBeenCalledTimes(1);

    release();
    await vi.advanceTimersByTimeAsync(0);
    // Exactly one queued trailing refresh runs after it settles.
    expect(onRefresh).toHaveBeenCalledTimes(2);

    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(onRefresh).toHaveBeenCalledTimes(2);

    controller.dispose();
  });

  it('a failed refresh does not kill the polling loop', async () => {
    const onRefresh = vi
      .fn()
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValue(undefined);
    const controller = createRealtimePollingController({
      pollIntervalMs: 5000,
      realtimeEnabled: false,
      onRefresh,
    });

    await vi.advanceTimersByTimeAsync(10000);
    expect(onRefresh).toHaveBeenCalledTimes(2);
    expect(controller.isPolling()).toBe(true);

    controller.dispose();
  });

  it('ignores unknown statuses and statuses when realtime is disabled', async () => {
    const onRefresh = vi.fn();
    const controller = createRealtimePollingController({
      pollIntervalMs: 5000,
      realtimeEnabled: true,
      onRefresh,
    });
    controller.handleChannelStatus('JOINING');
    expect(controller.isPolling()).toBe(true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    controller.dispose();

    // PIN-auth style: polling is the only path, a stray SUBSCRIBED
    // must not stop it and leave the board stale.
    const pinRefresh = vi.fn();
    const pinController = createRealtimePollingController({
      pollIntervalMs: 5000,
      realtimeEnabled: false,
      onRefresh: pinRefresh,
    });
    pinController.handleChannelStatus('SUBSCRIBED');
    expect(pinController.isPolling()).toBe(true);
    await vi.advanceTimersByTimeAsync(10000);
    expect(pinRefresh).toHaveBeenCalledTimes(2);
    pinController.dispose();
  });

  it('falls back to a 5s interval for a non-positive poll interval', async () => {
    const onRefresh = vi.fn();
    const controller = createRealtimePollingController({
      pollIntervalMs: 0,
      realtimeEnabled: false,
      onRefresh,
    });
    await vi.advanceTimersByTimeAsync(4999);
    expect(onRefresh).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    controller.dispose();
  });

  it('dispose clears timers and drops queued refreshes', async () => {
    let release: () => void = () => {};
    const onRefresh = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        })
    );
    const controller = createRealtimePollingController({
      pollIntervalMs: 5000,
      realtimeEnabled: true,
      onRefresh,
    });

    await vi.advanceTimersByTimeAsync(10000);
    expect(onRefresh).toHaveBeenCalledTimes(1);

    controller.dispose();
    expect(controller.isPolling()).toBe(false);

    release();
    await vi.advanceTimersByTimeAsync(30000);
    expect(onRefresh).toHaveBeenCalledTimes(1);

    // Late channel events after unmount/restaurant switch do nothing.
    controller.handleChannelStatus('CHANNEL_ERROR');
    controller.requestRefresh();
    await vi.advanceTimersByTimeAsync(30000);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });
});

describe('connectionModeForChannelStatus', () => {
  it('maps CLOSED to RECONNECTING, not LIVE/POLLING', () => {
    // Regression: after a healthy subscribe, a CLOSED channel left
    // the badge on "Realtime Live" while fallback polling ran.
    let mode = connectionModeForChannelStatus('SUBSCRIBED');
    expect(mode).toBe('LIVE');
    mode = connectionModeForChannelStatus('CLOSED');
    expect(mode).toBe('RECONNECTING');
    // And it recovers on resubscribe.
    expect(connectionModeForChannelStatus('SUBSCRIBED')).toBe('LIVE');
  });

  it('maps CHANNEL_ERROR and TIMED_OUT to RECONNECTING', () => {
    expect(connectionModeForChannelStatus('CHANNEL_ERROR')).toBe('RECONNECTING');
    expect(connectionModeForChannelStatus('TIMED_OUT')).toBe('RECONNECTING');
  });

  it('leaves the mode unchanged for unknown statuses', () => {
    expect(connectionModeForChannelStatus('JOINING')).toBeNull();
  });
});

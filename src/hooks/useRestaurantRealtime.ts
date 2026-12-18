'use client';

import { useEffect, useRef, useState } from 'react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { createRealtimePollingController } from './realtime-polling';

export type RealtimeConnectionMode = 'LIVE' | 'RECONNECTING' | 'POLLING';

interface UseRestaurantRealtimeOptions {
  channelName: string;
  tables: string[];
  filter?: string;
  enabled?: boolean;
  enableRealtime?: boolean;
  pollIntervalMs?: number;
  onChange: () => void | Promise<void>;
}

export function useRestaurantRealtime({
  channelName,
  tables,
  filter,
  enabled = true,
  enableRealtime = true,
  pollIntervalMs = 6000,
  onChange,
}: UseRestaurantRealtimeOptions) {
  const [connectionMode, setConnectionMode] = useState<RealtimeConnectionMode>('POLLING');
  const onChangeRef = useRef(onChange);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tablesKey = tables.join(',');

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!enabled) return;

    const realtimeAttempted = enableRealtime && isSupabaseConfigured();

    // Polling only runs while realtime is not healthy; the controller
    // also serialises refreshes so polls and realtime events cannot
    // overlap and land out of order.
    const polling = createRealtimePollingController({
      pollIntervalMs,
      realtimeEnabled: realtimeAttempted,
      onRefresh: () => onChangeRef.current(),
    });

    const triggerDebounced = () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = setTimeout(() => {
        polling.requestRefresh();
      }, 300);
    };

    let cleanupRealtime: (() => void) | undefined;

    if (realtimeAttempted) {
      try {
        const supabase = createClient();
        const channel = supabase.channel(channelName);

        for (const table of tablesKey.split(',').filter(Boolean)) {
          channel.on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table,
              ...(filter ? { filter } : {}),
            },
            () => {
              triggerDebounced();
            }
          );
        }

        channel.subscribe((status) => {
          polling.handleChannelStatus(status);
          if (status === 'SUBSCRIBED') {
            setConnectionMode('LIVE');
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            setConnectionMode('RECONNECTING');
          } else if (status === 'CLOSED') {
            setConnectionMode('POLLING');
          }
        });

        cleanupRealtime = () => {
          supabase.removeChannel(channel);
        };
      } catch {
        // Realtime setup failed: the polling fallback is already
        // running and connectionMode is already 'POLLING'.
      }
    }

    return () => {
      polling.dispose();
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (cleanupRealtime) cleanupRealtime();
    };
  }, [channelName, enabled, enableRealtime, filter, pollIntervalMs, tablesKey]);

  return { connectionMode };
}

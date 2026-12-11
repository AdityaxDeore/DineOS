'use client';

import { useEffect, useRef, useState } from 'react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

export type RealtimeConnectionMode = 'LIVE' | 'RECONNECTING' | 'POLLING';

interface UseRestaurantRealtimeOptions {
  channelName: string;
  tables: string[];
  filter?: string;
  enabled?: boolean;
  enableRealtime?: boolean;
  pollIntervalMs?: number;
  onChange: () => void;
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

    const triggerDebounced = () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = setTimeout(() => {
        onChangeRef.current();
      }, 300);
    };

    const pollTimer = setInterval(() => {
      onChangeRef.current();
    }, pollIntervalMs);

    let cleanupRealtime: (() => void) | undefined;

    if (enableRealtime && isSupabaseConfigured()) {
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
        // Initial connectionMode is already 'POLLING'
      }
    }

    return () => {
      clearInterval(pollTimer);
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (cleanupRealtime) cleanupRealtime();
    };
  }, [channelName, enabled, enableRealtime, filter, pollIntervalMs, tablesKey]);

  return { connectionMode };
}

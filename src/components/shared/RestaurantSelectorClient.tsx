'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Building2 } from 'lucide-react';
import { Badge, Button, Card } from '@/components/ui/primitives';
import { DineOSLogo } from '@/components/shared/DineOSLogo';

interface MembershipOption {
  restaurantId: string;
  restaurantName: string;
  restaurantSlug: string;
  role: string;
  department: string | null;
}

export function RestaurantSelectorClient({
  userName,
  memberships,
}: {
  userName: string;
  memberships: MembershipOption[];
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const handleSelect = async (restaurantId: string) => {
    setBusyId(restaurantId);
    setError('');
    try {
      const res = await fetch('/api/auth/select-restaurant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restaurantId }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Failed to switch restaurant.');
        return;
      }
      router.push(json.redirectTo || '/admin');
      router.refresh();
    } catch {
      setError('Network error switching restaurant.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card className="w-full max-w-lg p-6 space-y-5">
      <div>
        <div className="mb-4">
          <Link href="/" className="inline-flex items-center" aria-label="DineOS home">
            <DineOSLogo variant="full" height={28} />
          </Link>
        </div>
        <p className="text-xs text-[#737373]">{userName}</p>
        <h1 className="mt-1 text-xl font-medium text-[#171717]">Select active restaurant</h1>
        <p className="mt-1 text-xs text-[#525252]">
          You have active memberships across multiple restaurants.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="space-y-2.5">
        {memberships.map((m) => (
          <button
            key={m.restaurantId}
            type="button"
            disabled={busyId !== null}
            onClick={() => handleSelect(m.restaurantId)}
            className="w-full flex items-center justify-between rounded-xl border border-[#171717]/10 bg-white p-4 text-left hover:border-[#c2410c]/40 transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#f4f4f5] text-[#525252]">
                <Building2 className="h-5 w-5" strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#171717] truncate">{m.restaurantName}</p>
                <p className="text-xs font-mono text-[#737373]">/{m.restaurantSlug}</p>
              </div>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <Badge tone="neutral">{m.role}</Badge>
              <ArrowRight className="h-4 w-4 text-[#737373]" strokeWidth={1.75} />
            </div>
          </button>
        ))}
      </div>

      <div className="border-t border-[#171717]/8 pt-4 flex items-center justify-between text-xs text-[#525252]">
        <Link href="/register" className="text-[#c2410c] hover:underline">
          + Register another restaurant
        </Link>
        <Button
          variant="ghost"
          size="sm"
          onClick={async () => {
            await fetch('/api/auth/logout', { method: 'POST' });
            router.push('/login');
          }}
        >
          Sign out
        </Button>
      </div>
    </Card>
  );
}

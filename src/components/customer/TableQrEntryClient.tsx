'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, MapPin, Phone, QrCode, Users } from 'lucide-react';
import { Badge, Button, Card, Input } from '@/components/ui/primitives';

interface TableQrEntryProps {
  restaurant: {
    name: string;
    slug: string;
    address: string;
    phone: string;
  };
  table: {
    tableNumber: string;
    section: string | null;
    capacity: number;
  };
  qrToken: string;
  activeSessionExists: boolean;
  allowGuestOrders: boolean;
  isSignedInUser: boolean;
  signedInName: string | null;
}

export function TableQrEntryClient({
  restaurant,
  table,
  qrToken,
  activeSessionExists,
  allowGuestOrders,
  isSignedInUser,
  signedInName,
}: TableQrEntryProps) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState(signedInName || '');
  const [joining, setJoining] = useState(isSignedInUser);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState('');

  const joinSession = async (nameOverride?: string) => {
    setJoining(true);
    setError('');
    try {
      const res = await fetch(
        `/api/r/${encodeURIComponent(restaurant.slug)}/table/${encodeURIComponent(qrToken)}/join`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            displayName: (nameOverride ?? displayName).trim() || undefined,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not join table session.');
        return;
      }
      setJoined(true);
      router.push('/customer/menu');
      router.refresh();
    } catch {
      setError('Network error joining table session.');
    } finally {
      setJoining(false);
    }
  };

  useEffect(() => {
    if (!isSignedInUser) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/r/${encodeURIComponent(restaurant.slug)}/table/${encodeURIComponent(qrToken)}/join`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ displayName: signedInName || undefined }),
          }
        );
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setError(json.error || 'Could not join table session.');
          setJoining(false);
          return;
        }
        setJoined(true);
        router.push('/customer/menu');
        router.refresh();
      } catch {
        if (!cancelled) {
          setError('Network error joining table session.');
          setJoining(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isSignedInUser, qrToken, restaurant.slug, router, signedInName]);

  return (
    <div className="min-h-screen bg-[#f7f4ee] px-4 py-12 flex items-center justify-center">
      <Card className="w-full max-w-md p-6 sm:p-8 space-y-6">
        <div className="space-y-2 border-b border-[#171717]/8 pb-5">
          <div className="flex items-center justify-between">
            <Badge tone="accent">Table {table.tableNumber}</Badge>
            <Badge tone={activeSessionExists ? 'blue' : 'green'}>
              {activeSessionExists ? 'Active group session' : 'Ready to seat'}
            </Badge>
          </div>
          <h1 className="text-2xl font-medium text-[#171717]">{restaurant.name}</h1>
          <div className="space-y-1 text-xs text-[#525252]">
            <p className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-[#737373]" strokeWidth={1.75} />
              {restaurant.address}
            </p>
            <p className="flex items-center gap-1.5">
              <Phone className="h-3.5 w-3.5 text-[#737373]" strokeWidth={1.75} />
              {restaurant.phone}
            </p>
            <p className="flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 text-[#737373]" strokeWidth={1.75} />
              {table.section || 'Main'} · Seating for {table.capacity}
            </p>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {joined ? (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>Table session verified. Opening menu...</span>
          </div>
        ) : !allowGuestOrders && !isSignedInUser ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              {restaurant.name} requires a signed-in RestroOS account to place table orders.
            </div>
            <Link
              href={`/login?next=${encodeURIComponent(`/r/${restaurant.slug}/table/${qrToken}`)}`}
              className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-[#c2410c] px-4 text-sm font-medium text-white hover:bg-[#9a3412] transition-colors"
            >
              Sign in to join Table {table.tableNumber}
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {!isSignedInUser && (
              <Input
                label="Your name at this table (optional)"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Ananya"
                hint="Helps your table friends recognize your orders and bill splits."
              />
            )}

            <Button
              onClick={() => joinSession()}
              loading={joining}
              className="w-full"
            >
              <QrCode className="h-4 w-4" strokeWidth={1.75} />
              {activeSessionExists ? 'Join table & view menu' : 'Start dining & view menu'}
            </Button>

            {!isSignedInUser && (
              <div className="text-center">
                <Link
                  href={`/login?next=${encodeURIComponent(`/r/${restaurant.slug}/table/${qrToken}`)}`}
                  className="text-xs font-medium text-[#c2410c] hover:underline"
                >
                  Sign in with your RestroOS account instead
                </Link>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}

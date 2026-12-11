'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { KeyRound, Lock, Mail } from 'lucide-react';
import { Button, Card, Input, Select } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

type LoginTab = 'PASSWORD' | 'MAGIC_LINK' | 'PIN';

interface PinStaffOption {
  memberId: string;
  fullName: string | null;
  role: string;
  department: string | null;
}

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();

  const nextPath = searchParams?.get('next');
  const errorParam = searchParams?.get('error');

  const [tab, setTab] = useState<LoginTab>('PASSWORD');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(
    errorParam === 'forbidden'
      ? 'You do not have permission to access that portal.'
      : errorParam === 'auth_callback_failed'
      ? 'Authentication link could not be verified. Please sign in again.'
      : ''
  );
  const [magicSent, setMagicSent] = useState(false);

  // Staff PIN mode state
  const [restaurantSlug, setRestaurantSlug] = useState('');
  const [staffOptions, setStaffOptions] = useState<PinStaffOption[]>([]);
  const [loadedRestaurantName, setLoadedRestaurantName] = useState('');
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [pin, setPin] = useState('');
  const [loadingStaff, setLoadingStaff] = useState(false);

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Sign-in failed.');
        return;
      }
      toast({ title: 'Signed in successfully', kind: 'success' });
      const target =
        !json.requiresSelection && nextPath && nextPath.startsWith('/') && !nextPath.startsWith('//')
          ? nextPath
          : json.redirectTo;
      router.push(target);
      router.refresh();
    } catch {
      setError('Network error while signing in.');
    } finally {
      setBusy(false);
    }
  };

  const handleMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!isSupabaseConfigured()) {
      setError('Supabase Auth is not configured in environment variables.');
      return;
    }
    setBusy(true);
    try {
      const supabase = createClient();
      const callbackUrl = `${window.location.origin}/api/auth/callback${
        nextPath ? `?next=${encodeURIComponent(nextPath)}` : ''
      }`;
      const { error: otpError } = await supabase.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: callbackUrl },
      });
      if (otpError) {
        setError(otpError.message);
        return;
      }
      setMagicSent(true);
      toast({ title: 'Sign-in link sent to your email', kind: 'success' });
    } catch {
      setError('Failed to send sign-in link.');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadStaffForSlug = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoadingStaff(true);
    try {
      const res = await fetch(
        `/api/auth/pin-login?slug=${encodeURIComponent(restaurantSlug.trim().toLowerCase())}`
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not load restaurant terminal staff.');
        setStaffOptions([]);
        return;
      }
      setLoadedRestaurantName(json.restaurantName);
      setStaffOptions(json.staff || []);
      if (json.staff?.length > 0) {
        setSelectedMemberId(json.staff[0].memberId);
      } else {
        setError('No active staff with PIN access found for this restaurant.');
      }
    } catch {
      setError('Failed to load staff roster.');
    } finally {
      setLoadingStaff(false);
    }
  };

  const handlePinLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await fetch('/api/auth/pin-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          restaurantSlug: restaurantSlug.trim().toLowerCase(),
          memberId: selectedMemberId,
          pin,
          deviceId: 'terminal-browser',
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'PIN verification failed.');
        return;
      }
      toast({ title: 'Terminal session unlocked', kind: 'success' });
      router.push(json.redirectTo || '/staff');
      router.refresh();
    } catch {
      setError('Network error verifying PIN.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f7f4ee] flex flex-col justify-center px-4 py-12">
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="text-center">
          <Link href="/" className="inline-flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#c2410c] text-sm font-semibold text-white">
              R
            </span>
            <span className="text-lg font-semibold text-[#171717]">RestroOS</span>
          </Link>
          <h1 className="mt-4 text-2xl font-medium tracking-tight text-[#171717]">
            Sign in to your account
          </h1>
          <p className="mt-1 text-sm text-[#525252]">
            Access is resolved automatically from your restaurant membership.
          </p>
        </div>

        <Card className="p-6">
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#f4f4f5] p-1">
            {[
              { id: 'PASSWORD', label: 'Password', icon: Lock },
              { id: 'MAGIC_LINK', label: 'Email link', icon: Mail },
              { id: 'PIN', label: 'Staff PIN', icon: KeyRound },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id as LoginTab);
                    setError('');
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-white text-[#171717] shadow-xs'
                      : 'text-[#525252] hover:text-[#171717]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {error && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
              {error}
            </div>
          )}

          {tab === 'PASSWORD' && (
            <form onSubmit={handlePasswordLogin} className="mt-5 space-y-4">
              <Input
                label="Work or customer email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@restaurant.com"
              />
              <Input
                label="Password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
              />
              <div className="flex items-center justify-end">
                <Link
                  href="/forgot-password"
                  className="text-xs font-medium text-[#c2410c] hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <Button type="submit" loading={busy} className="w-full">
                Sign in
              </Button>
            </form>
          )}

          {tab === 'MAGIC_LINK' && (
            <form onSubmit={handleMagicLink} className="mt-5 space-y-4">
              {magicSent ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800 space-y-2">
                  <p className="font-medium">Check your inbox</p>
                  <p>We sent a one-time sign-in link to {email}.</p>
                </div>
              ) : (
                <>
                  <Input
                    label="Email address"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@restaurant.com"
                  />
                  <Button type="submit" loading={busy} className="w-full">
                    Send sign-in link
                  </Button>
                </>
              )}
            </form>
          )}

          {tab === 'PIN' && (
            <div className="mt-5 space-y-4">
              {staffOptions.length === 0 ? (
                <form onSubmit={handleLoadStaffForSlug} className="space-y-4">
                  <Input
                    label="Restaurant slug"
                    required
                    value={restaurantSlug}
                    onChange={(e) => setRestaurantSlug(e.target.value)}
                    placeholder="spice-bistro"
                    hint="Enter your restaurant identifier to load active PIN-enabled staff."
                  />
                  <Button type="submit" loading={loadingStaff} className="w-full">
                    Load terminal staff
                  </Button>
                </form>
              ) : (
                <form onSubmit={handlePinLogin} className="space-y-4">
                  <div className="flex items-center justify-between text-xs text-[#525252]">
                    <span>Restaurant: {loadedRestaurantName}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setStaffOptions([]);
                        setPin('');
                      }}
                      className="text-[#c2410c] hover:underline"
                    >
                      Change
                    </button>
                  </div>
                  <Select
                    label="Staff member"
                    value={selectedMemberId}
                    onChange={(e) => setSelectedMemberId(e.target.value)}
                  >
                    {staffOptions.map((s) => (
                      <option key={s.memberId} value={s.memberId}>
                        {s.fullName || 'Staff'} ({s.role}
                        {s.department ? ` - ${s.department}` : ''})
                      </option>
                    ))}
                  </Select>
                  <Input
                    label="Personal 4-6 digit PIN"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                    placeholder="••••"
                  />
                  <Button type="submit" loading={busy} className="w-full">
                    Unlock portal
                  </Button>
                </form>
              )}
            </div>
          )}

          <div className="mt-6 border-t border-[#171717]/8 pt-4 text-center text-xs text-[#525252]">
            New restaurant owner?{' '}
            <Link href="/register" className="font-medium text-[#c2410c] hover:underline">
              Create your restaurant
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f7f4ee]" />}>
      <LoginFormContent />
    </Suspense>
  );
}

'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { CheckCircle2, KeyRound } from 'lucide-react';
import { Button, Card, Input, Spinner } from '@/components/ui/primitives';
import { DineOSLogo } from '@/components/shared/DineOSLogo';
import { useToast } from '@/components/ui/Toast';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

function ResetPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();

  const nextPath = searchParams?.get('next') || '';
  const safeNext = nextPath.startsWith('/') && !nextPath.startsWith('//') ? nextPath : '';
  const code = searchParams?.get('code');

  const [ready, setReady] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [updated, setUpdated] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    async function initRecovery() {
      if (!isSupabaseConfigured()) {
        if (active) {
          setError('Supabase Auth is not configured.');
          setReady(true);
        }
        return;
      }

      const supabase = createClient();

      // Handle PKCE ?code=... directly if Supabase redirected straight to /reset-password
      if (code) {
        const { error: exchangeErr } = await supabase.auth.exchangeCodeForSession(code);
        if (exchangeErr && active) {
          setError('This reset link is invalid or has expired. Please request a new one.');
        }
      }

      const { data } = await supabase.auth.getSession();
      if (active) {
        setHasSession(Boolean(data.session));
        setReady(true);
      }

      const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
        if (!active) return;
        if (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN') {
          setHasSession(Boolean(session));
          setError('');
          setReady(true);
        }
      });

      return () => sub.subscription.unsubscribe();
    }

    const cleanupPromise = initRecovery();
    return () => {
      active = false;
      void cleanupPromise.then((cleanup) => cleanup?.());
    };
  }, [code]);

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      const supabase = createClient();
      const { error: updateErr } = await supabase.auth.updateUser({ password: newPassword });
      if (updateErr) {
        setError(updateErr.message);
        return;
      }
      setUpdated(true);
      toast({ title: 'Password updated successfully', kind: 'success' });
      setTimeout(() => {
        router.push(safeNext || '/login');
        router.refresh();
      }, 1200);
    } catch {
      setError('Failed to update password. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f7f4ee] flex flex-col items-center justify-center gap-6 px-4 py-10 sm:py-12">
      <Link href="/" className="inline-flex items-center" aria-label="DineOS home">
        <DineOSLogo variant="full" height={36} />
      </Link>

      <Card className="w-full max-w-md p-5 sm:p-6">
        {!ready ? (
          <div className="py-6">
            <Spinner label="Verifying reset link..." />
          </div>
        ) : updated ? (
          <div className="space-y-4 text-center py-4">
            <CheckCircle2 className="mx-auto h-10 w-10 text-[#16a34a]" strokeWidth={1.75} />
            <h1 className="text-xl font-medium text-[#171717]">Password updated</h1>
            <p className="text-xs text-[#525252]">
              Your DineOS password has been changed. Redirecting you now...
            </p>
            <Link
              href={safeNext || '/login'}
              className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-[#c2410c] px-4 text-sm font-medium text-white hover:bg-[#9a3412] transition-colors"
            >
              {safeNext.startsWith('/invite/') ? 'Return to invitation' : 'Continue to sign in'}
            </Link>
          </div>
        ) : !hasSession ? (
          <div className="space-y-4 text-center py-3">
            <KeyRound className="mx-auto h-9 w-9 text-[#c2410c]" strokeWidth={1.75} />
            <h1 className="text-xl font-medium text-[#171717]">Reset link expired</h1>
            <p className="text-xs text-[#525252]">
              {error || 'Open the password reset link from your email, or request a fresh one.'}
            </p>
            <Link
              href={safeNext ? `/forgot-password?next=${encodeURIComponent(safeNext)}` : '/forgot-password'}
              className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-[#c2410c] px-4 text-sm font-medium text-white hover:bg-[#9a3412] transition-colors"
            >
              Request a new reset link
            </Link>
          </div>
        ) : (
          <>
            <h1 className="text-xl font-medium text-[#171717]">Set a new password</h1>
            <p className="mt-1 text-xs text-[#525252]">
              Choose a strong new password for your DineOS account.
            </p>

            {error && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleUpdatePassword} className="mt-5 space-y-4">
              <Input
                label="New password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 8 characters"
              />
              <Input
                label="Confirm new password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your new password"
              />
              <Button type="submit" loading={busy} className="w-full">
                Update password
              </Button>
            </form>
          </>
        )}

        <div className="mt-6 text-center text-xs text-[#525252]">
          <Link href={safeNext || '/login'} className="text-[#c2410c] hover:underline">
            {safeNext.startsWith('/invite/') ? 'Back to invitation' : 'Back to sign in'}
          </Link>
        </div>
      </Card>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f7f4ee]" />}>
      <ResetPasswordContent />
    </Suspense>
  );
}

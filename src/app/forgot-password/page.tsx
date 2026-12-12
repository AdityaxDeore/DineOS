'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button, Card, Input } from '@/components/ui/primitives';
import { DineOSLogo } from '@/components/shared/DineOSLogo';
import { useToast } from '@/components/ui/Toast';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

function ForgotPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const initialEmail = searchParams?.get('email') || '';
  const nextPath = searchParams?.get('next') || '';
  const safeNext = nextPath.startsWith('/') && !nextPath.startsWith('//') ? nextPath : '';
  const recoveryParam = searchParams?.get('recovery') === '1';

  const [email, setEmail] = useState(initialEmail);
  const [newPassword, setNewPassword] = useState('');
  const [isRecoveryMode, setIsRecoveryMode] = useState(recoveryParam);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsRecoveryMode(true);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const sendResetEmail = async () => {
    if (!email.trim() || resendCooldown > 0) return;
    setError('');
    if (!isSupabaseConfigured()) {
      setError('Supabase Auth is not configured.');
      return;
    }
    setBusy(true);
    try {
      const supabase = createClient();
      const recoveryTarget = `/forgot-password?recovery=1${
        safeNext ? `&next=${encodeURIComponent(safeNext)}` : ''
      }`;
      const callbackUrl = `${window.location.origin}/api/auth/callback?next=${encodeURIComponent(recoveryTarget)}`;
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: callbackUrl,
      });
      if (resetErr) {
        setError(resetErr.message);
        return;
      }
      setSent(true);
      setResendCooldown(60);
      toast({ title: 'Reset instructions sent', kind: 'success' });
    } catch {
      setError('Failed to send reset email.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendReset = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendResetEmail();
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const supabase = createClient();
      const { error: updateErr } = await supabase.auth.updateUser({ password: newPassword });
      if (updateErr) {
        setError(updateErr.message);
        return;
      }
      toast({ title: 'Password updated', kind: 'success' });
      router.push(safeNext || '/login');
      router.refresh();
    } catch {
      setError('Failed to update password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f7f4ee] flex flex-col items-center justify-center gap-6 px-4 py-12">
      <Link href="/" className="inline-flex items-center" aria-label="DineOS home">
        <DineOSLogo variant="full" height={36} />
      </Link>
      <Card className="w-full max-w-md p-6">
        <h1 className="text-xl font-medium text-[#171717]">
          {isRecoveryMode ? 'Choose a new password' : 'Reset your password'}
        </h1>
        <p className="mt-1 text-xs text-[#525252]">
          {isRecoveryMode
            ? 'Enter a strong new password for your DineOS account.'
            : 'Enter your account email and we will send a password recovery link.'}
        </p>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {isRecoveryMode ? (
          <form onSubmit={handleUpdatePassword} className="mt-5 space-y-4">
            <Input
              label="New password"
              type="password"
              minLength={8}
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <Button type="submit" loading={busy} className="w-full">
              Update password
            </Button>
          </form>
        ) : sent ? (
          <div className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800 space-y-3">
            <p>Recovery email sent to {email}. Check your inbox and follow the link.</p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={busy || resendCooldown > 0}
                onClick={sendResetEmail}
                className="font-medium text-[#c2410c] hover:underline disabled:opacity-60"
              >
                {busy
                  ? 'Sending...'
                  : resendCooldown > 0
                    ? `Resend email in ${resendCooldown}s`
                    : 'Resend recovery email'}
              </button>
              <span aria-hidden="true" className="text-emerald-700/50">·</span>
              <button
                type="button"
                onClick={() => {
                  setSent(false);
                  setResendCooldown(0);
                }}
                className="text-emerald-800 hover:underline"
              >
                Use a different email
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSendReset} className="mt-5 space-y-4">
            <Input
              label="Account email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@restaurant.com"
            />
            <Button type="submit" loading={busy} className="w-full">
              Send recovery link
            </Button>
          </form>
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

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f7f4ee]" />}>
      <ForgotPasswordContent />
    </Suspense>
  );
}

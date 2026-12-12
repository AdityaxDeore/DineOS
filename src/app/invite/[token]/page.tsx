'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { CheckCircle2, ShieldAlert } from 'lucide-react';
import { Badge, Button, Card, Input, Spinner } from '@/components/ui/primitives';
import { DineOSLogo } from '@/components/shared/DineOSLogo';
import { useToast } from '@/components/ui/Toast';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

interface InvitationPreview {
  id: string;
  restaurantName: string;
  restaurantSlug: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  role: string;
  department: string | null;
  effectiveStatus: string;
  expiresAt: string;
}

export default function AcceptInvitePage() {
  const params = useParams<{ token: string }>();
  const token = params?.token || '';
  const router = useRouter();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [invitation, setInvitation] = useState<InvitationPreview | null>(null);
  const [authUserEmail, setAuthUserEmail] = useState<string | null>(null);
  const [mode, setMode] = useState<'SIGNUP' | 'LOGIN'>('SIGNUP');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [verificationSent, setVerificationSent] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const handleResendVerification = async () => {
    if (!email.trim() || resendCooldown > 0) return;
    setError('');
    if (!isSupabaseConfigured()) {
      setError('Supabase Auth is not configured.');
      return;
    }
    setResending(true);
    try {
      const supabase = createClient();
      const { error: resendErr } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: {
          emailRedirectTo: `${window.location.origin}/api/auth/callback?next=/invite/${encodeURIComponent(token)}`,
        },
      });
      if (resendErr) {
        setError(resendErr.message);
        return;
      }
      setResendCooldown(60);
      toast({ title: 'Verification email resent', kind: 'success' });
    } catch {
      setError('Unable to resend verification email.');
    } finally {
      setResending(false);
    }
  };

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch(`/api/invitations/${encodeURIComponent(token)}`);
        const json = await res.json();
        if (!res.ok) {
          setError(json.error || 'Invitation not found.');
        } else {
          setInvitation(json.invitation);
          if (json.invitation?.email) {
            setEmail(json.invitation.email);
          }
        }
        if (isSupabaseConfigured()) {
          const supabase = createClient();
          const { data } = await supabase.auth.getUser();
          if (data.user) {
            setAuthUserEmail(data.user.email || data.user.phone || data.user.id);
          }
        }
      } catch {
        setError('Unable to load invitation details.');
      } finally {
        setLoading(false);
      }
    }
    if (token) load();
  }, [token]);

  const acceptNow = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await fetch(`/api/invitations/${encodeURIComponent(token)}/accept`, {
        method: 'POST',
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not accept invitation.');
        return;
      }
      toast({ title: 'Invitation accepted', kind: 'success' });
      router.push(json.redirectTo || '/staff');
      router.refresh();
    } catch {
      setError('Failed to accept invitation.');
    } finally {
      setBusy(false);
    }
  };

  const handleAuthAndAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!isSupabaseConfigured()) {
      setError('Supabase Auth is not configured.');
      return;
    }
    setBusy(true);
    try {
      const supabase = createClient();
      if (mode === 'LOGIN') {
        const { error: loginErr } = await supabase.auth.signInWithPassword({ email, password });
        if (loginErr) {
          setError(loginErr.message);
          setBusy(false);
          return;
        }
      } else {
        const { data, error: signupErr } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/api/auth/callback?next=/invite/${encodeURIComponent(token)}`,
            data: { full_name: invitation?.fullName || 'Staff Member' },
          },
        });
        if (signupErr) {
          setError(signupErr.message);
          setBusy(false);
          return;
        }
        if (!data.session) {
          setVerificationSent(true);
          setResendCooldown(60);
          toast({
            title: 'Verify your email first',
            msg: 'Check your inbox, confirm your email, and return to this link.',
            kind: 'info',
          });
          setBusy(false);
          return;
        }
      }
      await acceptNow();
    } catch {
      setError('Authentication failed.');
      setBusy(false);
    }
  };

  if (loading) return <Spinner label="Verifying invitation..." />;

  if (!invitation || invitation.effectiveStatus !== 'PENDING') {
    return (
      <div className="min-h-screen bg-[#f7f4ee] flex items-center justify-center px-4">
        <Card className="w-full max-w-md p-6 text-center space-y-3">
          <ShieldAlert className="mx-auto h-9 w-9 text-[#dc2626]" strokeWidth={1.75} />
          <h1 className="text-lg font-medium text-[#171717]">Invitation unavailable</h1>
          <p className="text-xs text-[#525252]">
            {error || `This invitation is ${invitation?.effectiveStatus?.toLowerCase() || 'invalid'}.`}
          </p>
          <Link href="/login" className="inline-block text-xs font-medium text-[#c2410c] hover:underline">
            Return to sign in
          </Link>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f7f4ee] flex flex-col items-center justify-center gap-6 px-4 py-12">
      <Link href="/" className="inline-flex items-center" aria-label="DineOS home">
        <DineOSLogo variant="full" height={34} />
      </Link>
      <Card className="w-full max-w-md p-6 space-y-5">
        <div className="space-y-1">
          <Badge tone="accent">{invitation.role}</Badge>
          <h1 className="text-xl font-medium text-[#171717]">
            Join {invitation.restaurantName}
          </h1>
          <p className="text-xs text-[#525252]">
            Invited as {invitation.fullName}
            {invitation.department ? ` · ${invitation.department}` : ''}
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 space-y-2">
            <p>{error}</p>
            {mode === 'LOGIN' && Boolean(email.trim()) && /confirm|verif/i.test(error) && (
              <button
                type="button"
                disabled={resending || resendCooldown > 0}
                onClick={handleResendVerification}
                className="font-medium text-[#c2410c] hover:underline disabled:opacity-60"
              >
                {resending
                  ? 'Sending...'
                  : resendCooldown > 0
                    ? `Resend verification email in ${resendCooldown}s`
                    : 'Resend verification email'}
              </button>
            )}
          </div>
        )}

        {verificationSent && !authUserEmail && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800 space-y-2">
            <p>
              Verification email sent to <span className="font-medium">{email}</span>. Confirm your
              email and return here to accept your invitation.
            </p>
            <button
              type="button"
              disabled={resending || resendCooldown > 0}
              onClick={handleResendVerification}
              className="font-medium text-[#c2410c] hover:underline disabled:opacity-60"
            >
              {resending
                ? 'Sending...'
                : resendCooldown > 0
                  ? `Resend verification email in ${resendCooldown}s`
                  : 'Resend verification email'}
            </button>
          </div>
        )}

        {authUserEmail ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>Signed in as {authUserEmail}</span>
            </div>
            <Button onClick={acceptNow} loading={busy} className="w-full">
              Accept invitation and open portal
            </Button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#f4f4f5] p-1">
              <button
                type="button"
                onClick={() => setMode('SIGNUP')}
                className={`rounded-md py-1.5 text-xs font-medium ${
                  mode === 'SIGNUP' ? 'bg-white text-[#171717] shadow-xs' : 'text-[#525252]'
                }`}
              >
                Create account
              </button>
              <button
                type="button"
                onClick={() => setMode('LOGIN')}
                className={`rounded-md py-1.5 text-xs font-medium ${
                  mode === 'LOGIN' ? 'bg-white text-[#171717] shadow-xs' : 'text-[#525252]'
                }`}
              >
                Existing account
              </button>
            </div>

            <form onSubmit={handleAuthAndAccept} className="space-y-4">
              <Input
                label="Email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                readOnly={Boolean(invitation.email)}
              />
              <Input
                label="Password"
                type="password"
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'SIGNUP' ? 'Create password (min 8 chars)' : 'Your password'}
              />
              {mode === 'LOGIN' && (
                <div className="flex items-center justify-end">
                  <Link
                    href={`/forgot-password?email=${encodeURIComponent(email)}&next=${encodeURIComponent(`/invite/${token}`)}`}
                    className="text-xs font-medium text-[#c2410c] hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
              )}
              <Button type="submit" loading={busy} className="w-full">
                {mode === 'SIGNUP' ? 'Create account & join' : 'Sign in & join'}
              </Button>
            </form>
          </>
        )}
      </Card>
    </div>
  );
}

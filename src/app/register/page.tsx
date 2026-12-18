'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Mail } from 'lucide-react';
import { Button, Card, Input, Select } from '@/components/ui/primitives';
import { DineOSLogo } from '@/components/shared/DineOSLogo';
import { useToast } from '@/components/ui/Toast';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

export default function RegisterPage() {
  const router = useRouter();
  const { toast } = useToast();

  const [step, setStep] = useState<'ACCOUNT' | 'VERIFY_EMAIL' | 'RESTAURANT'>('ACCOUNT');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [restaurantName, setRestaurantName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [restaurantType, setRestaurantType] = useState('DINE_IN');
  const [taxRatePercent, setTaxRatePercent] = useState('5');
  const [serviceChargePercent, setServiceChargePercent] = useState('0');

  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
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
    // Read the session already stored by the auth callback instead of making
    // another network request to Supabase just to initialise this form.
    // The registration API still verifies the user and confirmation server-side.
    supabase.auth.getSession().then(({ data }) => {
      const user = data.session?.user;
      if (user) {
        setFullName((prev) => prev || (user.user_metadata?.full_name as string) || '');
        setEmail(user.email || '');
        setStep(user.email_confirmed_at ? 'RESTAURANT' : 'VERIFY_EMAIL');
      }
    });
  }, []);

  const handleAccountSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!isSupabaseConfigured()) {
      setError('Supabase Auth is not configured in environment variables.');
      return;
    }
    setBusy(true);
    try {
      const supabase = createClient();
      const callbackUrl = `${window.location.origin}/api/auth/callback?next=/register`;
      const { data, error: signUpErr } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: callbackUrl,
          data: { full_name: fullName },
        },
      });
      if (signUpErr) {
        setError(signUpErr.message);
        return;
      }
      if (data.session && data.user?.email_confirmed_at) {
        setStep('RESTAURANT');
      } else {
        setResendCooldown(60);
        setStep('VERIFY_EMAIL');
      }
    } catch {
      setError('Unable to create account.');
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerification = async () => {
    if (!email || resendCooldown > 0) return;
    setError('');
    if (!isSupabaseConfigured()) {
      setError('Supabase Auth is not configured in environment variables.');
      return;
    }
    setResending(true);
    try {
      const supabase = createClient();
      const callbackUrl = `${window.location.origin}/api/auth/callback?next=/register`;
      const { error: resendErr } = await supabase.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: callbackUrl },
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

  const handleCreateRestaurant = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await fetch('/api/auth/register-restaurant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          restaurantName,
          slug,
          address,
          phone,
          email,
          currency,
          timezone,
          restaurantType,
          taxRatePercent: Number(taxRatePercent),
          serviceChargePercent: Number(serviceChargePercent),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not create restaurant.');
        return;
      }
      toast({ title: 'Restaurant workspace created', kind: 'success' });
      router.replace(json.redirectTo || '/admin');
    } catch {
      setError('Network error while creating restaurant.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f7f4ee] px-4 py-12">
      <div className="mx-auto w-full max-w-xl space-y-6">
        <div className="text-center">
          <Link href="/" className="inline-flex items-center justify-center" aria-label="DineOS home">
            <DineOSLogo variant="full" height={38} />
          </Link>
          <h1 className="mt-4 text-2xl font-medium tracking-tight text-[#171717]">
            Register your restaurant
          </h1>
          <p className="mt-1 text-sm text-[#525252]">
            Step {step === 'RESTAURANT' ? '2' : '1'} of 2 — Owner verification and workspace setup
          </p>
        </div>

        <Card className="p-6 sm:p-8">
          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
              {error}
            </div>
          )}

          {step === 'ACCOUNT' && (
            <form onSubmit={handleAccountSignup} className="auth-step-enter space-y-4">
              <Input
                label="Owner full name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Rajesh Sharma"
              />
              <Input
                label="Work email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@yourrestaurant.com"
              />
              <Input
                label="Password"
                type="password"
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
              />
              <Button type="submit" loading={busy} className="w-full">
                Continue to email verification
              </Button>
            </form>
          )}

          {step === 'VERIFY_EMAIL' && (
            <div className="auth-step-enter space-y-4 text-center py-4">
              <Mail className="mx-auto h-10 w-10 text-[#c2410c]" strokeWidth={1.75} />
              <h2 className="text-lg font-medium text-[#171717]">Verify your email address</h2>
              <p className="text-sm text-[#525252]">
                We sent a verification link to <span className="font-medium text-[#171717]">{email}</span>.
                Open the link to return here and complete your restaurant profile.
              </p>
              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-center gap-3 pt-1">
                <Button
                  variant="outline"
                  onClick={() => window.location.reload()}
                  className="w-full sm:w-auto"
                >
                  I have verified my email
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  loading={resending}
                  disabled={resendCooldown > 0}
                  onClick={handleResendVerification}
                  className="w-full sm:w-auto"
                >
                  {resendCooldown > 0
                    ? `Resend email in ${resendCooldown}s`
                    : 'Resend verification email'}
                </Button>
              </div>
            </div>
          )}

          {step === 'RESTAURANT' && (
            <form onSubmit={handleCreateRestaurant} className="auth-step-enter space-y-4">
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span>Verified owner account: {email}</span>
              </div>

              <Input
                label="Owner full name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Rajesh Sharma"
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Restaurant name"
                  required
                  value={restaurantName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setRestaurantName(val);
                    if (!slugEdited) setSlug(slugify(val));
                  }}
                  placeholder="Spice Bistro"
                />
                <Input
                  label="URL slug"
                  required
                  value={slug}
                  onChange={(e) => {
                    setSlugEdited(true);
                    setSlug(slugify(e.target.value));
                  }}
                  placeholder="spice-bistro"
                  hint={slug ? `/r/${slug}` : 'Lowercase letters & hyphens'}
                />
              </div>

              <Input
                label="Street address"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="42 MG Road, Bangalore, Karnataka 560001"
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Contact phone"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                />
                <Select
                  label="Restaurant type"
                  value={restaurantType}
                  onChange={(e) => setRestaurantType(e.target.value)}
                >
                  <option value="DINE_IN">Dine-in restaurant</option>
                  <option value="CAFE">Cafe & bakery</option>
                  <option value="FINE_DINING">Fine dining</option>
                  <option value="QSR">Quick service (QSR)</option>
                  <option value="BAR">Bar & lounge</option>
                </Select>
              </div>

              <div className="grid gap-4 sm:grid-cols-4">
                <Select label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
                  <option value="INR">INR (Rs.)</option>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR</option>
                </Select>
                <Input
                  label="Timezone"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                />
                <Input
                  label="Tax (%)"
                  type="number"
                  step="0.5"
                  min="0"
                  max="50"
                  value={taxRatePercent}
                  onChange={(e) => setTaxRatePercent(e.target.value)}
                />
                <Input
                  label="Service (%)"
                  type="number"
                  step="0.5"
                  min="0"
                  max="30"
                  value={serviceChargePercent}
                  onChange={(e) => setServiceChargePercent(e.target.value)}
                />
              </div>

              <Button type="submit" loading={busy} className="w-full">
                Create restaurant and open console
              </Button>
            </form>
          )}

          <div className="mt-6 border-t border-[#171717]/8 pt-4 text-center text-xs text-[#525252] space-x-2">
            <span>
              Already registered?{' '}
              <Link href="/login" className="font-medium text-[#c2410c] hover:underline">
                Sign in
              </Link>
            </span>
            <span aria-hidden="true">·</span>
            <Link href="/forgot-password" className="font-medium text-[#c2410c] hover:underline">
              Forgot password?
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}

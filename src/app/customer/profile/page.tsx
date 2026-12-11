'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LogOut, User } from 'lucide-react';
import { Button, Card, Input, Spinner } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';

interface ProfileState {
  id: string;
  email: string | null;
  fullName: string | null;
  phone: string | null;
}

export default function CustomerProfilePage() {
  const router = useRouter();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<ProfileState | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch('/api/customer/profile', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return null;
        return res.json();
      })
      .then((json) => {
        if (json?.profile) {
          setProfile(json.profile);
          setFullName(json.profile.fullName || '');
          setPhone(json.profile.phone || '');
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/customer/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, phone }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast({ title: json.error || 'Could not save profile', kind: 'error' });
        return;
      }
      setProfile(json.profile);
      toast({ title: 'Profile updated', kind: 'success' });
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  };

  if (loading) return <Spinner label="Loading account..." />;

  return (
    <div className="max-w-lg space-y-6">
      <div>
        <h1 className="text-2xl font-medium tracking-tight text-[#1f1b16]">Account &amp; profile</h1>
        <p className="text-xs text-[#5e554a]">
          Manage your RestroOS diner identity across visits
        </p>
      </div>

      {!profile ? (
        <Card className="p-6 space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium text-[#171717]">
            <User className="h-4 w-4 text-[#c2410c]" strokeWidth={1.75} />
            <span>Dining as a guest</span>
          </div>
          <p className="text-xs text-[#525252]">
            Sign in with your RestroOS account to save order history and digital receipts across
            restaurants.
          </p>
          <Link
            href="/login?next=/customer/profile"
            className="inline-flex min-h-10 items-center rounded-lg bg-[#c2410c] px-4 text-xs font-medium text-white"
          >
            Sign in or create account
          </Link>
        </Card>
      ) : (
        <Card className="p-6 space-y-5">
          <form onSubmit={handleSave} className="space-y-4">
            <Input label="Email" value={profile.email || ''} disabled />
            <Input
              label="Full name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
            <Input
              label="Phone number"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
            />
            <div className="flex items-center justify-between pt-2">
              <Button type="button" variant="outline" onClick={handleSignOut}>
                <LogOut className="h-4 w-4" strokeWidth={1.75} />
                Sign out
              </Button>
              <Button type="submit" loading={saving}>
                Save profile
              </Button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}

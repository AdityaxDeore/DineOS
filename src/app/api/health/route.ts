import { NextResponse } from 'next/server';
import { isDatabaseConfigured } from '@/lib/db';
import { isSmtpConfigured } from '@/lib/email/smtp';
import { isSupabaseServerConfigured } from '@/lib/supabase/server';

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: 'restro-os',
    timestamp: new Date().toISOString(),
    integrations: {
      database: isDatabaseConfigured(),
      supabase: isSupabaseServerConfigured(),
      smtp: isSmtpConfigured(),
      razorpay: Boolean(process.env.RAZORPAY_KEY_SECRET && process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID),
    },
  });
}

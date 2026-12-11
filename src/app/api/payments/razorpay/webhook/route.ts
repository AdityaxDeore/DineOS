import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/http/responses';
import { processRazorpayWebhook } from '@/services/payments';

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get('x-razorpay-signature') || '';
    const eventId = request.headers.get('x-razorpay-event-id');

    const result = await processRazorpayWebhook(rawBody, signature, eventId);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return jsonError(err);
  }
}

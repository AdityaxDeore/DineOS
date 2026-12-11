'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Download } from 'lucide-react';
import { Badge, Card, EmptyState, Spinner } from '@/components/ui/primitives';
import { formatDateTime, formatINR } from '@/lib/utils';

interface ReceiptDetailPayload {
  receipt: {
    id: string;
    receiptNumber: string;
    documentType: 'ORDER_CONFIRMATION' | 'PAYMENT_RECEIPT' | 'GST_TAX_INVOICE';
    generatedAt: string;
    snapshotData: {
      restaurant: {
        name: string;
        legalName?: string | null;
        gstin?: string | null;
        address: string;
        phone: string;
      };
      order: { orderNumber: number; tableNumber?: string | null };
      items: Array<{
        name: string;
        quantity: number;
        totalPricePaise: number;
        customizations?: string;
      }>;
      financials: {
        subtotalPaise: number;
        taxPaise: number;
        taxRatePercent: number;
        serviceChargePaise: number;
        discountPaise: number;
        totalPaise: number;
        paidPaise: number;
        paymentMethod?: string | null;
        paymentStatus: string;
      };
    };
  };
  signedPdfUrl: string | null;
}

export default function CustomerReceiptDetailPage() {
  const params = useParams<{ receiptId: string }>();
  const receiptId = params?.receiptId || '';
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<ReceiptDetailPayload | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!receiptId) return;
    fetch(`/api/receipts/${encodeURIComponent(receiptId)}`, { cache: 'no-store' })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) {
          setError(json.error || 'Receipt not found.');
          return;
        }
        setData(json);
      })
      .finally(() => setLoading(false));
  }, [receiptId]);

  if (loading) return <Spinner label="Loading receipt..." />;
  if (error || !data) {
    return (
      <EmptyState
        title="Receipt unavailable"
        subtitle={error || 'You do not have access to this receipt.'}
        action={
          <Link
            href="/customer/bills"
            className="inline-flex h-9 items-center rounded-lg bg-[#c2410c] px-4 text-xs font-medium text-white"
          >
            Back to bills
          </Link>
        }
      />
    );
  }

  const { receipt, signedPdfUrl } = data;
  const snap = receipt.snapshotData;

  return (
    <div className="max-w-xl mx-auto space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/customer/bills"
          className="inline-flex items-center gap-1 text-xs font-medium text-[#c2410c] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
          Back to bills &amp; receipts
        </Link>
        <a
          href={signedPdfUrl || `/api/receipts/${receipt.id}/pdf`}
          target={signedPdfUrl ? '_blank' : undefined}
          rel={signedPdfUrl ? 'noreferrer' : undefined}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#171717] px-3.5 text-xs font-medium text-white"
        >
          <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
          Download PDF
        </a>
      </div>

      <Card className="p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#171717]/8 pb-4">
          <div className="space-y-1">
            <Badge
              tone={
                receipt.documentType === 'GST_TAX_INVOICE'
                  ? 'green'
                  : receipt.documentType === 'PAYMENT_RECEIPT'
                  ? 'blue'
                  : 'amber'
              }
            >
              {receipt.documentType.replace(/_/g, ' ')}
            </Badge>
            <h1 className="text-xl font-semibold text-[#171717]">{snap.restaurant.name}</h1>
            {receipt.documentType === 'GST_TAX_INVOICE' && snap.restaurant.gstin && (
              <p className="font-mono text-xs text-[#525252]">
                {snap.restaurant.legalName} · GSTIN: {snap.restaurant.gstin}
              </p>
            )}
            <p className="text-xs text-[#737373]">{snap.restaurant.address}</p>
          </div>
          <div className="text-right text-xs">
            <p className="font-mono font-semibold text-[#171717]">{receipt.receiptNumber}</p>
            <p className="text-[#737373]">{formatDateTime(receipt.generatedAt)}</p>
          </div>
        </div>

        {snap.financials.paymentStatus !== 'SUCCESS' && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
            PAYMENT {snap.financials.paymentStatus} — Settle with waiter or UPI checkout
          </div>
        )}

        <div className="text-xs text-[#525252] flex justify-between">
          <span>Order #{snap.order.orderNumber}</span>
          <span>Table {snap.order.tableNumber || '—'}</span>
        </div>

        <div className="divide-y divide-[#171717]/8 text-sm">
          {snap.items.map((it, idx) => (
            <div key={idx} className="py-2.5 flex justify-between gap-3">
              <div>
                <p className="font-medium text-[#171717]">
                  {it.quantity}× {it.name}
                </p>
                {it.customizations && (
                  <p className="text-xs text-[#737373]">{it.customizations}</p>
                )}
              </div>
              <span className="font-mono tabular-nums">{formatINR(it.totalPricePaise)}</span>
            </div>
          ))}
        </div>

        <div className="border-t border-[#171717]/8 pt-3 space-y-1.5 text-xs text-[#525252]">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span className="font-mono tabular-nums">{formatINR(snap.financials.subtotalPaise)}</span>
          </div>
          <div className="flex justify-between">
            <span>Tax ({snap.financials.taxRatePercent}%)</span>
            <span className="font-mono tabular-nums">{formatINR(snap.financials.taxPaise)}</span>
          </div>
          {snap.financials.serviceChargePaise > 0 && (
            <div className="flex justify-between">
              <span>Service charge</span>
              <span className="font-mono tabular-nums">
                {formatINR(snap.financials.serviceChargePaise)}
              </span>
            </div>
          )}
          <div className="flex justify-between pt-1.5 text-sm font-semibold text-[#171717]">
            <span>Total</span>
            <span className="font-mono tabular-nums">{formatINR(snap.financials.totalPaise)}</span>
          </div>
          <div className="flex justify-between">
            <span>Amount paid ({snap.financials.paymentMethod || 'CASH'})</span>
            <span className="font-mono tabular-nums">{formatINR(snap.financials.paidPaise)}</span>
          </div>
        </div>
      </Card>
    </div>
  );
}

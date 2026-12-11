'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Banknote, RotateCcw } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  Select,
  Spinner,
} from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { formatDateTime, formatINR } from '@/lib/utils';

interface PaymentRow {
  id: string;
  orderId: string;
  orderNumber: number;
  amountPaise: number;
  refundedAmountPaise: number;
  method: string;
  status: string;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  failureReason: string | null;
  confirmedAt: string | null;
  createdAt: string;
}

export default function AdminPaymentsPage() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [status, setStatus] = useState('ALL');
  const [method, setMethod] = useState('ALL');
  const [refundTarget, setRefundTarget] = useState<PaymentRow | null>(null);
  const [refundRupees, setRefundRupees] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadPayments = useCallback(async () => {
    try {
      const params = new URLSearchParams({ status, method });
      const res = await fetch(`/api/admin/payments?${params.toString()}`, { cache: 'no-store' });
      const json = await res.json();
      if (res.ok) setPayments(json.payments || []);
    } finally {
      setLoading(false);
    }
  }, [method, status]);

  useEffect(() => {
    const t = setTimeout(() => void loadPayments(), 0);
    return () => clearTimeout(t);
  }, [loadPayments]);

  const handleConfirmCash = async (orderId: string) => {
    const res = await fetch(`/api/staff/orders/${orderId}/confirm-cash`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const json = await res.json();
    if (!res.ok) {
      toast({ title: json.error || 'Could not confirm cash', kind: 'error' });
      return;
    }
    toast({ title: 'Cash collection confirmed', kind: 'success' });
    await loadPayments();
  };

  const handleRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/payments/${refundTarget.id}/refund`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountPaise: Math.round(Number(refundRupees) * 100),
          reason: refundReason,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast({ title: json.error || 'Refund failed', kind: 'error' });
        return;
      }
      toast({ title: 'Refund recorded', kind: 'success' });
      setRefundTarget(null);
      await loadPayments();
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <Spinner label="Loading payment transactions..." />;

  const netSettledPaise = payments
    .filter((p) => p.status === 'SUCCESS' || p.status === 'PARTIALLY_REFUNDED')
    .reduce((s, p) => s + Math.max(0, p.amountPaise - p.refundedAmountPaise), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-medium text-[#171717]">Payments &amp; settlements</h1>
          <p className="text-sm text-[#525252]">
            Net verified collections in current filter: {formatINR(netSettledPaise)}
          </p>
        </div>

        <div className="flex gap-2">
          <Select aria-label="Filter payment status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="ALL">All statuses</option>
            <option value="SUCCESS">Success</option>
            <option value="PENDING">Pending</option>
            <option value="FAILED">Failed</option>
            <option value="PARTIALLY_REFUNDED">Partially refunded</option>
            <option value="REFUNDED">Refunded</option>
          </Select>
          <Select aria-label="Filter payment method" value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="ALL">All methods</option>
            <option value="UPI">UPI</option>
            <option value="CASH">Cash</option>
            <option value="CARD">Card</option>
          </Select>
        </div>
      </div>

      {payments.length === 0 ? (
        <EmptyState title="No payment records" subtitle="Transactions appear as orders are placed and settled." />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Payment ledger</caption>
              <thead className="bg-[#fafafa] text-xs font-medium text-[#737373] border-b border-[#171717]/8">
                <tr>
                  <th scope="col" className="px-4 py-3">Order</th>
                  <th scope="col" className="px-4 py-3">Method</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                  <th scope="col" className="px-4 py-3">Amount</th>
                  <th scope="col" className="px-4 py-3">Reference</th>
                  <th scope="col" className="px-4 py-3">Timestamp</th>
                  <th scope="col" className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#171717]/8">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-[#fafafa]">
                    <td className="px-4 py-3 font-mono font-semibold">#{p.orderNumber}</td>
                    <td className="px-4 py-3">
                      <Badge tone="neutral">{p.method}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        tone={
                          p.status === 'SUCCESS'
                            ? 'green'
                            : p.status === 'PENDING'
                            ? 'amber'
                            : p.status === 'FAILED'
                            ? 'red'
                            : 'blue'
                        }
                      >
                        {p.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums">
                      {formatINR(p.amountPaise)}
                      {p.refundedAmountPaise > 0 && (
                        <span className="block text-[11px] text-[#dc2626]">
                          Refunded {formatINR(p.refundedAmountPaise)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[#525252]">
                      {p.razorpayPaymentId || p.razorpayOrderId || p.failureReason || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#525252]">
                      {formatDateTime(p.confirmedAt || p.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      {p.status === 'PENDING' && p.method === 'CASH' && (
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => void handleConfirmCash(p.orderId)}
                        >
                          <Banknote className="h-3.5 w-3.5" strokeWidth={1.75} />
                          Confirm cash
                        </Button>
                      )}
                      {(p.status === 'SUCCESS' || p.status === 'PARTIALLY_REFUNDED') && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setRefundTarget(p);
                            setRefundRupees(
                              ((p.amountPaise - p.refundedAmountPaise) / 100).toFixed(2)
                            );
                            setRefundReason('');
                          }}
                        >
                          <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                          Refund
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal
        isOpen={Boolean(refundTarget)}
        onClose={() => setRefundTarget(null)}
        title={`Record refund for Order #${refundTarget?.orderNumber || ''}`}
      >
        <form onSubmit={handleRefund} className="space-y-4">
          <Input
            label="Refund amount (Rs.)"
            type="number"
            step="0.01"
            min="1"
            required
            value={refundRupees}
            onChange={(e) => setRefundRupees(e.target.value)}
          />
          <Input
            label="Reason"
            required
            value={refundReason}
            onChange={(e) => setRefundReason(e.target.value)}
            placeholder="Item unavailable / customer adjustment"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRefundTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={submitting}>
              Record refund
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download, Receipt } from 'lucide-react';
import { Badge, Button, Card, EmptyState, Spinner } from '@/components/ui/primitives';
import { formatDateTime, formatINR } from '@/lib/utils';

interface AdminReceiptRow {
  id: string;
  receiptNumber: string;
  documentType: 'ORDER_CONFIRMATION' | 'PAYMENT_RECEIPT' | 'GST_TAX_INVOICE';
  generatedAt: string;
  snapshotData: {
    order: { orderNumber: number; tableNumber?: string | null };
    financials: { totalPaise: number; paymentStatus: string; paymentMethod?: string | null };
  };
}

export default function AdminReceiptsPage() {
  const [loading, setLoading] = useState(true);
  const [receipts, setReceipts] = useState<AdminReceiptRow[]>([]);
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const loadReceipts = useCallback(async () => {
    try {
      const params = new URLSearchParams({ scope: 'admin' });
      if (search.trim()) params.set('search', search.trim());
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      const res = await fetch(`/api/receipts?${params.toString()}`, { cache: 'no-store' });
      const json = await res.json();
      if (res.ok) setReceipts(json.receipts || []);
    } finally {
      setLoading(false);
    }
  }, [from, search, to]);

  useEffect(() => {
    const t = setTimeout(() => void loadReceipts(), 0);
    return () => clearTimeout(t);
  }, [loadReceipts]);

  if (loading) return <Spinner label="Loading digital receipts..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-medium text-[#171717]">Digital receipts &amp; invoices</h1>
        <p className="text-sm text-[#525252]">
          Immutable receipt snapshots and server-generated PDF downloads
        </p>
      </div>

      <Card className="p-4 grid gap-3 sm:grid-cols-4">
        <input
          type="search"
          aria-label="Search receipts"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Receipt #, Order #, or Table..."
          className="h-10 rounded-lg border border-[#171717]/15 px-3 text-sm"
        />
        <input
          type="date"
          aria-label="From date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          className="h-10 rounded-lg border border-[#171717]/15 px-3 text-sm"
        />
        <input
          type="date"
          aria-label="To date"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          className="h-10 rounded-lg border border-[#171717]/15 px-3 text-sm"
        />
        <Button variant="outline" onClick={() => void loadReceipts()}>
          Filter receipts
        </Button>
      </Card>

      {receipts.length === 0 ? (
        <EmptyState
          icon={<Receipt className="h-8 w-8" strokeWidth={1.5} />}
          title="No receipts found"
          subtitle="Receipts are generated automatically when orders are placed and updated upon payment."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Restaurant receipts archive</caption>
              <thead className="bg-[#fafafa] text-xs font-medium text-[#737373] border-b border-[#171717]/8">
                <tr>
                  <th scope="col" className="px-4 py-3">Receipt #</th>
                  <th scope="col" className="px-4 py-3">Document type</th>
                  <th scope="col" className="px-4 py-3">Order / Table</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                  <th scope="col" className="px-4 py-3">Total</th>
                  <th scope="col" className="px-4 py-3">Generated</th>
                  <th scope="col" className="px-4 py-3 text-right">PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#171717]/8">
                {receipts.map((r) => (
                  <tr key={r.id} className="hover:bg-[#fafafa]">
                    <td className="px-4 py-3 font-mono font-semibold">{r.receiptNumber}</td>
                    <td className="px-4 py-3">
                      <Badge
                        tone={
                          r.documentType === 'GST_TAX_INVOICE'
                            ? 'green'
                            : r.documentType === 'PAYMENT_RECEIPT'
                            ? 'blue'
                            : 'amber'
                        }
                      >
                        {r.documentType.replace(/_/g, ' ')}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#525252]">
                      #{r.snapshotData.order.orderNumber} · Table{' '}
                      {r.snapshotData.order.tableNumber || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        tone={
                          r.snapshotData.financials.paymentStatus === 'SUCCESS' ? 'green' : 'amber'
                        }
                      >
                        {r.snapshotData.financials.paymentStatus}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums font-medium">
                      {formatINR(r.snapshotData.financials.totalPaise)}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#525252]">
                      {formatDateTime(r.generatedAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <a
                        href={`/api/receipts/${r.id}/pdf`}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#171717]/15 px-3 text-xs font-medium text-[#171717] hover:bg-[#f4f4f5]"
                      >
                        <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                        PDF
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

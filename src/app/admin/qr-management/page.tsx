'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import QRCode from 'qrcode';
import { Archive, Download, ExternalLink, FileText, RefreshCw } from 'lucide-react';
import { Badge, Button, Card, EmptyState, Spinner } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';

interface TableRow {
  id: string;
  tableNumber: string;
  section: string | null;
  capacity: number;
  qrToken: string;
  isActive: boolean;
}

export default function AdminQrManagementPage() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [tables, setTables] = useState<TableRow[]>([]);
  const [restaurantSlug, setRestaurantSlug] = useState('');
  const [qrPreviews, setQrPreviews] = useState<Record<string, string>>({});
  const [regenId, setRegenId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const res = await fetch('/api/tables');
      const json = await res.json();
      if (res.ok) {
        const list: TableRow[] = json.tables || [];
        const slug: string = json.restaurantSlug || '';
        setTables(list);
        setRestaurantSlug(slug);

        const entries = await Promise.all(
          list.map(async (t) => {
            const url = `${window.location.origin}/r/${slug}/table/${t.qrToken}`;
            const dataUrl = await QRCode.toDataURL(url, { width: 220, margin: 1 });
            return [t.id, dataUrl] as const;
          })
        );
        setQrPreviews(Object.fromEntries(entries));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRegenerate = async (table: TableRow) => {
    setRegenId(table.id);
    try {
      const res = await fetch(`/api/tables/${table.id}/regenerate-qr`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok) {
        toast({ title: json.error || 'Could not regenerate token', kind: 'error' });
        return;
      }
      toast({
        title: `New QR token issued for Table ${table.tableNumber}`,
        msg: 'Previous printed QR codes for this table are now invalid.',
        kind: 'success',
      });
      await loadData();
    } finally {
      setRegenId(null);
    }
  };

  if (loading) return <Spinner label="Generating QR previews..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-medium text-[#171717]">QR code management</h1>
          <p className="text-sm text-[#525252]">
            Permanent cryptographic table URLs, bulk downloads, and printable sticker sheets
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <a
            href="/api/tables/qr-bundle?format=zip"
            download={`${restaurantSlug || 'restaurant'}-qr-pack.zip`}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#171717]/15 bg-white px-3.5 text-xs font-medium text-[#171717] hover:bg-[#f4f4f5]"
          >
            <Archive className="h-3.5 w-3.5" strokeWidth={1.75} />
            Download all (ZIP)
          </a>
          <a
            href="/api/tables/qr-bundle?format=pdf"
            download={`${restaurantSlug || 'restaurant'}-table-stickers.pdf`}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#c2410c] px-3.5 text-xs font-medium text-white hover:bg-[#9a3412]"
          >
            <FileText className="h-3.5 w-3.5" strokeWidth={1.75} />
            Printable sticker sheet (PDF)
          </a>
        </div>
      </div>

      {tables.length === 0 ? (
        <EmptyState
          title="No tables available"
          subtitle="Create dining tables first to generate printable QR codes."
          action={
            <Link href="/admin/tables">
              <Button>Go to tables</Button>
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {tables.map((t) => {
            const path = `/r/${restaurantSlug}/table/${t.qrToken}`;
            return (
              <Card key={t.id} className="p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold text-[#171717]">Table {t.tableNumber}</p>
                      <p className="text-xs text-[#737373]">
                        {t.section || 'Main'} · {t.capacity} seats
                      </p>
                    </div>
                    <Badge tone={t.isActive ? 'green' : 'red'}>
                      {t.isActive ? 'Active' : 'Disabled'}
                    </Badge>
                  </div>

                  {qrPreviews[t.id] && (
                    <div className="flex justify-center rounded-xl border border-[#171717]/8 bg-[#fafafa] p-3">
                      <Image
                        src={qrPreviews[t.id]}
                        alt={`QR code for Table ${t.tableNumber}`}
                        width={160}
                        height={160}
                        unoptimized
                        className="h-40 w-40 rounded-lg bg-white p-1"
                      />
                    </div>
                  )}

                  <p className="truncate rounded-md bg-[#f4f4f5] px-2 py-1 text-[11px] font-mono text-[#525252]">
                    {path}
                  </p>
                </div>

                <div className="space-y-2 border-t border-[#171717]/8 pt-3">
                  <div className="grid grid-cols-2 gap-2">
                    <a
                      href={`/api/tables/${t.id}/qr?format=png`}
                      download={`table-${t.tableNumber}-qr.png`}
                      className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-[#171717]/15 text-xs font-medium text-[#171717] hover:bg-[#f4f4f5]"
                    >
                      <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                      PNG
                    </a>
                    <a
                      href={`/api/tables/${t.id}/qr?format=svg`}
                      download={`table-${t.tableNumber}-qr.svg`}
                      className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-[#171717]/15 text-xs font-medium text-[#171717] hover:bg-[#f4f4f5]"
                    >
                      <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                      SVG
                    </a>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      loading={regenId === t.id}
                      onClick={() => handleRegenerate(t)}
                      className="text-xs"
                    >
                      <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Regenerate
                    </Button>
                    <Link
                      href={path}
                      target="_blank"
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#c2410c] hover:underline"
                    >
                      Test scan
                      <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                    </Link>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

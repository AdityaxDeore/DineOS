'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ClipboardList, RefreshCw } from 'lucide-react';
import { Badge, Card, EmptyState, Spinner } from '@/components/ui/primitives';
import { useRestaurantRealtime } from '@/hooks/useRestaurantRealtime';
import { formatDateTime, formatINR } from '@/lib/utils';
import { ORDER_STATUS_LABELS, type OrderStatus } from '@/services/orders/logic';

interface CustomerOrderRow {
  id: string;
  restaurantName: string;
  tableNumber: string | null;
  tableSessionId: string | null;
  orderNumber: number;
  status: OrderStatus;
  totalAmountPaise: number;
  paymentStatus: string;
  createdAt: string;
  items: Array<{
    id: string;
    itemNameSnapshot: string;
    quantity: number;
  }>;
}

function statusTone(status: OrderStatus) {
  if (status === 'CANCELLED') return 'red';
  if (status === 'READY' || status === 'SERVED' || status === 'COMPLETED') return 'green';
  if (status === 'PREPARING' || status === 'ACCEPTED') return 'blue';
  return 'amber';
}

export default function CustomerOrdersPage() {
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<CustomerOrderRow[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    try {
      const res = await fetch('/api/customer/orders', { cache: 'no-store' });
      const json = await res.json();
      if (res.ok) {
        setOrders(json.orders || []);
        setActiveSessionId(json.activeSessionId || null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  useRestaurantRealtime({
    channelName: `customer-orders-${activeSessionId || 'user'}`,
    tables: ['orders'],
    filter: activeSessionId ? `table_session_id=eq.${activeSessionId}` : undefined,
    enabled: Boolean(activeSessionId),
    pollIntervalMs: 8000,
    onChange: loadOrders,
  });

  if (loading) return <Spinner label="Loading your orders..." />;

  if (orders.length === 0) {
    return (
      <EmptyState
        icon={<ClipboardList className="h-8 w-8" strokeWidth={1.5} />}
        title="No orders yet"
        subtitle="Orders placed from your table session or signed-in account appear here."
        action={
          <Link
            href="/customer/menu"
            className="inline-flex min-h-10 items-center rounded-lg bg-[#c2410c] px-4 text-xs font-medium text-white"
          >
            Browse menu
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-medium tracking-tight text-[#1f1b16]">Your orders</h1>
          <p className="text-xs text-[#5e554a]">
            Live kitchen progress and historical dining orders
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadOrders()}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#171717]/12 bg-white px-3 text-xs font-medium text-[#525252] hover:bg-[#fafafa]"
        >
          <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
          Refresh
        </button>
      </div>

      <div className="grid gap-4">
        {orders.map((order) => (
          <Link key={order.id} href={`/customer/orders/${order.id}`} className="block">
            <Card className="p-5 hover:border-[#c2410c]/40 transition-colors">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-[#171717]">
                      Order #{order.orderNumber}
                    </span>
                    <Badge tone={statusTone(order.status)}>
                      {ORDER_STATUS_LABELS[order.status] || order.status}
                    </Badge>
                    <Badge tone={order.paymentStatus === 'SUCCESS' ? 'green' : 'amber'}>
                      {order.paymentStatus === 'SUCCESS' ? 'Paid' : `Payment ${order.paymentStatus}`}
                    </Badge>
                  </div>
                  <p className="text-xs text-[#525252]">
                    {order.restaurantName}
                    {order.tableNumber ? ` · Table ${order.tableNumber}` : ''} ·{' '}
                    {formatDateTime(order.createdAt)}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-semibold tabular-nums text-[#171717]">
                    {formatINR(order.totalAmountPaise)}
                  </span>
                  <ArrowRight className="h-4 w-4 text-[#737373]" strokeWidth={1.75} />
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5 text-xs text-[#525252]">
                {order.items.map((item) => (
                  <span
                    key={item.id}
                    className="rounded-md bg-[#f4f4f5] px-2 py-0.5 text-[11px] font-medium"
                  >
                    {item.quantity}× {item.itemNameSnapshot}
                  </span>
                ))}
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}

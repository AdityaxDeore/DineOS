import Link from 'next/link';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Circle,
  QrCode,
  Settings,
  ShoppingBag,
  Table2,
  Users,
  Utensils,
} from 'lucide-react';
import { requirePortalPageAccess } from '@/lib/auth/session';
import { requireSupabaseDb, throwSupabaseError, unwrapMaybe } from '@/lib/db';
import { mapRestaurant } from '@/lib/supabase/mappers';
import { formatINR } from '@/lib/utils';
import { getAdminOverviewMetrics } from '@/services/analytics';
import type { DbRestaurantRow } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function AdminOverviewPage() {
  const actor = await requirePortalPageAccess(['OWNER', 'MANAGER'], '/admin');
  const db = requireSupabaseDb();

  const [restaurantRow, staffCountRes, menuCountRes, openAlertRes, metrics] =
    await Promise.all([
      unwrapMaybe(
        await db.from('restaurants').select('*').eq('id', actor.restaurantId).maybeSingle<DbRestaurantRow>(),
        'adminOverviewRestaurant'
      ),
      db
        .from('restaurant_members')
        .select('id', { count: 'exact', head: true })
        .eq('restaurant_id', actor.restaurantId)
        .eq('status', 'ACTIVE'),
      db
        .from('menu_items')
        .select('id', { count: 'exact', head: true })
        .eq('restaurant_id', actor.restaurantId)
        .eq('is_archived', false),
      db
        .from('alerts')
        .select('id', { count: 'exact', head: true })
        .eq('restaurant_id', actor.restaurantId)
        .eq('status', 'OPEN'),
      getAdminOverviewMetrics(actor.restaurantId),
    ]);

  if (staffCountRes.error) throwSupabaseError(staffCountRes.error, 'adminOverviewStaffCount');
  if (menuCountRes.error) throwSupabaseError(menuCountRes.error, 'adminOverviewMenuCount');
  if (openAlertRes.error) throwSupabaseError(openAlertRes.error, 'adminOverviewAlertCount');

  const restaurant = restaurantRow ? mapRestaurant(restaurantRow) : null;
  const staffCount = staffCountRes.count ?? 0;
  const menuCount = menuCountRes.count ?? 0;
  const openAlertCount = openAlertRes.count ?? 0;

  const progress = restaurant?.onboardingProgress;
  const checklist = [
    {
      label: 'Restaurant profile and tax rules',
      done: Boolean(progress?.profileCompleted),
      href: '/admin/settings',
    },
    {
      label: 'Configure dining tables',
      done: metrics.totalTablesCount > 0,
      href: '/admin/tables',
    },
    {
      label: 'Download and place table QR codes',
      done: Boolean(progress?.qrGenerated),
      href: '/admin/qr-management',
    },
    {
      label: 'Invite floor and kitchen staff',
      done: staffCount > 1 || Boolean(progress?.staffInvited),
      href: '/admin/staff',
    },
    {
      label: 'Add menu categories and dishes',
      done: menuCount > 0,
      href: '/admin/menu',
    },
    {
      label: 'Configure ingredients & low-stock alerts',
      done: Boolean(progress?.inventoryConfigured),
      href: '/admin/inventory',
    },
  ];

  const completedSteps = checklist.filter((c) => c.done).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-medium tracking-tight text-[#171717]">
            {restaurant?.name || actor.restaurantName}
          </h1>
          <p className="text-sm text-[#525252]">
            Live operational overview, verified revenue, and onboarding readiness
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/analytics"
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#171717]/15 bg-white px-3.5 text-xs font-medium text-[#171717] hover:bg-[#fafafa]"
          >
            <BarChart3 className="h-4 w-4 text-[#c2410c]" strokeWidth={1.75} />
            Analytics
          </Link>
          <Link
            href="/admin/qr-management"
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#c2410c] px-4 text-xs font-medium text-white hover:bg-[#9a3412] transition-colors"
          >
            <QrCode className="h-4 w-4" strokeWidth={1.75} />
            Manage table QRs
          </Link>
        </div>
      </div>

      {/* Real Database KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Today's verified revenue",
            value: formatINR(metrics.todayRevenuePaise),
            sub: `${metrics.todayOrders} order(s) today`,
          },
          {
            label: 'Active dining tables',
            value: `${metrics.activeTablesCount} / ${metrics.totalTablesCount}`,
            sub: `${metrics.pendingOrdersCount} active kitchen/floor orders`,
          },
          {
            label: 'Average order value',
            value: formatINR(metrics.averageOrderValuePaise),
            sub: `${metrics.pendingPaymentsCount} unpaid (${formatINR(metrics.pendingPaymentsAmountPaise)})`,
          },
          {
            label: 'Stock & guest health',
            value:
              metrics.averageRating !== null ? `${metrics.averageRating} / 5 ★` : 'No ratings yet',
            sub: `${metrics.lowStockCount} low-stock · ${openAlertCount} open alerts`,
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-xl border border-[#171717]/10 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
          >
            <p className="text-xs font-medium text-[#737373]">{stat.label}</p>
            <p className="mt-2 text-2xl font-medium tabular-nums text-[#171717]">{stat.value}</p>
            <p className="mt-1 text-xs text-[#525252]">{stat.sub}</p>
          </div>
        ))}
      </div>

      {(metrics.lowStockCount > 0 || openAlertCount > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#c2410c]" strokeWidth={1.75} />
            <span>
              {openAlertCount} open alert(s) and {metrics.lowStockCount} low-stock ingredient(s)
              require attention.
            </span>
          </div>
          <Link href="/admin/alerts" className="font-semibold text-[#c2410c] hover:underline">
            Open alerts console →
          </Link>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-xl border border-[#171717]/10 bg-white p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-medium text-[#171717]">Setup checklist</h2>
              <p className="text-xs text-[#737373]">
                {completedSteps} of {checklist.length} milestones ready
              </p>
            </div>
            <span className="font-mono text-xs font-medium text-[#c2410c] tabular-nums">
              {Math.round((completedSteps / checklist.length) * 100)}%
            </span>
          </div>

          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#f4f4f5]">
            <div
              className="h-full bg-[#c2410c] transition-all duration-300"
              style={{ width: `${(completedSteps / checklist.length) * 100}%` }}
            />
          </div>

          <div className="mt-5 divide-y divide-[#171717]/8">
            {checklist.map((item) => (
              <Link
                key={item.label}
                href={item.href}
                className="flex items-center justify-between py-3 text-sm hover:text-[#c2410c] transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  {item.done ? (
                    <CheckCircle2 className="h-4 w-4 text-[#16a34a]" strokeWidth={1.75} />
                  ) : (
                    <Circle className="h-4 w-4 text-[#737373]" strokeWidth={1.75} />
                  )}
                  <span className={item.done ? 'text-[#525252]' : 'font-medium text-[#171717]'}>
                    {item.label}
                  </span>
                </span>
                <span className="text-xs text-[#737373]">Configure</span>
              </Link>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-[#171717]/10 bg-white p-6 space-y-3">
          <h2 className="text-base font-medium text-[#171717]">Quick actions</h2>
          <div className="grid gap-2.5">
            {[
              { href: '/admin/orders', label: 'Review orders & settlements', icon: ShoppingBag },
              { href: '/admin/menu', label: 'Manage menu & customizations', icon: Utensils },
              { href: '/admin/tables', label: 'Manage tables & active sessions', icon: Table2 },
              { href: '/admin/staff', label: 'Invite staff & configure PINs', icon: Users },
              ...(actor.role === 'OWNER'
                ? [{ href: '/admin/settings', label: 'Restaurant & GST settings', icon: Settings }]
                : []),
            ].map((action) => {
              const Icon = action.icon;
              return (
                <Link
                  key={action.href}
                  href={action.href}
                  className="flex items-center gap-3 rounded-lg border border-[#171717]/10 px-3.5 py-3 text-sm font-medium text-[#171717] hover:bg-[#fafafa] transition-colors"
                >
                  <Icon className="h-4 w-4 text-[#c2410c]" strokeWidth={1.75} />
                  <span>{action.label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

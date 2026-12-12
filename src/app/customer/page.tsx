import Link from 'next/link';
import { ArrowRight, ClipboardList, Gamepad2, QrCode, Receipt, Utensils } from 'lucide-react';
import { getAuthenticatedUser } from '@/lib/auth/session';
import { getValidatedDiningContext } from '@/services/tables';

export const dynamic = 'force-dynamic';

export default async function CustomerPortalPage() {
  const [user, dining] = await Promise.all([
    getAuthenticatedUser(),
    getValidatedDiningContext().catch(() => null),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1f1b16]/10 pb-4">
        <div>
          <h1 className="text-2xl font-medium tracking-tight text-[#1f1b16]">
            {dining ? `Welcome to ${dining.restaurant.name}` : 'Customer Dining Portal'}
          </h1>
          <p className="text-sm text-[#5e554a]">
            {user
              ? `Signed in as ${user.fullName || user.email}`
              : dining
              ? `Seated at Table ${dining.table.tableNumber} (${dining.table.section || 'Main'})`
              : 'Guest dining mode'}
          </p>
        </div>
        {dining && (
          <Link
            href="/customer/menu"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#c2410c] px-4 text-sm font-medium text-white hover:bg-[#9a3412] transition-colors"
          >
            <Utensils className="h-4 w-4" strokeWidth={1.75} />
            Browse Menu
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
          </Link>
        )}
      </div>

      {dining ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              href: '/customer/menu',
              title: 'Order Food & Drinks',
              desc: 'Browse categories, customize dishes, and send straight to the kitchen.',
              icon: Utensils,
            },
            {
              href: '/customer/orders',
              title: 'Live Order Tracker',
              desc: 'Track kitchen prep progress in real time from Placed to Served.',
              icon: ClipboardList,
            },
            {
              href: '/customer/bills',
              title: 'Table Bill & Receipts',
              desc: 'Check consolidated table balance and payment status.',
              icon: Receipt,
            },
            {
              href: '/customer/games',
              title: 'Table Mini-Games',
              desc: 'Play quick table games while your order is being prepared.',
              icon: Gamepad2,
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.href}
                href={card.href}
                className="rounded-xl border border-[#1f1b16]/10 bg-white p-5 space-y-2 hover:border-[#c2410c]/40 transition-colors"
              >
                <Icon className="h-5 w-5 text-[#c2410c]" strokeWidth={1.75} />
                <h2 className="text-sm font-semibold text-[#1f1b16]">{card.title}</h2>
                <p className="text-xs text-[#5e554a]">{card.desc}</p>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-[#1f1b16]/10 bg-white p-8 text-center space-y-3">
          <QrCode className="mx-auto h-10 w-10 text-[#c2410c]" strokeWidth={1.75} />
          <h2 className="text-base font-medium text-[#1f1b16]">No active table session</h2>
          <p className="mx-auto max-w-md text-xs text-[#5e554a]">
            Scan the permanent QR code on your restaurant table to start dining, customize dishes,
            and track your orders live.
          </p>
          <div className="flex flex-col sm:flex-row sm:flex-wrap justify-center gap-3 pt-2">
            <Link
              href="/customer/orders"
              className="inline-flex min-h-11 sm:min-h-10 w-full sm:w-auto items-center justify-center rounded-lg border border-[#1f1b16]/15 bg-white px-4 text-xs font-medium text-[#1f1b16] hover:bg-[#fafafa] whitespace-nowrap"
            >
              View past orders
            </Link>
            {!user && (
              <Link
                href="/login"
                className="inline-flex min-h-11 sm:min-h-10 w-full sm:w-auto items-center justify-center rounded-lg bg-[#c2410c] px-4 text-xs font-medium text-white hover:bg-[#9a3412] whitespace-nowrap"
              >
                Sign in with DineOS
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

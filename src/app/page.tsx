import Link from 'next/link';
import {
  ArrowRight,
  ChefHat,
  CreditCard,
  LayoutDashboard,
  QrCode,
  ShieldCheck,
  UtensilsCrossed,
} from 'lucide-react';
import { DineOSLogo } from '@/components/shared/DineOSLogo';

export default function HomePage() {
  const portals = [
    {
      title: 'Owner and manager console',
      description:
        'Live revenue ledger, menu catalog, table QR management, inventory recipes, and staff permissions.',
      icon: LayoutDashboard,
      href: '/admin',
    },
    {
      title: 'Kitchen display system',
      description:
        'High-contrast order queue with prep timers, customization callouts, and strict kitchen state transitions.',
      icon: ChefHat,
      href: '/kitchen',
    },
    {
      title: 'Floor staff portal',
      description:
        'Visual table grid, waiter calls, food-ready dispatch, cash reconciliation, and guarded session closure.',
      icon: UtensilsCrossed,
      href: '/staff',
    },
    {
      title: 'QR dining and checkout',
      description:
        'Permanent table QR sessions, live order tracking, Razorpay UPI, bill splitting, and digital receipts.',
      icon: QrCode,
      href: '/login',
    },
  ];

  const guarantees = [
    {
      title: 'Strict multi-tenant isolation',
      detail: 'PostgreSQL Row Level Security and server-validated restaurant memberships on every request.',
      icon: ShieldCheck,
    },
    {
      title: 'Reconciled payments and splits',
      detail: 'Server-verified Razorpay signatures, webhook idempotency, and equal, item, or custom bill splits.',
      icon: CreditCard,
    },
    {
      title: 'Permanent table QR tokens',
      detail: 'Cryptographic table tokens mapped server-side to concurrency-safe dining sessions.',
      icon: QrCode,
    },
  ];

  return (
    <div className="min-h-screen bg-[#f7f4ee] text-[#1f1b16]">
      <header className="border-b border-[#1f1b16]/8 bg-[#fdfbf7]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
          <Link href="/" className="flex items-center shrink-0" aria-label="DineOS home">
            <DineOSLogo variant="full" height={28} className="sm:h-8" />
          </Link>

          <nav className="flex items-center gap-2.5 sm:gap-4 shrink-0">
            <Link
              href="/login"
              className="inline-flex min-h-9 items-center px-2 text-xs sm:text-sm font-medium text-[#5e554a] hover:text-[#1f1b16] whitespace-nowrap transition-colors"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-[#1f1b16] px-3 sm:px-4 text-xs sm:text-sm font-medium text-white hover:bg-[#332c24] whitespace-nowrap transition-colors"
            >
              <span className="sm:hidden">Get started</span>
              <span className="hidden sm:inline">Register restaurant</span>
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
        <section className="grid gap-10 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7 space-y-6">
            <p className="inline-flex items-center gap-2 rounded-md border border-[#1f1b16]/10 bg-[#fdfbf7] px-3 py-1 text-xs font-medium text-[#5e554a]">
              Multi-tenant restaurant operating system
            </p>
            <h1 className="text-4xl font-medium tracking-[-0.02em] text-[#1f1b16] sm:text-5xl leading-[1.08]">
              One operating system for floor, kitchen, billing, and guest dining
            </h1>
            <p className="max-w-xl text-base text-[#5e554a] leading-relaxed">
              Connect table QR ordering, kitchen display tickets, waiter dispatch, Razorpay UPI,
              ingredient inventory, and GST-ready receipts on a single isolated PostgreSQL platform.
            </p>
            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-1">
              <Link
                href="/register"
                className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-[#c2410c] px-5 text-sm font-medium text-white hover:bg-[#9a3412] whitespace-nowrap transition-colors"
              >
                Create restaurant account
                <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              </Link>
              <Link
                href="/login"
                className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-2 rounded-lg border border-[#1f1b16]/15 bg-[#fdfbf7] px-5 text-sm font-medium text-[#1f1b16] hover:bg-[#efe9df] whitespace-nowrap transition-colors"
              >
                Staff or owner sign in
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-[#1f1b16]/10 bg-[#141415] p-6 text-[#ededed] shadow-sm">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <span className="text-xs font-medium text-[#a1a1a6]">Live operation pipeline</span>
                <span className="font-mono text-xs text-[#4cc38a]">PostgreSQL RLS</span>
              </div>
              <div className="mt-4 space-y-3 text-sm">
                {[
                  { step: '01', label: 'QR scan', detail: 'Signed dining session joined atomically' },
                  { step: '02', label: 'Kitchen KDS', detail: 'PLACED -> ACCEPTED -> PREPARING -> READY' },
                  { step: '03', label: 'Floor service', detail: 'Waiter dispatch and cash confirmation' },
                  { step: '04', label: 'Settlement', detail: 'Razorpay UPI, bill splits, PDF receipt' },
                ].map((row) => (
                  <div
                    key={row.step}
                    className="flex items-start gap-3 rounded-lg bg-[#1c1c1e] px-3.5 py-2.5 border border-white/6"
                  >
                    <span className="font-mono text-xs text-[#c2410c] pt-0.5">{row.step}</span>
                    <div>
                      <p className="font-medium text-[#ededed]">{row.label}</p>
                      <p className="text-xs text-[#a1a1a6]">{row.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {portals.map((portal) => {
            const Icon = portal.icon;
            return (
              <Link
                key={portal.title}
                href={portal.href}
                className="group rounded-xl border border-[#1f1b16]/10 bg-[#fdfbf7] p-5 transition-colors hover:border-[#c2410c]/40"
              >
                <Icon className="h-5 w-5 text-[#c2410c]" strokeWidth={1.75} />
                <h2 className="mt-3 text-sm font-semibold text-[#1f1b16]">{portal.title}</h2>
                <p className="mt-1.5 text-xs text-[#5e554a] leading-relaxed">
                  {portal.description}
                </p>
              </Link>
            );
          })}
        </section>

        <section className="mt-12 grid gap-4 md:grid-cols-3">
          {guarantees.map((g) => {
            const Icon = g.icon;
            return (
              <div
                key={g.title}
                className="rounded-xl border border-[#1f1b16]/10 bg-[#fdfbf7] p-5"
              >
                <div className="flex items-center gap-2 text-sm font-medium text-[#1f1b16]">
                  <Icon className="h-4 w-4 text-[#16a34a]" strokeWidth={1.75} />
                  <span>{g.title}</span>
                </div>
                <p className="mt-2 text-xs text-[#5e554a] leading-relaxed">{g.detail}</p>
              </div>
            );
          })}
        </section>
      </main>
    </div>
  );
}

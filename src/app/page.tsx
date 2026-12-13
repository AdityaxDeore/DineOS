import Link from 'next/link';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  ChefHat,
  Check,
  ChevronDown,
  CreditCard,
  LayoutDashboard,
  Menu,
  QrCode,
  ReceiptText,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Utensils,
  Users,
  Wallet,
  Zap,
} from 'lucide-react';
import { DineOSLogo } from '@/components/shared/DineOSLogo';

const modules = [
  {
    number: '01',
    title: 'A better way to order',
    description:
      'Give every table its own QR. Guests browse your menu, customise dishes, order together and follow progress from their phones.',
    icon: QrCode,
    tags: ['Table QR', 'Group ordering', 'Live updates'],
    tagline: 'FROM SCAN TO ORDER',
    tone: 'sage',
  },
  {
    number: '02',
    title: 'A kitchen that stays in sync',
    description:
      'Send every order straight to a live kitchen display. Clear tickets, prep timers and status updates keep the pass moving.',
    icon: ChefHat,
    tags: ['Live KDS', 'Prep timers', 'Order status'],
    tagline: 'EVERY TICKET, IN SYNC',
    tone: 'clay',
  },
  {
    number: '03',
    title: 'A floor team in control',
    description:
      'Give staff a live view of every table, guest request and ready order, without chasing updates across the restaurant.',
    icon: Users,
    tags: ['Table overview', 'Waiter calls', 'Service alerts'],
    tagline: 'SERVICE WITHOUT THE CHAOS',
    tone: 'butter',
  },
  {
    number: '04',
    title: 'Every number, accounted for',
    description:
      'Bring payments, split bills, inventory, feedback and downloadable receipts into one clear operating picture.',
    icon: BarChart3,
    tags: ['Payments', 'Inventory', 'Analytics'],
    tagline: 'EVERY NUMBER, ACCOUNTED FOR',
    tone: 'ink',
  },
];

const workflow = [
  { step: '01', title: 'Guest scans', detail: 'A unique QR opens the right table and menu.', icon: QrCode },
  { step: '02', title: 'Order lands', detail: 'The kitchen gets a clear, live ticket.', icon: ShoppingBag },
  { step: '03', title: 'Team serves', detail: 'Floor staff see what needs attention.', icon: Utensils },
  { step: '04', title: 'Bill is settled', detail: 'Pay, split and send a digital receipt.', icon: ReceiptText },
];

function ChartIcon({ className }: { className?: string }) {
  return <BarChart3 className={className} />;
}

function DashboardPreview() {
  return (
    <div className="dashboard-shell" aria-label="Illustrative DineOS restaurant dashboard preview">
      <div className="dashboard-topbar">
        <div className="flex items-center gap-2">
          <span className="dashboard-dot" />
          <span className="dashboard-window-label">DINEOS / OVERVIEW</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="dashboard-live"><span /> Live overview</span>
          <span className="dashboard-avatar">S</span>
        </div>
      </div>
      <div className="dashboard-content">
        <aside className="dashboard-sidebar">
          <div className="dashboard-mini-brand"><span>D</span><b>DineOS</b></div>
          <div className="dashboard-nav-active"><LayoutDashboard size={14} /> Overview</div>
          <div className="dashboard-nav-item"><ShoppingBag size={14} /> Orders</div>
          <div className="dashboard-nav-item"><QrCode size={14} /> Tables</div>
          <div className="dashboard-nav-item"><ChefHat size={14} /> Kitchen</div>
          <div className="dashboard-nav-item"><Wallet size={14} /> Payments</div>
          <div className="dashboard-nav-item"><BarChart3 size={14} /> Reports</div>
          <div className="dashboard-sidebar-bottom">SPICE BISTRO <span>DEMO SPACE</span></div>
        </aside>
        <div className="dashboard-main">
          <div className="dashboard-heading">
            <div>
              <p>MONDAY, 12:42 PM</p>
              <h3>Good afternoon, Sam.</h3>
              <span>Here’s what’s happening at your restaurant.</span>
            </div>
            <span className="dashboard-date">Today <ChevronDown size={12} /></span>
          </div>
          <div className="dashboard-stats">
            <div className="dashboard-stat">
              <span>NET SALES</span><strong>₹24,850</strong><small><i>↗ 12.8%</i> vs. yesterday</small>
            </div>
            <div className="dashboard-stat">
              <span>ORDERS</span><strong>86</strong><small><i>↗ 8.2%</i> vs. yesterday</small>
            </div>
            <div className="dashboard-stat">
              <span>AVG. ORDER</span><strong>₹289</strong><small>Across all orders</small>
            </div>
          </div>
          <div className="dashboard-lower">
            <div className="dashboard-panel dashboard-orders">
              <div className="dashboard-panel-head"><b>Live orders</b><span>View all <ArrowUpRight size={12} /></span></div>
              <div className="dashboard-order-row">
                <span className="order-number">#1048</span><span><b>Table 04</b><small>2 items · 4 min ago</small></span><em className="status-preparing">Preparing</em>
              </div>
              <div className="dashboard-order-row">
                <span className="order-number">#1047</span><span><b>Table 09</b><small>3 items · 7 min ago</small></span><em className="status-ready">Ready</em>
              </div>
              <div className="dashboard-order-row">
                <span className="order-number">#1046</span><span><b>Table 02</b><small>1 item · 9 min ago</small></span><em className="status-served">Served</em>
              </div>
            </div>
            <div className="dashboard-panel dashboard-tables">
              <div className="dashboard-panel-head"><b>Table activity</b><span>12 tables</span></div>
              <div className="table-grid">
                {['01','02','03','04','05','06','07','08','09','10','11','12'].map((table, index) => (
                  <div key={table} className={index === 2 || index === 5 || index === 8 ? 'table-cell table-busy' : index === 3 || index === 10 ? 'table-cell table-bill' : 'table-cell'}>
                    <span>{table}</span><i />
                  </div>
                ))}
              </div>
              <div className="table-legend"><span><i className="legend-free" /> Free</span><span><i className="legend-busy" /> Occupied</span><span><i className="legend-bill" /> Bill requested</span></div>
            </div>
          </div>
        </div>
      </div>
      <div className="dashboard-float-card float-payment">
        <span className="float-icon"><Check size={15} /></span>
        <span><b>Payment received</b><small>UPI · Table 04</small></span>
        <strong>+₹1,240</strong>
      </div>
      <div className="dashboard-float-card float-kitchen">
        <span className="float-icon kitchen-icon"><ChefHat size={15} /></span>
        <span><b>Order is ready</b><small>Ticket #1047 · Table 09</small></span>
        <span className="float-pulse" />
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <div className="dineos-site">
      <div className="announcement">
        <span className="announcement-pill"><Sparkles size={11} /> INTRODUCING DINEOS</span>
        <span>One connected system. A smoother service.</span>
        <Link href="/register">Explore DineOS <ArrowUpRight size={13} /></Link>
      </div>

      <header className="site-header">
        <div className="site-header-inner">
          <Link href="/" aria-label="DineOS home" className="brand-link">
            <DineOSLogo variant="full" height={34} />
          </Link>
          <nav className="desktop-nav" aria-label="Main navigation">
            <a href="#platform">Platform</a>
            <a href="#how-it-works">How it works</a>
            <a href="#for-everyone">Who it’s for</a>
          </nav>
          <div className="header-actions">
            <Link href="/login" className="header-login">Sign in</Link>
            <Link href="/register" className="button button-dark button-small">Get started <ArrowUpRight size={14} /></Link>
          </div>
          <details className="mobile-menu">
            <summary aria-label="Open navigation"><Menu size={21} /></summary>
            <div className="mobile-menu-panel">
              <a href="#platform">Platform</a>
              <a href="#how-it-works">How it works</a>
              <a href="#for-everyone">Who it’s for</a>
              <Link href="/login">Sign in</Link>
              <Link href="/register" className="mobile-menu-cta">Create your restaurant account <ArrowUpRight size={14} /></Link>
            </div>
          </details>
        </div>
      </header>

      <main>
        <section className="hero-section">
          <div className="hero-grain" />
          <div className="hero-inner">
            <div className="hero-copy reveal-up">
              <div className="eyebrow"><span className="eyebrow-line" /> THE RESTAURANT OPERATING SYSTEM</div>
              <h1>Great service.<br /><em>Behind the scenes,</em><br />beautifully in sync.</h1>
              <p className="hero-description">
                From the first QR scan to the final receipt, DineOS brings your entire restaurant together — so your team can focus on what matters most.
              </p>
              <div className="hero-actions">
                <Link href="/register" className="button button-terracotta">Bring your restaurant together <ArrowUpRight size={16} /></Link>
                <a href="#platform" className="text-link">Discover the platform <ArrowDownRight size={16} /></a>
              </div>
              <div className="hero-proof">
                <div className="proof-avatars"><span>O</span><span>K</span><span>F</span></div>
                <p><b>One place for every role.</b><br />Owners, kitchen, floor team & guests.</p>
              </div>
            </div>
            <div className="hero-visual reveal-up reveal-delay">
              <div className="visual-orbit orbit-one" />
              <div className="visual-orbit orbit-two" />
              <div className="visual-label label-top"><span /> BUILT FOR THE FLOW OF SERVICE</div>
              <DashboardPreview />
              <div className="visual-caption"><span>01 / 04</span> YOUR RESTAURANT, AT A GLANCE <ArrowUpRight size={13} /></div>
            </div>
          </div>
          <div className="hero-bottom">
            <span>LESS CHAOS ON THE FLOOR.</span><span className="hero-bottom-mark">✳</span><span>MORE ROOM FOR HOSPITALITY.</span>
            <span className="hero-bottom-scroll">SCROLL TO EXPLORE <ArrowDownRight size={13} /></span>
          </div>
        </section>

        <section className="manifesto-section">
          <div className="section-kicker"><span>01</span> A NEW RHYTHM FOR RESTAURANTS</div>
          <div className="manifesto-grid">
            <h2>Hospitality is an art.<br /><em>Operations shouldn’t</em><br />get in the way.</h2>
            <div className="manifesto-copy">
              <p>Running a restaurant means a hundred little things need to happen at exactly the right time. Orders, tables, kitchen tickets, payments and people.</p>
              <p>DineOS gives them one shared rhythm — replacing scattered tools and missed handoffs with a connected flow from front of house to back.</p>
              <a href="#how-it-works" className="underlined-link">See the flow <ArrowUpRight size={14} /></a>
            </div>
          </div>
          <div className="manifesto-rule"><span>ONE PLATFORM</span><i /><span>EVERY PART OF SERVICE</span><i /><span>IN REAL TIME</span></div>
        </section>

        <section className="platform-section" id="platform">
          <div className="platform-heading">
            <div>
              <div className="section-kicker"><span>02</span> THE CONNECTED PLATFORM</div>
              <h2>Every moving part.<br /><em>One clear picture.</em></h2>
            </div>
            <p>Purpose-built tools for the people and moments that make a restaurant run — all working from the same live system.</p>
          </div>
          <div className="module-grid">
            {modules.map((module) => {
              const Icon = module.icon;
              return (
                <article className={`module-card module-${module.tone}`} key={module.number}>
                  <div className="module-card-top"><span>{module.number} / MODULE</span><Icon size={21} strokeWidth={1.6} /></div>
                  <h3>{module.title}</h3>
                  <p>{module.description}</p>
                  <div className="module-tags">{module.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>
                  <div className="module-card-bottom"><span>{module.tagline}</span><ArrowUpRight size={16} /></div>
                </article>
              );
            })}
          </div>
        </section>

        <section className="flow-section" id="how-it-works">
          <div className="flow-intro">
            <div className="section-kicker section-kicker-light"><span>03</span> FROM SCAN TO SETTLEMENT</div>
            <h2>One table.<br /><em>One seamless flow.</em></h2>
            <p>Each step moves naturally into the next. No duplicate entry, no guesswork, no lost handoffs.</p>
            <Link href="/register" className="button button-cream">See what DineOS can do <ArrowUpRight size={15} /></Link>
          </div>
          <div className="flow-steps">
            {workflow.map((item, index) => {
              const Icon = item.icon;
              return (
                <div className="flow-step" key={item.step}>
                  <div className="flow-step-icon"><Icon size={19} strokeWidth={1.6} /></div>
                  <div className="flow-step-copy"><span>STEP {item.step}</span><h3>{item.title}</h3><p>{item.detail}</p></div>
                  {index < workflow.length - 1 && <div className="flow-connector"><span /></div>}
                </div>
              );
            })}
          </div>
          <div className="flow-watermark">D</div>
        </section>

        <section className="roles-section" id="for-everyone">
          <div className="section-kicker"><span>04</span> MADE FOR THE WHOLE TEAM</div>
          <div className="roles-heading"><h2>Different roles.<br /><em>Same wavelength.</em></h2><p>Everyone gets the right view, the right tools and the updates they need — without stepping on each other’s toes.</p></div>
          <div className="roles-list">
            <div className="role-row"><span className="role-index">01</span><div className="role-icon"><LayoutDashboard size={20} /></div><div className="role-name"><h3>Owners & managers</h3><p>See the bigger picture. Stay on top of the details.</p></div><div className="role-features">Revenue · Menu · Inventory · Reports</div><ArrowUpRight className="role-arrow" size={17} /></div>
            <div className="role-row"><span className="role-index">02</span><div className="role-icon"><ChefHat size={20} /></div><div className="role-name"><h3>Kitchen team</h3><p>Clear tickets. Better timing. A calmer pass.</p></div><div className="role-features">Live orders · Prep timers · Status updates</div><ArrowUpRight className="role-arrow" size={17} /></div>
            <div className="role-row"><span className="role-index">03</span><div className="role-icon"><Users size={20} /></div><div className="role-name"><h3>Floor & service staff</h3><p>Know which table needs you, right when it does.</p></div><div className="role-features">Table grid · Guest calls · Bill requests</div><ArrowUpRight className="role-arrow" size={17} /></div>
            <div className="role-row"><span className="role-index">04</span><div className="role-icon"><QrCode size={20} /></div><div className="role-name"><h3>Guests</h3><p>More time enjoying the meal. Less time waiting.</p></div><div className="role-features">QR menu · Easy checkout · Digital receipts</div><ArrowUpRight className="role-arrow" size={17} /></div>
          </div>
        </section>

        <section className="trust-section">
          <div className="trust-copy">
            <div className="section-kicker"><span>05</span> BUILT ON A SOLID FOUNDATION</div>
            <h2>Thoughtful at the table.<br /><em>Serious underneath.</em></h2>
            <p>Behind the simple experience is an architecture designed to keep restaurant operations dependable, private and in sync.</p>
          </div>
          <div className="trust-points">
            <div><ShieldCheck size={19} /><span><b>Restaurant-level data isolation</b><small>Each restaurant’s data stays in its own protected workspace.</small></span><Check size={15} className="trust-check" /></div>
            <div><Zap size={19} /><span><b>Live operational updates</b><small>Orders and service changes move across the team in real time.</small></span><Check size={15} className="trust-check" /></div>
            <div><CreditCard size={19} /><span><b>Verified payment workflows</b><small>Payment confirmation and bill settlement are handled securely.</small></span><Check size={15} className="trust-check" /></div>
            <div><ReceiptText size={19} /><span><b>Digital-first guest experience</b><small>Split bills, downloadable receipts and post-meal feedback.</small></span><Check size={15} className="trust-check" /></div>
          </div>
        </section>

        <section className="closing-section">
          <div className="closing-pattern" />
          <div className="closing-content">
            <div className="closing-kicker"><span /> YOUR NEXT SERVICE, IN SYNC</div>
            <h2>Make room for<br /><em>the good stuff.</em></h2>
            <p>Less time coordinating the moving parts. More time creating moments people come back for.</p>
            <Link href="/register" className="button button-cream button-large">Start with DineOS <ArrowUpRight size={16} /></Link>
            <span className="closing-note">A smarter way to run your restaurant starts here.</span>
          </div>
          <div className="closing-stamp"><DineOSLogo variant="mark" height={52} /><span>THE RESTAURANT<br />OPERATING SYSTEM</span></div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="footer-main">
          <div className="footer-brand"><DineOSLogo variant="full" height={34} /><p>The operating system for<br />modern restaurants.</p></div>
          <div className="footer-column"><span>EXPLORE</span><a href="#platform">Platform</a><a href="#how-it-works">How it works</a><a href="#for-everyone">For your team</a></div>
          <div className="footer-column"><span>YOUR SPACE</span><Link href="/login">Sign in</Link><Link href="/register">Register restaurant</Link></div>
          <div className="footer-note"><span>BUILT AROUND HOSPITALITY.</span><p>Good service is a team effort.<br />Your tools should be, too.</p></div>
        </div>
        <div className="footer-bottom"><span>© {new Date().getFullYear()} DineOS. All rights reserved.</span><span>MADE FOR THE FLOW OF SERVICE <span className="footer-star">✳</span></span><Link href="/login">Team access <ArrowUpRight size={12} /></Link></div>
      </footer>
    </div>
  );
}

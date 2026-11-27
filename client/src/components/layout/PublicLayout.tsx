import { Menu, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { ButtonLink, IconButton, useScrollY } from '@/components/common';
import { useAuth } from '@/features/auth/AuthContext';
import { cn } from '@/lib/format';
import { Logo } from './Logo';

const NAV = [
  { to: '/explore', label: 'Explore' },
  { to: '/about', label: 'How it works' },
  { to: '/safety', label: 'Safety' },
  { to: '/contact', label: 'Contact' },
];

export function SkipLink() {
  return (
    <a
      href="#main"
      className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[200] focus:rounded-full focus:bg-ink-900 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
    >
      Skip to main content
    </a>
  );
}

export function PublicHeader() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const y = useScrollY();
  useEffect(() => setOpen(false), [location.pathname]);
  // The bar reads what is underneath it: dark glass over dark sections, light glass elsewhere.
  const [overDark, setOverDark] = useState(false);
  useEffect(() => {
    const check = () => setOverDark(Boolean(document.elementFromPoint?.(6, 44)?.closest('[data-nav="dark"]')));
    check();
    // Pages load lazily, so look again once the new page has had a moment to render.
    const timers = [60, 250, 700, 1500].map((ms) => window.setTimeout(check, ms));
    return () => timers.forEach(window.clearTimeout);
  }, [y, location.pathname]);
  const overHero = overDark && !open;

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:pt-4">
      <div
        className={cn(
          'pointer-events-auto mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 rounded-full pr-2 pl-5 transition-all duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]',
          overHero ? 'glass-dark' : 'glass',
          y > 40 && 'max-w-4xl',
        )}
      >
        <Logo light={overHero} />
        <nav aria-label="Main" className="hidden items-center gap-0.5 md:flex">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  'rounded-full px-3.5 py-2 text-[13px] font-medium transition-colors duration-300',
                  overHero
                    ? 'text-white/80 hover:text-white'
                    : isActive
                      ? 'bg-ink-900/8 text-ink-900'
                      : 'text-ink-600 hover:text-ink-900',
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="hidden items-center gap-1 md:flex">
          {user ? (
            <ButtonLink to="/dashboard" size="sm" variant={overHero ? 'white' : 'primary'}>
              Open dashboard
            </ButtonLink>
          ) : (
            <>
              <Link
                to="/login"
                className={cn(
                  'rounded-full px-3.5 py-2 text-[13px] font-medium transition-colors',
                  overHero ? 'text-white/80 hover:text-white' : 'text-ink-600 hover:text-ink-900',
                )}
              >
                Log in
              </Link>
              <ButtonLink to="/register" size="sm" variant={overHero ? 'white' : 'primary'}>
                Join free
              </ButtonLink>
            </>
          )}
        </div>
        <IconButton
          label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          aria-controls="public-menu"
          tone={overHero ? 'onDark' : 'default'}
          className="md:hidden"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
        </IconButton>
      </div>
      {open && (
        <nav
          id="public-menu"
          aria-label="Mobile"
          className="glass pointer-events-auto mx-auto mt-2 max-w-5xl origin-top animate-pop rounded-[1.75rem] p-3 md:hidden"
        >
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  'block rounded-2xl px-4 py-3 text-base font-semibold',
                  isActive ? 'bg-ink-900/8 text-ink-900' : 'text-ink-700',
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
          <div className="mt-2 grid gap-2">
            {user ? (
              <ButtonLink to="/dashboard">Open dashboard</ButtonLink>
            ) : (
              <>
                <ButtonLink to="/register">Join free</ButtonLink>
                <ButtonLink to="/login" variant="outline">
                  Log in
                </ButtonLink>
              </>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}

export function Footer() {
  const columns = [
    {
      title: 'Product',
      links: [
        ['Explore destinations', '/explore'],
        ['Unknown Duo', '/unknown-duo'],
        ['How it works', '/about'],
      ],
    },
    {
      title: 'Trust',
      links: [
        ['Safety centre', '/safety'],
        ['Community guidelines', '/safety#guidelines'],
        ['Contact us', '/contact'],
      ],
    },
    {
      title: 'Legal',
      links: [
        ['Terms of use', '/terms'],
        ['Privacy policy', '/privacy'],
      ],
    },
  ] as const;
  return (
    <footer className="mt-32 bg-ink-950 text-white/65">
      <div className="container-page grid gap-10 py-14 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div>
          <Logo light />
          <p className="mt-4 max-w-xs text-sm leading-6">
            Plan solo. Explore together. Discover your next travel buddy.
          </p>
          <p className="mt-4 max-w-xs text-xs leading-5 text-white/55">
            WanderMatch is a planning and discovery platform. It does not sell flights, hotels or insurance, and it
            cannot verify or guarantee any traveller’s identity or behaviour.
          </p>
        </div>
        {columns.map((col) => (
          <nav key={col.title} aria-label={col.title}>
            <h2 className="text-xs font-semibold text-white">{col.title}</h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              {col.links.map(([label, to]) => (
                <li key={to}>
                  <Link to={to} className="hover:text-white">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-white/10">
        <p className="container-page py-5 text-xs text-white/55">
          © {new Date().getFullYear()} WanderMatch. Destination photos via Unsplash. Budget figures are estimates, not
          live prices.
        </p>
      </div>
    </footer>
  );
}

export function PublicLayout() {
  const { pathname } = useLocation();
  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <PublicHeader />
      {/* The landing hero runs full-bleed underneath the floating bar; every other page clears it. */}
      <main id="main" key={pathname} className={cn('flex-1', pathname !== '/' && 'animate-rise pt-24')}>
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}

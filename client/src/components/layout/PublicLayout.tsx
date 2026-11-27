import { Menu, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { ButtonLink, IconButton } from '@/components/common';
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
  useEffect(() => setOpen(false), [location.pathname]);

  return (
    <header className="sticky top-0 z-40 border-b border-ink-100/80 bg-sand-50/90 backdrop-blur">
      <div className="container-page flex h-16 items-center justify-between gap-4">
        <Logo />
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  'rounded-full px-4 py-2 text-sm font-semibold transition',
                  isActive ? 'bg-ink-900 text-white' : 'text-ink-700 hover:bg-ink-100',
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="hidden items-center gap-2 md:flex">
          {user ? (
            <ButtonLink to="/dashboard" size="sm">
              Open dashboard
            </ButtonLink>
          ) : (
            <>
              <ButtonLink to="/login" variant="ghost" size="sm">
                Log in
              </ButtonLink>
              <ButtonLink to="/register" size="sm">
                Join free
              </ButtonLink>
            </>
          )}
        </div>
        <IconButton
          label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          aria-controls="public-menu"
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
          className="animate-fade-in border-t border-ink-100 bg-sand-50 px-4 pt-2 pb-5 md:hidden"
        >
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  'block rounded-xl px-3 py-3 text-base font-semibold',
                  isActive ? 'bg-ink-100 text-ink-950' : 'text-ink-700',
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
          <div className="mt-3 grid gap-2">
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
    <footer className="mt-24 bg-ink-950 text-ink-300">
      <div className="container-page grid gap-10 py-14 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div>
          <Logo light />
          <p className="mt-4 max-w-xs text-sm leading-6">
            Plan solo. Explore together. Discover your next travel buddy.
          </p>
          <p className="mt-4 max-w-xs text-xs leading-5 text-ink-400">
            WanderMatch is a planning and discovery platform. It does not sell flights, hotels or insurance, and it
            cannot verify or guarantee any traveller’s identity or behaviour.
          </p>
        </div>
        {columns.map((col) => (
          <nav key={col.title} aria-label={col.title}>
            <h2 className="text-sm font-semibold tracking-wide text-white uppercase">{col.title}</h2>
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
        <p className="container-page py-5 text-xs text-ink-400">
          © {new Date().getFullYear()} WanderMatch. Destination photos via Unsplash. Budget figures are estimates, not
          live prices.
        </p>
      </div>
    </footer>
  );
}

export function PublicLayout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <PublicHeader />
      <main id="main" className="flex-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}

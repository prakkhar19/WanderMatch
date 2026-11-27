import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Bell,
  Bookmark,
  Compass,
  Heart,
  LayoutDashboard,
  LogOut,
  MailWarning,
  Map,
  Menu,
  MessageCircle,
  Settings,
  ShieldCheck,
  Sparkles,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import type { ConversationDTO } from '@wandermatch/shared';
import { Avatar, Button, IconButton, Notice, useToast } from '@/components/common';
import { useAuth, useMe } from '@/features/auth/AuthContext';
import { API_ORIGIN, api } from '@/lib/api';
import { cn } from '@/lib/format';
import { qk } from '@/lib/queryClient';
import { Logo } from './Logo';
import { SkipLink } from './PublicLayout';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
}

function useBadges() {
  const me = useMe();
  const unread = useQuery({
    queryKey: qk.unreadCount,
    queryFn: () => api.get<{ count: number }>('/notifications/unread-count'),
    refetchInterval: 120_000,
  });
  const conversations = useQuery({
    queryKey: qk.conversations,
    queryFn: () => api.get<ConversationDTO[]>('/chat/conversations'),
    enabled: me.emailVerified,
  });
  return {
    notifications: unread.data?.count ?? 0,
    messages: (conversations.data ?? []).reduce((sum, c) => sum + c.unreadCount, 0),
  };
}

function SideLink({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  return (
    <NavLink
      to={item.to}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition',
          isActive ? 'bg-brand-600 text-white shadow-sm' : 'text-ink-300 hover:bg-white/8 hover:text-white',
        )
      }
    >
      <item.icon className="size-5 shrink-0" aria-hidden />
      <span className="flex-1">{item.label}</span>
      {item.badge ? (
        <span
          className="rounded-full bg-coral-500 px-1.5 py-0.5 text-[11px] leading-none font-bold text-white"
          aria-label={`${item.badge} unread`}
        >
          {item.badge > 99 ? '99+' : item.badge}
        </span>
      ) : null}
    </NavLink>
  );
}

/** Prompts unverified users and tells them truthfully where the verification link went. */
function VerifyBanner() {
  const me = useMe();
  const { emailDelivery } = useAuth();
  const toast = useToast();
  const resend = useMutation({
    mutationFn: () => api.post('/auth/resend-verification'),
    onSuccess: (r) => toast.success(r.message),
    onError: (e) => toast.error(e),
  });
  if (me.emailVerified) return null;
  return (
    <div className="mb-6">
      <Notice
        tone="warning"
        icon={MailWarning}
        title="Verify your email to unlock Unknown Duo and chat"
        action={
          <Button size="sm" variant="outline" loading={resend.isPending} onClick={() => resend.mutate()}>
            Resend link
          </Button>
        }
      >
        {emailDelivery === 'dev-outbox' ? (
          <>
            Email is not configured in this environment, so nothing was sent to {me.email}. Open the{' '}
            <a
              className="font-semibold underline"
              href={`${API_ORIGIN}/api/dev/outbox`}
              target="_blank"
              rel="noreferrer"
            >
              development mailbox
            </a>{' '}
            to find your link.
          </>
        ) : (
          <>We sent a link to {me.email}. It is valid for 24 hours.</>
        )}
      </Notice>
    </div>
  );
}

function UserMenu() {
  const me = useMe();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  const items = [
    { to: '/profile', label: 'My profile', icon: UserRound },
    { to: '/saved', label: 'Saved', icon: Bookmark },
    { to: '/settings', label: 'Settings', icon: Settings },
    ...(me.role === 'ADMIN' ? [{ to: '/admin', label: 'Admin', icon: ShieldCheck }] : []),
  ];
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-full p-0.5 pr-3 transition hover:bg-ink-100"
      >
        <Avatar user={me} size="sm" />
        <span className="hidden max-w-32 truncate text-sm font-semibold text-ink-800 sm:block">
          {me.name.split(' ')[0]}
        </span>
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-56 animate-rise rounded-2xl border border-ink-100 bg-white p-1.5 shadow-lift"
        >
          <div className="border-b border-ink-100 px-3 py-2.5">
            <p className="truncate text-sm font-semibold text-ink-950">{me.name}</p>
            <p className="truncate text-xs text-ink-500">{me.email}</p>
          </div>
          {items.map((item) => (
            <Link
              key={item.to}
              role="menuitem"
              to={item.to}
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-ink-700 hover:bg-ink-50"
            >
              <item.icon className="size-4" aria-hidden />
              {item.label}
            </Link>
          ))}
          <button
            role="menuitem"
            type="button"
            onClick={async () => {
              setOpen(false);
              await logout();
              navigate('/');
            }}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-red-700 hover:bg-red-50"
          >
            <LogOut className="size-4" aria-hidden />
            Log out
          </button>
        </div>
      )}
    </div>
  );
}

export function AppLayout() {
  const me = useMe();
  const badges = useBadges();
  const location = useLocation();
  const [drawer, setDrawer] = useState(false);
  useEffect(() => setDrawer(false), [location.pathname]);

  const primary: NavItem[] = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/explore', label: 'Explore', icon: Compass },
    { to: '/trips', label: 'My trips', icon: Map },
    { to: '/unknown-duo', label: 'Unknown Duo', icon: Sparkles },
    { to: '/matches', label: 'Matches', icon: Heart },
    { to: '/chat', label: 'Chat', icon: MessageCircle, badge: badges.messages },
    { to: '/notifications', label: 'Notifications', icon: Bell, badge: badges.notifications },
    { to: '/saved', label: 'Saved', icon: Bookmark },
  ];
  const secondary: NavItem[] = [
    { to: '/profile', label: 'Profile', icon: UserRound },
    { to: '/settings', label: 'Settings', icon: Settings },
    ...(me.role === 'ADMIN' ? [{ to: '/admin', label: 'Admin', icon: ShieldCheck }] : []),
  ];
  const tabs: NavItem[] = [primary[0]!, primary[1]!, primary[3]!, primary[5]!, primary[2]!];
  const isChat = location.pathname.startsWith('/chat/');

  const sidebar = (onNavigate?: () => void) => (
    <>
      <nav aria-label="Primary" className="flex-1 space-y-1 overflow-y-auto px-3">
        {primary.map((item) => (
          <SideLink key={item.to} item={item} onNavigate={onNavigate} />
        ))}
      </nav>
      <nav aria-label="Account" className="space-y-1 border-t border-white/10 px-3 pt-4 pb-5">
        {secondary.map((item) => (
          <SideLink key={item.to} item={item} onNavigate={onNavigate} />
        ))}
      </nav>
    </>
  );

  return (
    <div className="min-h-dvh lg:pl-64">
      <SkipLink />
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col bg-ink-950 lg:flex">
        <div className="px-5 pt-6 pb-7">
          <Logo to="/dashboard" light />
        </div>
        {sidebar()}
      </aside>

      {/* Mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close menu"
            className="absolute inset-0 animate-fade-in bg-ink-950/60"
            onClick={() => setDrawer(false)}
          />
          <aside className="relative flex h-full w-72 max-w-[85%] animate-fade-in flex-col bg-ink-950">
            <div className="flex items-center justify-between px-5 pt-5 pb-6">
              <Logo to="/dashboard" light />
              <IconButton label="Close menu" tone="onDark" onClick={() => setDrawer(false)}>
                <X className="size-5" aria-hidden />
              </IconButton>
            </div>
            {sidebar(() => setDrawer(false))}
          </aside>
        </div>
      )}

      <header className="sticky top-0 z-30 border-b border-ink-100/80 bg-sand-50/90 backdrop-blur">
        <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
          <div className="flex items-center gap-2 lg:hidden">
            <IconButton label="Open menu" onClick={() => setDrawer(true)}>
              <Menu className="size-5" aria-hidden />
            </IconButton>
            <Logo to="/dashboard" />
          </div>
          <p className="hidden text-sm text-ink-500 lg:block">Plan solo. Explore together.</p>
          <div className="flex items-center gap-1.5">
            <Link
              to="/notifications"
              aria-label={badges.notifications ? `Notifications, ${badges.notifications} unread` : 'Notifications'}
              className="relative inline-flex size-10 items-center justify-center rounded-full text-ink-600 transition hover:bg-ink-100 hover:text-ink-900"
            >
              <Bell className="size-5" aria-hidden />
              {badges.notifications > 0 && (
                <span
                  className="absolute top-1.5 right-1.5 size-2.5 rounded-full bg-coral-500 ring-2 ring-sand-50"
                  aria-hidden
                />
              )}
            </Link>
            <UserMenu />
          </div>
        </div>
      </header>

      <main
        id="main"
        className={cn(
          'mx-auto w-full max-w-6xl px-4 pt-7 sm:px-6 lg:px-10',
          isChat ? 'pb-24 lg:pb-8' : 'pb-28 lg:pb-16',
        )}
      >
        <VerifyBanner />
        <Outlet />
      </main>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Quick navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-ink-100 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {tabs.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'relative flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold',
                    isActive ? 'text-brand-700' : 'text-ink-500',
                  )
                }
              >
                <item.icon className="size-5" aria-hidden />
                {{ 'My trips': 'Trips', 'Unknown Duo': 'Duo' }[item.label] ?? item.label}
                {item.badge ? (
                  <span
                    className="absolute top-1.5 left-1/2 ml-2 size-2.5 rounded-full bg-coral-500 ring-2 ring-white"
                    aria-label={`${item.badge} unread`}
                  />
                ) : null}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

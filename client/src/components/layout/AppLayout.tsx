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
  MessageCircle,
  Settings,
  ShieldCheck,
  Sparkles,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import type { ConversationDTO } from '@wandermatch/shared';
import { Avatar, Button, Notice, useToast } from '@/components/common';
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
    { to: '/matches', label: 'Matches', icon: Heart },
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
        className="flex items-center gap-2 rounded-full p-1 pr-3 transition hover:bg-ink-900/6"
      >
        <Avatar user={me} size="sm" />
        <span className="hidden max-w-32 truncate text-sm font-semibold text-ink-800 sm:block">
          {me.name.split(' ')[0]}
        </span>
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-3 w-60 origin-top-right animate-pop rounded-3xl bg-white p-2 shadow-lift ring-1 ring-black/5"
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
  const isChat = location.pathname.startsWith('/chat/');

  const nav: NavItem[] = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/explore', label: 'Explore', icon: Compass },
    { to: '/trips', label: 'Trips', icon: Map },
    { to: '/unknown-duo', label: 'Unknown Duo', icon: Sparkles },
    { to: '/matches', label: 'Matches', icon: Heart },
    { to: '/chat', label: 'Chat', icon: MessageCircle, badge: badges.messages },
  ];
  const dock: NavItem[] = [nav[0]!, nav[1]!, { ...nav[3]!, label: 'Duo' }, nav[5]!, nav[2]!];

  return (
    <div className="min-h-dvh">
      <SkipLink />
      <header className="pointer-events-none fixed inset-x-0 top-0 z-40 px-3 pt-3 sm:pt-4">
        <div className="glass pointer-events-auto mx-auto flex h-14 w-full max-w-6xl items-center gap-4 rounded-full pr-2 pl-5">
          <Logo to="/dashboard" />
          <nav aria-label="Primary" className="hidden flex-1 items-center justify-center gap-0.5 lg:flex">
            {nav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'relative flex items-center gap-2 rounded-full px-3.5 py-2 text-[13px] font-medium transition-all duration-300',
                    isActive
                      ? 'bg-ink-900 text-white shadow-[0_6px_18px_-8px_rgb(0_0_0/0.6)]'
                      : 'text-ink-600 hover:bg-ink-900/6 hover:text-ink-900',
                  )
                }
              >
                {item.label}
                {item.badge ? (
                  <span
                    className="bg-sunrise rounded-full px-1.5 py-0.5 text-[10px] leading-none font-bold text-white"
                    aria-label={`${item.badge} unread`}
                  >
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                ) : null}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1 lg:ml-0">
            {me.role === 'ADMIN' && (
              <Link
                to="/admin"
                className="mr-1 hidden rounded-full bg-ink-900/6 px-3 py-1.5 text-xs font-semibold text-ink-700 transition hover:bg-ink-900 hover:text-white sm:block"
              >
                Admin
              </Link>
            )}
            <Link
              to="/notifications"
              aria-label={badges.notifications ? `Notifications, ${badges.notifications} unread` : 'Notifications'}
              className="relative inline-flex size-10 items-center justify-center rounded-full text-ink-600 transition hover:bg-ink-900/6 hover:text-ink-900"
            >
              <Bell className="size-5" aria-hidden />
              {badges.notifications > 0 && (
                <span
                  className="bg-sunrise absolute top-2 right-2 size-2.5 rounded-full ring-2 ring-white"
                  aria-hidden
                />
              )}
            </Link>
            <UserMenu />
          </div>
        </div>
      </header>

      {/* Each navigation replays a soft entrance so pages feel like they arrive. */}
      <main
        id="main"
        key={location.pathname}
        className={cn(
          'mx-auto w-full max-w-6xl animate-rise px-5 pt-28 sm:px-8',
          isChat ? 'pb-28 lg:pb-10' : 'pb-36 lg:pb-24',
        )}
      >
        <VerifyBanner />
        <Outlet />
      </main>

      {/* Mobile: a floating dock instead of a full-width tab bar */}
      <nav
        aria-label="Quick navigation"
        className="fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden"
      >
        <ul className="mx-auto grid max-w-md grid-cols-5 border border-white/10 bg-ink-900/92 backdrop-blur-xl rounded-[1.6rem] p-1.5 shadow-lift">
          {dock.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'relative flex flex-col items-center gap-1 rounded-[1.2rem] py-2 text-[10.5px] font-semibold transition-all duration-300',
                    isActive ? 'bg-white text-ink-900' : 'text-white/70',
                  )
                }
              >
                <item.icon className="size-5" aria-hidden />
                {item.label}
                {item.badge ? (
                  <span
                    className="absolute top-1.5 left-1/2 ml-2 size-2.5 rounded-full bg-coral-500 ring-2 ring-ink-950"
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

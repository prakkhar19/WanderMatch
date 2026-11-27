import { NavLink, Outlet } from 'react-router';
import { cn } from '@/lib/format';

const TABS = [
  { to: '/admin', label: 'Overview', end: true },
  { to: '/admin/users', label: 'Users' },
  { to: '/admin/trips', label: 'Trips' },
  { to: '/admin/matches', label: 'Matches' },
  { to: '/admin/reports', label: 'Reports' },
  { to: '/admin/analytics', label: 'Analytics' },
];

/** Sub-navigation for the admin area (rendered inside the main app shell). */
export function AdminLayout() {
  return (
    <div>
      <div className="mb-6 flex items-center gap-3">
        <span className="rounded-full bg-ink-900 px-3 py-1 text-xs font-bold tracking-wide text-white uppercase">
          Admin
        </span>
        <p className="text-sm text-ink-600">Moderation actions are recorded in the audit log.</p>
      </div>
      <nav aria-label="Admin sections" className="mb-8 flex gap-1 overflow-x-auto border-b border-ink-200">
        {TABS.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) =>
              cn(
                '-mb-px border-b-2 px-4 py-3 text-sm font-semibold whitespace-nowrap transition',
                isActive ? 'border-brand-600 text-brand-800' : 'border-transparent text-ink-600 hover:text-ink-900',
              )
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}

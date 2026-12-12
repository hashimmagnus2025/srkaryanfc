import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Bell, Boxes, Building2, CalendarDays, ClipboardList, LayoutDashboard, LogOut, Menu, Package, ReceiptText, Settings, ShieldCheck, Store, Ticket, Users, UserCog, Wallet, BarChart3, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useFetch } from '../lib/hooks.js';
import api from '../lib/api.js';
import { Logo } from './ui.jsx';
import { ROLE_LABEL, fmtDateTime } from '../lib/format.js';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, perm: 'dashboard:read', end: true },
  { to: '/branches', label: 'Branches', icon: Building2, perm: 'branch:update' },
  { to: '/users', label: 'Users & Roles', icon: UserCog, perm: 'user:read' },
  { to: '/events', label: 'Events', icon: CalendarDays, perm: 'event:read' },
  { to: '/packages', label: 'Packages', icon: Package, perm: 'package:read' },
  { to: '/members', label: 'Members', icon: Users, perm: 'member:read' },
  { to: '/bookings', label: 'Bookings', icon: Ticket, perm: 'booking:read' },
  { to: '/payments', label: 'Payments', icon: Wallet, perm: 'payment:read' },
  { to: '/expenses', label: 'Expenses', icon: ReceiptText, perm: 'expense:read' },
  { to: '/inventory', label: 'Inventory', icon: Boxes, perm: 'inventory:read' },
  { to: '/vendors', label: 'Vendors', icon: Store, perm: 'vendor:read' },
  { to: '/reports', label: 'Reports', icon: BarChart3, perm: 'report:ops' },
  { to: '/audit-logs', label: 'Audit Logs', icon: ClipboardList, perm: 'audit:read' },
  { to: '/settings', label: 'Settings', icon: Settings, perm: 'notification:read' },
];

function Sidebar({ onNavigate }) {
  const { can } = useAuth();
  return (
    <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-3" aria-label="Main">
      {NAV.filter((n) => can(n.perm)).map(({ to, label, icon: Icon, end }) => (
        <NavLink key={to} to={to} end={end} onClick={onNavigate}
          className={({ isActive }) => `group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${isActive ? 'bg-gradient-to-r from-brand/25 to-transparent text-white shadow-[inset_3px_0_0_var(--color-brand)]' : 'text-zinc-400 hover:bg-white/5 hover:text-white'}`}>
          <Icon size={18} className="shrink-0 group-hover:text-brand" />{label}
        </NavLink>
      ))}
    </nav>
  );
}

function BranchSwitcher() {
  const { isSuper, branchId, selectBranch } = useAuth();
  const { data } = useFetch('/branches', undefined, { enabled: isSuper });
  if (!isSuper) return null;
  return (
    <select className="input !w-auto max-w-[11rem] !py-1.5 text-xs sm:max-w-xs" value={branchId} onChange={(e) => selectBranch(e.target.value)} aria-label="Branch filter">
      <option value="">All branches</option>
      {data?.items.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
    </select>
  );
}

function Bell_() {
  const [open, setOpen] = useState(false);
  const { data, reload } = useFetch('/notifications', { limit: 8 });
  const ref = useRef(null);
  useEffect(() => {
    const h = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h);
  }, []);
  useEffect(() => { const t = setInterval(reload, 60000); return () => clearInterval(t); }, [reload]);
  const markAll = async () => { await api.post('/notifications/read', {}); reload(); };
  return (
    <div className="relative" ref={ref}>
      <button className="relative rounded-lg p-2 text-zinc-300 hover:bg-white/5" onClick={() => setOpen((o) => !o)} aria-label="Notifications">
        <Bell size={19} />
        {data?.unread > 0 && <span className="absolute right-0.5 top-0.5 flex min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold">{data.unread > 99 ? '99+' : data.unread}</span>}
      </button>
      {open && (
        <div className="card absolute right-0 z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-3 py-2"><span className="h-display text-sm font-semibold">Notifications</span>{data?.unread > 0 && <button className="text-xs text-brand hover:underline" onClick={markAll}>Mark all read</button>}</div>
          <ul className="max-h-80 divide-y divide-line overflow-y-auto">
            {!data?.items.length && <li className="p-4 text-center text-sm text-muted">No notifications yet</li>}
            {data?.items.map((n) => (
              <li key={n._id} className={`px-3 py-2.5 text-sm ${n.read ? 'text-zinc-400' : 'bg-brand/5 text-zinc-100'}`}>
                <p>{n.message}</p><p className="mt-0.5 text-xs text-muted">{fmtDateTime(n.createdAt)}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default function Layout() {
  const { user, branch, logout, isSuper } = useAuth();
  const [drawer, setDrawer] = useState(false);
  const loc = useLocation();
  const nav = useNavigate();
  useEffect(() => setDrawer(false), [loc.pathname]);

  const Brand = (
    <div className="flex h-16 items-center border-b border-line px-4"><Logo className="h-10" textSize="text-lg" /></div>
  );
  return (
    <div className="flex min-h-full">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-panel/95 lg:flex">
        {Brand}<Sidebar />
        <div className="border-t border-line p-3 text-xs text-muted"><ShieldCheck size={14} className="mr-1 inline text-brand" />Secure session</div>
      </aside>
      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/70" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-line bg-panel">
            <div className="flex items-center justify-between pr-2">{Brand}<button onClick={() => setDrawer(false)} className="p-2" aria-label="Close menu"><X size={20} /></button></div>
            <Sidebar onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-line bg-ink/85 px-3 backdrop-blur sm:px-6">
          <button className="rounded-lg p-2 hover:bg-white/5 lg:hidden" onClick={() => setDrawer(true)} aria-label="Open menu"><Menu size={20} /></button>
          <div className="min-w-0 flex-1">
            {!isSuper && branch && <p className="h-display truncate text-sm font-semibold text-zinc-200">{branch.name}</p>}
            {isSuper && <BranchSwitcher />}
          </div>
          <Bell_ />
          <div className="hidden text-right leading-tight sm:block"><p className="text-sm font-medium">{user.name}</p><p className="text-xs text-muted">{ROLE_LABEL[user.role]}</p></div>
          <button className="btn-ghost btn-sm" onClick={async () => { await logout(); nav('/login'); }} aria-label="Log out"><LogOut size={15} /><span className="hidden sm:inline">Logout</span></button>
        </header>
        <main className="mx-auto w-full max-w-[1500px] flex-1 px-3 py-6 sm:px-6"><Outlet /></main>
      </div>
    </div>
  );
}

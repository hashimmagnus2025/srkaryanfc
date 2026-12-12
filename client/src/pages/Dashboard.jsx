import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Banknote, CalendarClock, Hourglass, PiggyBank, Receipt, Scale, Ticket, TrendingUp, Users, Wallet } from 'lucide-react';
import { useFetch } from '../lib/hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import { ErrorState, PageHeader, PageLoader, Section, Select, StatCard, StatusBadge, EmptyState } from '../components/ui.jsx';
import { fmtDate, fmtDateTime, inr, label } from '../lib/format.js';

const COLORS = ['#E50914', '#F5C518', '#38BDF8', '#34D399', '#A78BFA', '#FB923C', '#94A3B8'];
const axis = { stroke: '#71717a', fontSize: 11, tickLine: false, axisLine: false };
const tip = { contentStyle: { background: '#121212', border: '1px solid #2a2a2d', borderRadius: 8, fontSize: 12 }, labelStyle: { color: '#a1a1aa' }, itemStyle: { color: '#fff' }, cursor: { fill: 'rgba(255,255,255,.04)' } };
const short = (d) => { const [, m, day] = d.split('-'); return `${+day}/${+m}`; };

const ChartBox = ({ title, children, empty }) => (
  <Section title={title}>{empty ? <EmptyState title="No data yet" hint="This chart fills in as records are added." /> : <div className="h-64">{children}</div>}</Section>
);

export default function Dashboard() {
  const { can, isSuper, branchId } = useAuth();
  const [eventId, setEventId] = useState('');
  const events = useFetch('/events', { limit: 100, sort: '-date' });
  const { data, loading, error, reload } = useFetch('/dashboard', { eventId: eventId || undefined });
  const fin = can('dashboard:finance');

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageLoader />;
  const { stats: s, charts: c } = data;
  const pl = s.profitLoss;

  return (
    <div className={loading ? 'opacity-70 transition' : ''}>
      <PageHeader title="Dashboard" subtitle={isSuper && !branchId ? 'All branches' : 'Live figures from your records'}
        actions={<Select value={eventId} onChange={setEventId} placeholder="All events" options={(events.data?.items || []).map((e) => ({ value: e._id, label: `${e.title}${isSuper && !branchId ? ` · ${e.branch?.name || ''}` : ''}` }))} aria-label="Event filter" />} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        <StatCard title="Registered members" value={s.members} icon={Users} />
        <StatCard title="Total bookings" value={s.bookings} icon={Ticket} sub={`${s.bookingsByStatus.confirmed} confirmed · ${s.bookingsByStatus.pending} pending · ${s.bookingsByStatus.cancelled} cancelled`} />
        {s.packages.slice(0, 4).map((p) => <StatCard key={p.name} title={`${p.name} bookings`} value={p.count} icon={Ticket} sub={fin ? `${inr(p.revenue)} expected` : undefined} />)}
        {fin && <>
          <StatCard title="Expected revenue" value={inr(s.expectedRevenue)} icon={Banknote} sub="All active bookings" />
          <StatCard title="Received payments" value={inr(s.receivedRevenue)} icon={Wallet} tone="good" sub="Payments − refunds" />
          <StatCard title="Pending payments" value={inr(s.pendingPayments)} icon={Hourglass} tone={s.pendingPayments > 0 ? 'bad' : 'default'} />
          <StatCard title="Total expenses" value={inr(s.totalExpenses)} icon={Receipt} />
          <StatCard title="Current balance" value={inr(s.currentBalance)} icon={PiggyBank} tone={s.currentBalance >= 0 ? 'good' : 'bad'} sub="Received − expenses" />
          <StatCard title={pl >= 0 ? 'Profit' : 'Loss'} value={inr(Math.abs(pl))} icon={pl >= 0 ? TrendingUp : Scale} tone={pl >= 0 ? 'good' : 'bad'} sub={`Projected if all collected: ${inr(s.projectedProfit)}`} />
        </>}
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <ChartBox title="Daily registrations (30 days)" empty={!c.dailyRegistrations.some((d) => d.count)}>
          <ResponsiveContainer><AreaChart data={c.dailyRegistrations} margin={{ left: -20, right: 8, top: 8 }}>
            <defs><linearGradient id="gReg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#E50914" stopOpacity={0.5} /><stop offset="100%" stopColor="#E50914" stopOpacity={0} /></linearGradient></defs>
            <CartesianGrid stroke="#27272a" vertical={false} /><XAxis dataKey="date" tickFormatter={short} {...axis} interval={4} /><YAxis allowDecimals={false} {...axis} />
            <Tooltip {...tip} labelFormatter={(d) => fmtDate(d)} formatter={(v) => [v, 'Registrations']} />
            <Area type="monotone" dataKey="count" stroke="#E50914" strokeWidth={2} fill="url(#gReg)" />
          </AreaChart></ResponsiveContainer>
        </ChartBox>
        <ChartBox title="Package distribution" empty={!c.packageDistribution.length}>
          <ResponsiveContainer><PieChart>
            <Pie data={c.packageDistribution} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={2} stroke="#121212">{c.packageDistribution.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie>
            <Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 12 }} />
          </PieChart></ResponsiveContainer>
        </ChartBox>
        {fin && <>
          <ChartBox title="Payment collection (30 days)" empty={!c.paymentCollection.some((d) => d.amount)}>
            <ResponsiveContainer><BarChart data={c.paymentCollection} margin={{ left: -10, right: 8, top: 8 }}>
              <CartesianGrid stroke="#27272a" vertical={false} /><XAxis dataKey="date" tickFormatter={short} {...axis} interval={4} /><YAxis {...axis} />
              <Tooltip {...tip} labelFormatter={(d) => fmtDate(d)} formatter={(v) => [inr(v), 'Collected']} />
              <Bar dataKey="amount" fill="#34D399" radius={[3, 3, 0, 0]} />
            </BarChart></ResponsiveContainer>
          </ChartBox>
          <ChartBox title="Expense categories" empty={!c.expenseCategories.length}>
            <ResponsiveContainer><BarChart data={c.expenseCategories.map((x) => ({ ...x, name: label(x.category) }))} layout="vertical" margin={{ left: 30, right: 12 }}>
              <CartesianGrid stroke="#27272a" horizontal={false} /><XAxis type="number" {...axis} /><YAxis type="category" dataKey="name" width={110} {...axis} />
              <Tooltip {...tip} formatter={(v) => [inr(v), 'Spent']} /><Bar dataKey="amount" fill="#E50914" radius={[0, 3, 3, 0]} />
            </BarChart></ResponsiveContainer>
          </ChartBox>
        </>}
        {c.branchComparison && (
          <div className="lg:col-span-2"><ChartBox title="Branch comparison" empty={!c.branchComparison.length}>
            <ResponsiveContainer><BarChart data={c.branchComparison} margin={{ left: -10, right: 8, top: 8 }}>
              <CartesianGrid stroke="#27272a" vertical={false} /><XAxis dataKey="name" {...axis} /><YAxis {...axis} />
              <Tooltip {...tip} formatter={(v, n) => [n === 'bookings' ? v : inr(v), label(n)]} /><Legend wrapperStyle={{ fontSize: 12 }} />
              {fin ? <><Bar dataKey="expected" name="Expected" fill="#38BDF8" radius={[3, 3, 0, 0]} /><Bar dataKey="received" name="Received" fill="#34D399" radius={[3, 3, 0, 0]} /><Bar dataKey="expenses" name="Expenses" fill="#E50914" radius={[3, 3, 0, 0]} /></> : <Bar dataKey="bookings" name="Bookings" fill="#E50914" radius={[3, 3, 0, 0]} />}
            </BarChart></ResponsiveContainer>
          </ChartBox></div>
        )}
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Section title="Recent registrations" actions={<Link to="/bookings" className="text-xs text-brand hover:underline">View all</Link>}>
          {!data.recentRegistrations.length ? <EmptyState title="No registrations yet" /> : (
            <ul className="divide-y divide-line">{data.recentRegistrations.map((b) => (
              <li key={b._id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <Link to={`/bookings/${b._id}`} className="min-w-0 hover:text-brand"><p className="truncate font-medium">{b.fullName}</p><p className="truncate text-xs text-muted">{b.bookingCode} · {b.packageName}</p></Link>
                <div className="flex shrink-0 flex-col items-end gap-1"><StatusBadge status={b.status} /><span className="text-xs text-muted">{fmtDate(b.createdAt)}</span></div>
              </li>))}</ul>
          )}
        </Section>
        {fin ? (
          <Section title="Recent transactions" actions={can('payment:read') && <Link to="/payments" className="text-xs text-brand hover:underline">View all</Link>}>
            {!data.recentTransactions.length ? <EmptyState title="No payments recorded yet" /> : (
              <ul className="divide-y divide-line">{data.recentTransactions.map((p) => (
                <li key={p._id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0"><p className="truncate font-medium">{p.memberName}</p><p className="truncate text-xs text-muted">{p.bookingCode} · {label(p.method)} · {fmtDateTime(p.paymentDate)}</p></div>
                  <span className={`shrink-0 font-semibold tabular-nums ${p.type === 'refund' ? 'text-red-400' : 'text-emerald-400'}`}>{p.type === 'refund' ? '−' : '+'}{inr(p.amount)}</span>
                </li>))}</ul>
            )}
          </Section>
        ) : (
          <Section title="Upcoming events"><UpcomingList events={data.upcomingEvents} /></Section>
        )}
      </div>
      {fin && <div className="mt-4"><Section title="Upcoming events"><UpcomingList events={data.upcomingEvents} /></Section></div>}
    </div>
  );
}

function UpcomingList({ events }) {
  if (!events.length) return <EmptyState title="No upcoming events" hint="Create an event to open registrations." />;
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{events.map((e) => (
      <li key={e._id} className="rounded-lg border border-line bg-panel p-3">
        <div className="flex items-start justify-between gap-2"><p className="font-medium">{e.title}</p><StatusBadge status={e.status} /></div>
        <p className="mt-2 flex items-center gap-1.5 text-xs text-muted"><CalendarClock size={13} />{fmtDateTime(e.date)}</p>
        <p className="mt-1 truncate text-xs text-muted">{e.venue}{e.branchId?.name ? ` · ${e.branchId.name}` : ''}</p>
        <p className="mt-2 text-xs"><span className="font-semibold text-white">{e.bookedCount}</span><span className="text-muted"> booked{e.totalSlots > 0 ? ` / ${e.totalSlots} slots` : ' · unlimited slots'}</span></p>
      </li>))}</ul>
  );
}

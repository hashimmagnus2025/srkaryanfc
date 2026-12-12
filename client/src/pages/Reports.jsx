import { useEffect, useMemo, useState } from 'react';
import { useFetch } from '../lib/hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import ExportMenu from '../components/ExportMenu.jsx';
import { DataTable, ErrorState, PageHeader, Select, StatCard } from '../components/ui.jsx';
import { fmtDate, fmtDateTime, inr } from '../lib/format.js';

const cell = (c, v) => {
  if (v === null || v === undefined || v === '') return '—';
  if (c.type === 'money') return <span className={`tabular-nums ${v < 0 ? 'text-red-400' : ''}`}>{inr(v)}</span>;
  if (c.type === 'number') return <span className="tabular-nums">{v}</span>;
  if (c.type === 'date') return fmtDate(v);
  if (c.type === 'datetime') return fmtDateTime(v);
  return v;
};

export default function Reports() {
  const { branchId } = useAuth();
  const list = useFetch('/reports');
  const events = useFetch('/events', { limit: 100, sort: '-date' });
  const [type, setType] = useState('');
  const [f, setF] = useState({ eventId: '', from: '', to: '' });
  useEffect(() => { if (!type && list.data?.items.length) setType(list.data.items[0].type); }, [list.data, type]);
  const params = useMemo(() => ({ eventId: f.eventId || undefined, from: f.from || undefined, to: f.to || undefined }), [f]);
  const rep = useFetch(`/reports/${type}`, params, { enabled: !!type });

  if (list.error) return <ErrorState message={list.error} onRetry={list.reload} />;
  const cols = rep.data?.columns.map((c) => ({ key: c.key, label: c.label, render: (r) => cell(c, r[c.key]), className: c.type === 'money' || c.type === 'number' ? 'text-right' : '' })) || [];
  const rows = (rep.data?.rows || []).map((r, i) => ({ ...r, _id: i }));
  return (
    <>
      <PageHeader title="Reports & Analytics" subtitle="Preview on screen, then export to CSV, Excel or PDF."
        actions={type && <ExportMenu url={`/reports/${type}`} params={{ ...params, branchId: branchId || undefined }} />} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Select value={type} onChange={setType} options={(list.data?.items || []).map((r) => ({ value: r.type, label: r.title }))} aria-label="Report" className="min-w-64" />
        <Select value={f.eventId} onChange={(v) => setF({ ...f, eventId: v })} placeholder="All events" options={(events.data?.items || []).map((e) => ({ value: e._id, label: e.title }))} />
        <input type="date" className="input lg:w-auto" aria-label="From date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />
        <input type="date" className="input lg:w-auto" aria-label="To date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} />
      </div>
      {rep.data?.summary?.length > 0 && <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">{rep.data.summary.filter((s) => !s.label.startsWith(' ')).map((s) => <StatCard key={s.label} title={s.label} value={s.type === 'money' ? inr(s.value) : s.value} tone={s.type === 'money' && s.label.toLowerCase().includes('profit') ? (s.value >= 0 ? 'good' : 'bad') : 'default'} />)}</div>}
      <DataTable columns={cols} rows={rows} loading={rep.loading} error={rep.error} onRetry={rep.reload} empty={{ title: 'No data for these filters', hint: 'Try widening the date range or choosing another event.' }} />
    </>
  );
}

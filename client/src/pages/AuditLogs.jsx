import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useList, useSearch } from '../lib/hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Badge, DataTable, FilterBar, PageHeader, SearchInput, Select } from '../components/ui.jsx';
import { fmtDateTime } from '../lib/format.js';

const ENTITIES = ['Booking', 'Payment', 'Expense', 'Event', 'Package', 'Member', 'Inventory', 'Vendor', 'User', 'Branch', 'Report'];
const TONE = { create: 'green', update: 'blue', delete: 'red', void: 'red', login: 'grey', login_failed: 'red', status_change: 'amber', payment: 'green', refund: 'violet' };

export default function AuditLogs() {
  const { isSuper } = useAuth();
  const list = useList('/audit-logs', { limit: 25, sort: '-createdAt' });
  const [q, setQ] = useSearch(list);
  const [open, setOpen] = useState({});
  const p = list.params;
  const columns = [
    { key: 'createdAt', label: 'When', sortable: true, render: (a) => <span className="whitespace-nowrap">{fmtDateTime(a.createdAt)}</span> },
    { key: 'userName', label: 'User', sortable: true, render: (a) => <div><p>{a.userName}</p><p className="text-xs text-muted">{a.role?.replace(/_/g, ' ')}{isSuper && a.branch ? ` · ${a.branch.name}` : ''}</p></div> },
    { key: 'action', label: 'Action', sortable: true, render: (a) => <Badge tone={TONE[a.action] || 'grey'}>{a.action.replace(/_/g, ' ')}</Badge> },
    { key: 'entity', label: 'Entity', sortable: true, hideOnMobile: true },
    { key: 'summary', label: 'Details', render: (a) => (
      <div className="max-w-xl">
        <button className="flex items-start gap-1 text-left" disabled={!a.changes} onClick={() => setOpen((o) => ({ ...o, [a._id]: !o[a._id] }))}>{a.changes && (open[a._id] ? <ChevronDown size={14} className="mt-0.5 shrink-0" /> : <ChevronRight size={14} className="mt-0.5 shrink-0" />)}<span>{a.summary}</span></button>
        {open[a._id] && <pre className="mt-2 overflow-x-auto rounded bg-panel p-2 text-xs text-zinc-300">{JSON.stringify(a.changes, null, 2)}</pre>}
      </div>) },
    { key: 'ip', label: 'IP', hideOnMobile: true, render: (a) => <span className="text-xs text-muted">{a.ip}</span> },
  ];
  return (
    <>
      <PageHeader title="Audit Logs" subtitle="An append-only record of who changed what." />
      <FilterBar>
        <SearchInput value={q} onChange={setQ} placeholder="Search summary, user, id" className="lg:w-72" />
        <Select value={p.entity} onChange={(v) => list.setParam('entity', v || undefined)} placeholder="All entities" options={ENTITIES} />
        <input type="date" className="input lg:w-auto" aria-label="From date" value={p.from || ''} onChange={(e) => list.setParam('from', e.target.value || undefined)} />
        <input type="date" className="input lg:w-auto" aria-label="To date" value={p.to || ''} onChange={(e) => list.setParam('to', e.target.value || undefined)} />
      </FilterBar>
      <DataTable columns={columns} rows={list.items} loading={list.loading} error={list.error} onRetry={list.reload} sort={p.sort} onSort={list.setSort} pagination={list.pagination} onPage={(n) => list.setParam('page', n)} empty={{ title: 'No audit entries match' }} />
    </>
  );
}

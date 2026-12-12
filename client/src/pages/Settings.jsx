import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { CheckCircle2, XCircle } from 'lucide-react';
import api from '../lib/api.js';
import { useFetch, useList } from '../lib/hooks.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useAction } from '../lib/useAction.js';
import BranchSettingsForm from '../components/BranchSettingsForm.jsx';
import { DL, DataTable, ErrorState, FormField, PageHeader, PageLoader, Section, Select, Spinner, StatusBadge } from '../components/ui.jsx';
import { ROLE_LABEL, fmtDateTime, label } from '../lib/format.js';

function PasswordCard() {
  const { register, handleSubmit, watch, reset, formState: { errors } } = useForm();
  const { busy, run } = useAction();
  return (
    <Section title="Change password">
      <form onSubmit={handleSubmit((d) => run(async () => { await api.post('/auth/change-password', { currentPassword: d.currentPassword, newPassword: d.newPassword }); reset(); }, 'Password updated'))} className="space-y-3" noValidate>
        <FormField label="Current password" type="password" autoComplete="current-password" error={errors.currentPassword} {...register('currentPassword', { required: 'Required' })} />
        <FormField label="New password" type="password" autoComplete="new-password" hint="At least 8 characters, with letters and numbers" error={errors.newPassword}
          {...register('newPassword', { required: 'Required', minLength: { value: 8, message: 'At least 8 characters' }, validate: (v) => (/[A-Za-z]/.test(v) && /\d/.test(v)) || 'Use letters and numbers' })} />
        <FormField label="Confirm new password" type="password" autoComplete="new-password" error={errors.confirm} {...register('confirm', { validate: (v) => v === watch('newPassword') || 'Passwords do not match' })} />
        <button className="btn-primary" disabled={busy}>{busy && <Spinner className="!text-white" />}Update password</button>
      </form>
    </Section>
  );
}

const Check = ({ ok, children }) => <li className="flex items-center gap-2 text-sm">{ok ? <CheckCircle2 size={16} className="text-emerald-400" /> : <XCircle size={16} className="text-zinc-500" />}{children}</li>;

export default function SettingsPage() {
  const { user, branch, can, isSuper, branchId } = useAuth();
  const [pick, setPick] = useState('');
  const branches = useFetch('/branches', undefined, { enabled: isSuper });
  const targetId = isSuper ? (branchId || pick) : user.branchId;
  const b = useFetch(`/branches/${targetId}`, undefined, { enabled: !!targetId && can('settings:write') });
  const status = useFetch('/notifications/status');
  const log = useList('/notifications', { limit: 10, channel: 'whatsapp' }, { enabled: can('notification:read') && !!targetId || isSuper });

  return (
    <>
      <PageHeader title="Settings" subtitle="Account security and branch rules." />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Section title="My account"><DL items={[['Name', user.name], ['Email', user.email], ['Role', ROLE_LABEL[user.role]], ['Branch', branch?.name || 'All branches'], ['Last login', fmtDateTime(user.lastLoginAt)]]} /></Section>
          <PasswordCard />
          <Section title="Server integrations">
            {status.loading ? <Spinner /> : status.error ? <p className="text-sm text-red-400">{status.error}</p> : (
              <ul className="space-y-2">
                <Check ok={status.data.whatsappConfigured}>WhatsApp provider {status.data.whatsappConfigured ? `configured (${status.data.whatsappProvider})` : 'not configured – set WHATSAPP_* variables on the server'}</Check>
                <Check ok={status.data.emailConfigured}>Email (SMTP) {status.data.emailConfigured ? 'configured' : 'not configured – password reset links are logged on the server'}</Check>
              </ul>)}
            <p className="mt-3 text-xs text-muted">Credentials are only ever read from server environment variables – never stored in the database or shown here.</p>
          </Section>
        </div>
        <div className="space-y-4">
          {can('settings:write') && (
            <Section title={`Branch rules${b.data ? ` · ${b.data.name}` : ''}`}>
              {isSuper && !branchId && <Select className="mb-4 w-full" value={pick} onChange={setPick} placeholder="Choose a branch…" options={(branches.data?.items || []).map((x) => ({ value: x._id, label: x.name }))} aria-label="Branch" />}
              {!targetId ? <p className="text-sm text-muted">Choose a branch to edit its rules.</p> : b.loading ? <PageLoader /> : b.error ? <ErrorState message={b.error} onRetry={b.reload} /> :
                <BranchSettingsForm key={b.data._id + b.data.updatedAt} branch={b.data} onSaved={b.reload} whatsappReady={status.data?.whatsappConfigured} />}
            </Section>
          )}
          <Section title="Recent WhatsApp messages">
            <DataTable rows={list_rows(log)} loading={log.loading} error={log.error} onRetry={log.reload}
              columns={[{ key: 'createdAt', label: 'When', render: (n) => fmtDateTime(n.createdAt) }, { key: 'type', label: 'Type', render: (n) => label(n.type) }, { key: 'recipient', label: 'To' }, { key: 'status', label: 'Status', render: (n) => <StatusBadge status={n.status} /> }]}
              empty={{ title: 'No WhatsApp messages', hint: 'Enable WhatsApp in branch rules to start sending.' }} />
          </Section>
        </div>
      </div>
    </>
  );
}
const list_rows = (l) => l.items;

import { useState } from 'react';
import { Download } from 'lucide-react';
import { download, errMsg } from '../lib/api.js';
import { useToast } from '../context/Toast.jsx';
import { Spinner } from './ui.jsx';

export default function ExportMenu({ url, params }) {
  const [busy, setBusy] = useState('');
  const toast = useToast();
  const go = async (format) => {
    setBusy(format);
    try { await download(url, { ...params, page: undefined, limit: undefined, sort: undefined, format }); } catch (e) { toast.error(e?.response?.data instanceof Blob ? 'Export failed' : errMsg(e)); }
    setBusy('');
  };
  return (
    <div className="flex items-center gap-1" role="group" aria-label="Export">
      <span className="mr-1 hidden items-center gap-1 text-xs text-muted sm:flex"><Download size={13} />Export</span>
      {[['csv', 'CSV'], ['xlsx', 'Excel'], ['pdf', 'PDF']].map(([f, l]) => (
        <button key={f} className="btn-ghost btn-sm" disabled={!!busy} onClick={() => go(f)}>{busy === f ? <Spinner className="!size-3" /> : null}{l}</button>
      ))}
    </div>
  );
}

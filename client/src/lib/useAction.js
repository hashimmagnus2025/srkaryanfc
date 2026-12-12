import { useCallback, useState } from 'react';
import { errMsg } from './api.js';
import { useToast } from '../context/Toast.jsx';

/** Wraps an async action: busy flag, error toast, optional success toast. Returns result or undefined on failure. */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn, success) => {
    setBusy(true);
    try { const r = await fn(); if (success) toast.success(success); return r ?? true; }
    catch (e) { toast.error(errMsg(e)); return undefined; }
    finally { setBusy(false); }
  }, [toast]);
  return { busy, run };
}

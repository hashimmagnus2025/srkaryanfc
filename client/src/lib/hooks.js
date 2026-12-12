import { useCallback, useEffect, useRef, useState } from 'react';
import api, { errMsg } from './api.js';
import { useAuth } from '../context/AuthContext.jsx';

/** Generic GET with loading/error/reload. Refetches when the super-admin's selected branch changes. */
export function useFetch(url, params, { enabled = true } = {}) {
  const { branchId } = useAuth();
  const [state, setState] = useState({ data: null, loading: enabled, error: null });
  const key = JSON.stringify([url, params, branchId]);
  const seq = useRef(0);
  const run = useCallback(async () => {
    if (!enabled || !url) return;
    const my = ++seq.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    try { const { data } = await api.get(url, { params }); if (my === seq.current) setState({ data, loading: false, error: null }); }
    catch (e) { if (my === seq.current) setState({ data: null, loading: false, error: errMsg(e) }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);
  useEffect(() => { run(); }, [run]);
  return { ...state, reload: run };
}

/** Paginated/sortable/filterable list backed by a paged API endpoint. */
export function useList(url, initial = {}, { enabled = true } = {}) {
  const [params, setParams] = useState({ page: 1, limit: 20, ...initial });
  const res = useFetch(url, params, { enabled });
  const setParam = useCallback((k, v) => setParams((p) => ({ ...p, [k]: v, page: k === 'page' ? v : 1 })), []);
  const setMany = useCallback((o) => setParams((p) => ({ ...p, ...o, page: 1 })), []);
  const setSort = useCallback((field) => setParams((p) => ({ ...p, sort: p.sort === field ? `-${field}` : field, page: 1 })), []);
  return { ...res, items: res.data?.items || [], pagination: res.data?.pagination, params, setParam, setMany, setSort };
}

export function useDebounced(value, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

/** Debounced search box bound to a list's `search` param. Returns [text, setText]. */
export function useSearch(list, key = 'search') {
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  useEffect(() => { if ((list.params[key] || '') !== dq) list.setParam(key, dq || undefined); }, [dq]); // eslint-disable-line react-hooks/exhaustive-deps
  return [q, setQ];
}

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api, { setSelectedBranch, getSelectedBranch } from '../lib/api.js';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: true, user: null, branch: null, permissions: [] });
  const [branchId, setBranchId] = useState(getSelectedBranch());

  const load = useCallback(async () => {
    if (window.location.pathname.startsWith('/register/')) { setState((s) => ({ ...s, loading: false })); return; } // public page needs no session
    try { const { data } = await api.get('/auth/me'); setState({ loading: false, ...data }); }
    catch { setState({ loading: false, user: null, branch: null, permissions: [] }); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const h = () => setState({ loading: false, user: null, branch: null, permissions: [] });
    window.addEventListener('auth:expired', h);
    return () => window.removeEventListener('auth:expired', h);
  }, []);

  const value = useMemo(() => ({
    ...state,
    isSuper: state.user?.role === 'super_admin',
    can: (p) => state.permissions.includes(p),
    // super admin's branch filter ('' = all branches); everyone else is pinned by the server
    branchId: state.user?.role === 'super_admin' ? branchId : '',
    selectBranch: (id) => { setSelectedBranch(id); setBranchId(id || ''); },
    async login(email, password) { const { data } = await api.post('/auth/login', { email, password }); setState({ loading: false, ...data }); return data; },
    async logout() { try { await api.post('/auth/logout'); } finally { setSelectedBranch(''); setBranchId(''); setState({ loading: false, user: null, branch: null, permissions: [] }); } },
    reload: load,
  }), [state, branchId, load]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

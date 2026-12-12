import axios from 'axios';

const api = axios.create({ baseURL: '/api', withCredentials: true });

// Super admin can pick a branch in the top bar; it is added to every GET as ?branchId=
let selectedBranch = localStorage.getItem('srk_branch') || '';
export const getSelectedBranch = () => selectedBranch;
export const setSelectedBranch = (id) => { selectedBranch = id || ''; id ? localStorage.setItem('srk_branch', id) : localStorage.removeItem('srk_branch'); };

api.interceptors.request.use((cfg) => {
  if (selectedBranch && (cfg.method || 'get') === 'get' && cfg.params?.branchId === undefined && !cfg.url.startsWith('/auth') && !cfg.skipBranch) {
    cfg.params = { ...cfg.params, branchId: selectedBranch };
  }
  return cfg;
});
api.interceptors.response.use((r) => r, (err) => {
  if (err.response?.status === 401 && !err.config.url.startsWith('/auth/')) window.dispatchEvent(new Event('auth:expired'));
  return Promise.reject(err);
});

export const errMsg = (e) => e?.response?.data?.message || (e?.code === 'ERR_NETWORK' ? 'Cannot reach the server' : e?.message) || 'Something went wrong';

/** Download a server-generated file (csv/xlsx/pdf) */
export async function download(url, params) {
  const res = await api.get(url, { params, responseType: 'blob' });
  const cd = res.headers['content-disposition'] || '';
  const name = /filename="([^"]+)"/.exec(cd)?.[1] || 'download';
  const href = URL.createObjectURL(res.data);
  const a = Object.assign(document.createElement('a'), { href, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 2000);
}
/** Open a protected file (e.g. receipt) in a new tab */
export async function openProtected(url) {
  const res = await api.get(url, { responseType: 'blob' });
  window.open(URL.createObjectURL(res.data), '_blank', 'noopener');
}
export default api;

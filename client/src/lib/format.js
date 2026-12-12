export const inr = (n) => { const v = Number(n || 0); return `${v < 0 ? '−' : ''}₹${Math.abs(v).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`; };
const tz = { timeZone: 'Asia/Kolkata' };
export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { ...tz, day: '2-digit', month: 'short', year: 'numeric' }) : '—');
export const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('en-IN', { ...tz, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
export const toInputDate = (d) => (d ? new Date(d).toLocaleDateString('en-CA', tz) : '');
export const toInputDateTime = (d) => { if (!d) return ''; const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
export const label = (s) => (s ? String(s).replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : '');
export const EXPENSE_CATEGORIES = ['tshirt_printing', 'wristband_printing', 'banner_printing', 'cake', 'movie_tickets', 'decoration', 'photography', 'transportation', 'marketing', 'other'];
export const PAYMENT_METHODS = ['upi', 'cash', 'bank_transfer', 'other'];
export const TSHIRT_SIZES = ['S', 'M', 'L', 'XL', 'XXL'];
export const ITEM_TYPES = ['tshirt', 'wristband', 'ticket', 'banner', 'other'];
export const ROLE_LABEL = { super_admin: 'Super Admin', branch_admin: 'Branch Admin', event_manager: 'Event Manager', finance_manager: 'Finance Manager' };
export const publicUrl = (branchSlug, eventSlug) => `${window.location.origin}/register/${branchSlug}/${eventSlug}`;
// Strip empty strings so optional fields are omitted
export const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== undefined && v !== null));

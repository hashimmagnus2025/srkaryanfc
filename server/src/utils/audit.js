import { AuditLog } from '../models/index.js';

const SENSITIVE = new Set(['passwordHash', 'password', 'resetTokenHash', 'resetTokenExpires', 'tokenVersion', '__v']);
const plain = (d) => (d?.toObject ? d.toObject() : d) || {};
const norm = (v) => (v instanceof Date ? v.toISOString() : v?._bsontype === 'ObjectId' ? String(v) : v);

export function diff(before, after) {
  const b = plain(before), a = plain(after), out = {};
  for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
    if (SENSITIVE.has(k) || ['updatedAt', 'createdAt'].includes(k)) continue;
    const x = JSON.stringify(norm(b[k])), y = JSON.stringify(norm(a[k]));
    if (x !== y) out[k] = { from: norm(b[k]) ?? null, to: norm(a[k]) ?? null };
  }
  return Object.keys(out).length ? out : null;
}

/** Fire-and-forget audit entry; never breaks the request. */
export async function audit(req, { action, entity, entityId, branchId, summary, before, after, changes }) {
  try {
    await AuditLog.create({
      userId: req?.user?._id ?? null,
      userName: req?.user?.name ?? 'system',
      role: req?.user?.role ?? '',
      branchId: branchId ?? req?.user?.branchId ?? null,
      action, entity,
      entityId: entityId ? String(entityId) : '',
      summary,
      changes: changes ?? (before || after ? diff(before, after) : null),
      ip: req?.ip ?? '',
    });
  } catch (e) {
    console.error('[audit] failed', e.message);
  }
}

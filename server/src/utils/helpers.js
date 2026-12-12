import mongoose from 'mongoose';
import { z } from 'zod';
import { badRequest } from './ApiError.js';

export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const oid = (v) => new mongoose.Types.ObjectId(String(v));
export const isOid = (v) => typeof v === 'string' && /^[a-f\d]{24}$/i.test(v);

export const slugify = (s) =>
  String(s).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 60) || 'item';

/** Zod helpers shared by routes */
export const zId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
export const zOptId = z.preprocess((v) => (v === '' || v === null ? undefined : v), zId.optional());
export const zMoney = z.coerce.number().finite().min(0).max(10_000_000).transform(round2);
export const zDate = z.coerce.date();
export const zStr = (max = 200) => z.string().trim().max(max);
export const zOptStr = (max = 500) => z.preprocess((v) => (v == null ? undefined : v), z.string().trim().max(max).optional());
export const zBoolStr = z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean());

/** pagination + sorting from a validated query */
export function paging(q, allowedSort, defaultSort = '-createdAt') {
  const page = Math.max(1, parseInt(q.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(q.limit) || 20));
  let sort = {};
  const raw = typeof q.sort === 'string' && q.sort ? q.sort : defaultSort;
  const field = raw.replace(/^-/, '');
  if (!allowedSort.includes(field)) throw badRequest(`Cannot sort by "${field}"`);
  sort[field] = raw.startsWith('-') ? -1 : 1;
  if (field !== '_id') sort._id = -1;
  return { page, limit, skip: (page - 1) * limit, sort };
}
export const pageResult = (items, total, { page, limit }) => ({
  items,
  pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
});

export const dayRange = (from, to) => {
  const r = {};
  if (from) r.$gte = new Date(from);
  if (to) { const d = new Date(to); d.setHours(23, 59, 59, 999); r.$lte = d; }
  return Object.keys(r).length ? r : undefined;
};

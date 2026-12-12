import { Router } from 'express';
import { z } from 'zod';
import { AuditLog } from '../models/index.js';
import { requirePerm } from '../middleware/permissions.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler, dayRange, escapeRegex, pageResult, paging } from '../utils/helpers.js';
import { branchFilter } from '../utils/scope.js';

const router = Router();
router.get('/', requirePerm('audit:read'), validate({ query: z.object({ entity: z.string().max(40).optional(), action: z.string().max(40).optional(), search: z.string().max(100).optional(), from: z.string().optional(), to: z.string().optional() }).passthrough() }), asyncHandler(async (req, res) => {
  const q = req.valid.query;
  const f = { ...branchFilter(req) };
  if (q.entity) f.entity = q.entity;
  if (q.action) f.action = q.action;
  const r = dayRange(q.from, q.to); if (r) f.createdAt = r;
  if (q.search) { const rx = new RegExp(escapeRegex(q.search), 'i'); f.$or = [{ summary: rx }, { userName: rx }, { entityId: rx }]; }
  const p = paging(req.query, ['createdAt', 'action', 'entity', 'userName'], '-createdAt');
  const [items, total] = await Promise.all([AuditLog.find(f).sort(p.sort).skip(p.skip).limit(p.limit).populate('branchId', 'name code').lean(), AuditLog.countDocuments(f)]);
  res.json(pageResult(items.map((a) => ({ ...a, branch: a.branchId, branchId: a.branchId?._id })), total, p));
}));
export default router;

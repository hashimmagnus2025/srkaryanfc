import { Router } from 'express';
import { z } from 'zod';
import { Vendor, Expense, Inventory } from '../models/index.js';
import { requirePerm } from '../middleware/permissions.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler, escapeRegex, pageResult, paging, zId } from '../utils/helpers.js';
import { conflict } from '../utils/ApiError.js';
import { branchFilter, loadScoped, writeBranch } from '../utils/scope.js';
import { audit } from '../utils/audit.js';
import { emptyToUndef } from '../utils/schemas.js';

const router = Router();
const idParams = z.object({ id: zId });
const base = { name: z.string().trim().min(2).max(120), phone: z.string().trim().max(20), category: z.string().trim().max(60), address: z.string().trim().max(300), notes: z.string().trim().max(500), active: z.boolean() };
const createSchema = z.object({ ...base, phone: base.phone.default(''), category: base.category.default(''), address: base.address.default(''), notes: base.notes.default(''), active: base.active.default(true), branchId: emptyToUndef(zId.optional()) });
const updateSchema = z.object(base).partial().strict();

router.get('/', requirePerm('vendor:read'), validate({ query: z.object({ search: z.string().max(100).optional(), active: z.enum(['true', 'false']).optional() }).passthrough() }), asyncHandler(async (req, res) => {
  const q = req.valid.query;
  const f = { ...branchFilter(req) };
  if (q.active) f.active = q.active === 'true';
  if (q.search) { const r = new RegExp(escapeRegex(q.search), 'i'); f.$or = [{ name: r }, { category: r }, { phone: r }]; }
  const p = paging(req.query, ['name', 'category', 'createdAt'], 'name');
  const [items, total] = await Promise.all([Vendor.find(f).sort(p.sort).skip(p.skip).limit(p.limit).populate('branchId', 'name code').lean(), Vendor.countDocuments(f)]);
  const spend = await Expense.aggregate([{ $match: { vendorId: { $in: items.map((v) => v._id) } } }, { $group: { _id: '$vendorId', total: { $sum: '$totalAmount' }, count: { $sum: 1 } } }]);
  const sm = new Map(spend.map((s) => [String(s._id), s]));
  res.json(pageResult(items.map((v) => ({ ...v, branch: v.branchId, branchId: v.branchId?._id, totalSpend: sm.get(String(v._id))?.total || 0, expenseCount: sm.get(String(v._id))?.count || 0 })), total, p));
}));

router.post('/', requirePerm('vendor:write'), validate({ body: createSchema }), asyncHandler(async (req, res) => {
  const { branchId, ...data } = req.valid.body;
  const branch = await writeBranch(req, branchId);
  const v = await Vendor.create({ ...data, branchId: branch._id });
  await audit(req, { action: 'create', entity: 'Vendor', entityId: v._id, branchId: branch._id, summary: `Created vendor ${v.name}` });
  res.status(201).json(v);
}));

router.patch('/:id', requirePerm('vendor:write'), validate({ params: idParams, body: updateSchema }), asyncHandler(async (req, res) => {
  const v = await loadScoped(Vendor, req.valid.params.id, req, 'Vendor');
  const before = v.toObject();
  Object.assign(v, req.valid.body);
  await v.save();
  if (req.valid.body.name) await Expense.updateMany({ vendorId: v._id }, { vendorName: v.name });
  await audit(req, { action: 'update', entity: 'Vendor', entityId: v._id, branchId: v.branchId, summary: `Updated vendor ${v.name}`, before, after: v });
  res.json(v);
}));

router.delete('/:id', requirePerm('vendor:write'), validate({ params: idParams }), asyncHandler(async (req, res) => {
  const v = await loadScoped(Vendor, req.valid.params.id, req, 'Vendor');
  if ((await Expense.exists({ vendorId: v._id })) || (await Inventory.exists({ vendorId: v._id }))) throw conflict('Vendor is used by expenses or inventory. Deactivate it instead.');
  await v.deleteOne();
  await audit(req, { action: 'delete', entity: 'Vendor', entityId: v._id, branchId: v.branchId, summary: `Deleted vendor ${v.name}` });
  res.json({ message: 'Vendor deleted' });
}));

export default router;

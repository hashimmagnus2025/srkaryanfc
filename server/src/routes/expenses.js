import { Router } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';
import { Expense, Event, Vendor } from '../models/index.js';
import { EXPENSE_CATEGORIES, PAYMENT_METHODS } from '../models/constants.js';
import { requirePerm } from '../middleware/permissions.js';
import { validate } from '../middleware/validate.js';
import { uploadReceipt, PRIVATE_DIR, removeFile } from '../middleware/upload.js';
import { asyncHandler, dayRange, escapeRegex, oid, pageResult, paging, round2, zBoolStr, zId, zOptId } from '../utils/helpers.js';
import { badRequest, notFound } from '../utils/ApiError.js';
import { branchFilter, loadScoped, loadInBranch } from '../utils/scope.js';
import { audit } from '../utils/audit.js';
import { zOptDate } from '../utils/schemas.js';

const router = Router();
const idParams = z.object({ id: zId });
const num = (min) => z.coerce.number().finite().min(min).max(10_000_000);
const base = {
  title: z.string().trim().min(2).max(150), category: z.enum(EXPENSE_CATEGORIES), eventId: zId,
  quantity: num(0.01), unitPrice: num(0), vendorId: zOptId, vendorName: z.string().trim().max(120).default(''),
  paymentMethod: z.enum(PAYMENT_METHODS), expenseDate: zOptDate, notes: z.string().trim().max(1000).default(''),
};
const createSchema = z.object({ ...base, quantity: base.quantity.default(1), paymentMethod: base.paymentMethod.default('cash') });
const updateSchema = z.object({ ...base, removeReceipt: zBoolStr.optional() }).partial();

const receiptOf = (file) => file && { path: file.filename, originalName: file.originalname.slice(0, 150), mimeType: file.mimetype, size: file.size };
const dropFile = (file) => file && removeFile(PRIVATE_DIR, file.filename);
const toJson = (e) => { const o = e.toObject ? e.toObject() : e; if (o.receipt?.path) o.receipt = { originalName: o.receipt.originalName, mimeType: o.receipt.mimeType, size: o.receipt.size, hasFile: true }; else delete o.receipt; return o; };

async function applyVendor(data, branchId) {
  if (data.vendorId) { const v = await loadInBranch(Vendor, data.vendorId, branchId, 'Vendor'); data.vendorName = v.name; }
  else if (data.vendorId === undefined) delete data.vendorId;
}

router.get('/', requirePerm('expense:read'), validate({ query: z.object({
  search: z.string().max(100).optional(), category: z.enum(EXPENSE_CATEGORIES).optional(), eventId: zId.optional(), vendorId: zId.optional(), from: z.string().optional(), to: z.string().optional(),
}).passthrough() }), asyncHandler(async (req, res) => {
  const q = req.valid.query;
  const f = { ...branchFilter(req) };
  if (q.category) f.category = q.category;
  if (q.eventId) f.eventId = oid(q.eventId);
  if (q.vendorId) f.vendorId = oid(q.vendorId);
  const r = dayRange(q.from, q.to); if (r) f.expenseDate = r;
  if (q.search) { const rx = new RegExp(escapeRegex(q.search), 'i'); f.$or = [{ title: rx }, { vendorName: rx }, { notes: rx }]; }
  const p = paging(req.query, ['expenseDate', 'totalAmount', 'title', 'category', 'createdAt'], '-expenseDate');
  const [items, total, agg] = await Promise.all([
    Expense.find(f).sort(p.sort).skip(p.skip).limit(p.limit).populate('eventId', 'title').populate('branchId', 'name code').populate('addedBy', 'name'),
    Expense.countDocuments(f),
    Expense.aggregate([{ $match: f }, { $facet: {
      total: [{ $group: { _id: null, amount: { $sum: '$totalAmount' } } }],
      byCategory: [{ $group: { _id: '$category', amount: { $sum: '$totalAmount' } } }, { $sort: { amount: -1 } }],
      byBranch: [{ $group: { _id: '$branchId', amount: { $sum: '$totalAmount' } } }],
      byEvent: [{ $group: { _id: '$eventId', amount: { $sum: '$totalAmount' } } }],
    } }]),
  ]);
  const a = agg[0];
  res.json({ ...pageResult(items.map((e) => ({ ...toJson(e), event: e.eventId, branch: e.branchId, addedByName: e.addedBy?.name, eventId: e.eventId?._id, branchId: e.branchId?._id, addedBy: e.addedBy?._id })), total, p), totals: { amount: a.total[0]?.amount || 0, byCategory: a.byCategory.map((x) => ({ category: x._id, amount: x.amount })) } });
}));

router.post('/', requirePerm('expense:write'), uploadReceipt, validate({ body: createSchema }), asyncHandler(async (req, res) => {
  try {
    const d = req.valid.body;
    const ev = await loadScoped(Event, d.eventId, req, 'Event');
    await applyVendor(d, ev.branchId);
    const exp = await Expense.create({ ...d, expenseDate: d.expenseDate || new Date(), branchId: ev.branchId, totalAmount: round2(d.quantity * d.unitPrice), addedBy: req.user._id, receipt: receiptOf(req.file) });
    await audit(req, { action: 'create', entity: 'Expense', entityId: exp._id, branchId: ev.branchId, summary: `Added expense "${exp.title}" ₹${exp.totalAmount}`, after: exp });
    res.status(201).json(toJson(exp));
  } catch (e) { dropFile(req.file); throw e; }
}));

router.patch('/:id', requirePerm('expense:write'), uploadReceipt, validate({ params: idParams, body: updateSchema }), asyncHandler(async (req, res) => {
  try {
    const exp = await loadScoped(Expense, req.valid.params.id, req, 'Expense');
    const before = exp.toObject();
    const { removeReceipt, eventId, ...d } = req.valid.body;
    if (eventId && String(eventId) !== String(exp.eventId)) { const ev = await loadScoped(Event, eventId, req, 'Event'); if (String(ev.branchId) !== String(exp.branchId)) throw badRequest('Event is in another branch'); exp.eventId = ev._id; }
    if ('vendorId' in req.body) {
      if (d.vendorId) { const v = await loadInBranch(Vendor, d.vendorId, exp.branchId, 'Vendor'); exp.vendorId = v._id; d.vendorName = v.name; } else exp.vendorId = null;
      delete d.vendorId;
    }
    Object.assign(exp, d);
    exp.totalAmount = round2(exp.quantity * exp.unitPrice);
    const oldFile = exp.receipt?.path;
    if (req.file) exp.receipt = receiptOf(req.file);
    else if (removeReceipt) exp.receipt = undefined;
    await exp.save();
    if (oldFile && (req.file || removeReceipt)) removeFile(PRIVATE_DIR, oldFile);
    await audit(req, { action: 'update', entity: 'Expense', entityId: exp._id, branchId: exp.branchId, summary: `Updated expense "${exp.title}"`, before: { ...before, receipt: undefined }, after: { ...exp.toObject(), receipt: undefined } });
    res.json(toJson(exp));
  } catch (e) { dropFile(req.file); throw e; }
}));

router.get('/:id/receipt', requirePerm('expense:read'), validate({ params: idParams }), asyncHandler(async (req, res) => {
  const exp = await loadScoped(Expense, req.valid.params.id, req, 'Expense');
  if (!exp.receipt?.path) throw notFound('No receipt uploaded');
  const file = path.join(PRIVATE_DIR, path.basename(exp.receipt.path));
  if (!fs.existsSync(file)) throw notFound('Receipt file is missing');
  res.setHeader('Content-Type', exp.receipt.mimeType);
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(exp.receipt.originalName || 'receipt')}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=300');
  fs.createReadStream(file).pipe(res);
}));

router.delete('/:id', requirePerm('expense:write'), validate({ params: idParams }), asyncHandler(async (req, res) => {
  const exp = await loadScoped(Expense, req.valid.params.id, req, 'Expense');
  await exp.deleteOne();
  removeFile(PRIVATE_DIR, exp.receipt?.path);
  await audit(req, { action: 'delete', entity: 'Expense', entityId: exp._id, branchId: exp.branchId, summary: `Deleted expense "${exp.title}" ₹${exp.totalAmount}`, before: { ...exp.toObject(), receipt: undefined } });
  res.json({ message: 'Expense deleted' });
}));

export default router;

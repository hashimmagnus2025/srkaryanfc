import { Router } from 'express';
import { z } from 'zod';
import { Member, Booking } from '../models/index.js';
import { requirePerm } from '../middleware/permissions.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler, escapeRegex, pageResult, paging, zId } from '../utils/helpers.js';
import { conflict } from '../utils/ApiError.js';
import { branchFilter, loadScoped, writeBranch } from '../utils/scope.js';
import { audit } from '../utils/audit.js';
import { emptyToUndef, zMobile, zOptMobile } from '../utils/schemas.js';

const router = Router();
const idParams = z.object({ id: zId });
const createSchema = z.object({ fullName: z.string().trim().min(2).max(100), mobile: zMobile, whatsapp: zOptMobile, notes: z.string().trim().max(1000).default(''), branchId: emptyToUndef(zId.optional()) });
const updateSchema = z.object({ fullName: z.string().trim().min(2).max(100).optional(), whatsapp: z.union([zMobile, z.literal('')]).optional(), notes: z.string().trim().max(1000).optional() }).strict();

router.get('/', requirePerm('member:read'), validate({ query: z.object({ search: z.string().max(100).optional() }).passthrough() }), asyncHandler(async (req, res) => {
  const filter = { ...branchFilter(req) };
  if (req.valid.query.search) { const r = new RegExp(escapeRegex(req.valid.query.search), 'i'); filter.$or = [{ fullName: r }, { mobile: r }, { whatsapp: r }]; }
  const p = paging(req.query, ['fullName', 'mobile', 'createdAt'], '-createdAt');
  const [items, total] = await Promise.all([Member.find(filter).sort(p.sort).skip(p.skip).limit(p.limit).populate('branchId', 'name code').lean(), Member.countDocuments(filter)]);
  const stats = await Booking.aggregate([
    { $match: { memberId: { $in: items.map((m) => m._id) }, status: { $ne: 'cancelled' } } },
    { $group: { _id: '$memberId', bookings: { $sum: 1 }, spent: { $sum: { $subtract: ['$paidTotal', '$refundedTotal'] } } } },
  ]);
  const sm = new Map(stats.map((s) => [String(s._id), s]));
  res.json(pageResult(items.map((m) => ({ ...m, branch: m.branchId, branchId: m.branchId?._id, bookings: sm.get(String(m._id))?.bookings || 0, totalPaid: sm.get(String(m._id))?.spent || 0 })), total, p));
}));

router.get('/:id', requirePerm('member:read'), validate({ params: idParams }), asyncHandler(async (req, res) => {
  const m = await loadScoped(Member, req.valid.params.id, req, 'Member');
  const bookings = await Booking.find({ memberId: m._id }).sort({ createdAt: -1 }).populate('eventId', 'title date');
  res.json({ ...m.toObject(), bookings });
}));

router.post('/', requirePerm('member:write'), validate({ body: createSchema }), asyncHandler(async (req, res) => {
  const { branchId, ...data } = req.valid.body;
  const branch = await writeBranch(req, branchId);
  if (await Member.exists({ branchId: branch._id, mobile: data.mobile })) throw conflict('A member with this mobile number already exists');
  const m = await Member.create({ ...data, whatsapp: data.whatsapp || '', branchId: branch._id });
  await audit(req, { action: 'create', entity: 'Member', entityId: m._id, branchId: branch._id, summary: `Created member ${m.fullName}` });
  res.status(201).json(m);
}));

router.patch('/:id', requirePerm('member:write'), validate({ params: idParams, body: updateSchema }), asyncHandler(async (req, res) => {
  const m = await loadScoped(Member, req.valid.params.id, req, 'Member');
  const before = m.toObject();
  Object.assign(m, req.valid.body);
  await m.save();
  const snap = {};
  if (req.valid.body.fullName) snap.fullName = m.fullName;
  if (req.valid.body.whatsapp !== undefined) snap.whatsapp = m.whatsapp;
  if (Object.keys(snap).length) await Booking.updateMany({ memberId: m._id }, snap);
  await audit(req, { action: 'update', entity: 'Member', entityId: m._id, branchId: m.branchId, summary: `Updated member ${m.fullName}`, before, after: m });
  res.json(m);
}));

router.delete('/:id', requirePerm('member:write'), validate({ params: idParams }), asyncHandler(async (req, res) => {
  const m = await loadScoped(Member, req.valid.params.id, req, 'Member');
  if (await Booking.exists({ memberId: m._id })) throw conflict('This member has bookings and cannot be deleted');
  await m.deleteOne();
  await audit(req, { action: 'delete', entity: 'Member', entityId: m._id, branchId: m.branchId, summary: `Deleted member ${m.fullName}` });
  res.json({ message: 'Member deleted' });
}));

export default router;

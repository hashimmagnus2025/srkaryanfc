import { Router } from 'express';
import { z } from 'zod';
import { Package, Event, Booking } from '../models/index.js';
import { ITEM_TYPES } from '../models/constants.js';
import { requirePerm } from '../middleware/permissions.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler, oid, zId, zMoney } from '../utils/helpers.js';
import { conflict } from '../utils/ApiError.js';
import { branchFilter, loadScoped } from '../utils/scope.js';
import { audit } from '../utils/audit.js';

const router = Router();
const idParams = z.object({ id: zId });
const inclusion = z.object({ label: z.string().trim().min(1).max(100), itemType: z.preprocess((v) => (v === '' ? null : v), z.enum(ITEM_TYPES).nullable().optional()).default(null) });
const base = {
  name: z.string().trim().min(2).max(100), price: zMoney, description: z.string().trim().max(500).default(''),
  inclusions: z.array(inclusion).max(20), active: z.boolean(), sortOrder: z.coerce.number().int().min(0).max(1000),
};
const createSchema = z.object({ eventId: zId, ...base, inclusions: base.inclusions.default([]), active: base.active.default(true), sortOrder: base.sortOrder.default(0) });
const updateSchema = z.object(base).partial().strict();

router.get('/', requirePerm('package:read'), validate({ query: z.object({ eventId: zId.optional(), active: z.enum(['true', 'false']).optional() }).passthrough() }), asyncHandler(async (req, res) => {
  const q = req.valid.query;
  const filter = { ...branchFilter(req) };
  if (q.eventId) filter.eventId = oid(q.eventId);
  if (q.active) filter.active = q.active === 'true';
  const items = await Package.find(filter).sort({ sortOrder: 1, price: -1 }).populate('eventId', 'title').lean();
  const counts = await Booking.aggregate([{ $match: { ...filter, status: { $ne: 'cancelled' } } }, { $group: { _id: '$packageId', n: { $sum: 1 } } }]);
  const cm = new Map(counts.map((c) => [String(c._id), c.n]));
  res.json({ items: items.map((p) => ({ ...p, event: p.eventId, eventId: p.eventId?._id, bookings: cm.get(String(p._id)) || 0 })) });
}));

router.post('/', requirePerm('package:write'), validate({ body: createSchema }), asyncHandler(async (req, res) => {
  const { eventId, ...data } = req.valid.body;
  const ev = await loadScoped(Event, eventId, req, 'Event');
  const pkg = await Package.create({ ...data, eventId: ev._id, branchId: ev.branchId });
  await audit(req, { action: 'create', entity: 'Package', entityId: pkg._id, branchId: ev.branchId, summary: `Created package ${pkg.name} (₹${pkg.price})`, after: pkg });
  res.status(201).json(pkg);
}));

router.patch('/:id', requirePerm('package:write'), validate({ params: idParams, body: updateSchema }), asyncHandler(async (req, res) => {
  const pkg = await loadScoped(Package, req.valid.params.id, req, 'Package');
  const before = pkg.toObject();
  Object.assign(pkg, req.valid.body);
  await pkg.save(); // pre-save recomputes hasTshirt; existing bookings keep their price snapshot
  await audit(req, { action: 'update', entity: 'Package', entityId: pkg._id, branchId: pkg.branchId, summary: `Updated package ${pkg.name}`, before, after: pkg });
  res.json(pkg);
}));

router.delete('/:id', requirePerm('package:write'), validate({ params: idParams }), asyncHandler(async (req, res) => {
  const pkg = await loadScoped(Package, req.valid.params.id, req, 'Package');
  if (await Booking.exists({ packageId: pkg._id })) throw conflict('This package has bookings. Deactivate it instead.');
  await pkg.deleteOne();
  await audit(req, { action: 'delete', entity: 'Package', entityId: pkg._id, branchId: pkg.branchId, summary: `Deleted package ${pkg.name}` });
  res.json({ message: 'Package deleted' });
}));

export default router;

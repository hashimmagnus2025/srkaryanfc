import { Router } from 'express';
import { z } from 'zod';
import { Inventory, InventoryTransaction, Event, Vendor, Booking } from '../models/index.js';
import { ITEM_TYPES, TSHIRT_SIZES } from '../models/constants.js';
import { requirePerm } from '../middleware/permissions.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler, escapeRegex, oid, pageResult, paging, zId, zOptId } from '../utils/helpers.js';
import { badRequest, conflict } from '../utils/ApiError.js';
import { branchFilter, loadScoped, loadInBranch } from '../utils/scope.js';
import { audit } from '../utils/audit.js';
import { distribute, entitlements, revertDistribution } from '../services/inventoryService.js';

const router = Router();
const idParams = z.object({ id: zId });
const qty = z.coerce.number().int().min(0).max(1_000_000);
const size = z.preprocess((v) => (v === null ? '' : v), z.union([z.enum(TSHIRT_SIZES), z.literal('')]));

const createSchema = z.object({
  eventId: zId, itemType: z.enum(ITEM_TYPES), name: z.string().trim().min(2).max(100), size: size.default(''),
  vendorId: zOptId, unitCost: z.coerce.number().min(0).max(1_000_000).default(0), ordered: qty.default(0), received: qty.default(0), notes: z.string().trim().max(500).default(''),
}).superRefine((d, ctx) => {
  if (d.itemType === 'tshirt' && !d.size) ctx.addIssue({ code: 'custom', path: ['size'], message: 'T-shirt size is required' });
  if (d.itemType !== 'tshirt' && d.size) ctx.addIssue({ code: 'custom', path: ['size'], message: 'Size applies to T-shirts only' });
  if (d.received > d.ordered) ctx.addIssue({ code: 'custom', path: ['received'], message: 'Received cannot exceed ordered' });
});
const updateSchema = z.object({ name: z.string().trim().min(2).max(100), vendorId: z.union([zId, z.literal(''), z.null()]), unitCost: z.coerce.number().min(0).max(1_000_000), notes: z.string().trim().max(500) }).partial().strict();
const stockSchema = z.object({ action: z.enum(['order', 'receive', 'adjust_ordered', 'adjust_received']), quantity: z.coerce.number().int().min(-1_000_000).max(1_000_000).refine((n) => n !== 0, 'Quantity cannot be zero'), note: z.string().trim().max(300).default('') });

router.get('/', requirePerm('inventory:read'), validate({ query: z.object({ eventId: zId.optional(), itemType: z.enum(ITEM_TYPES).optional(), search: z.string().max(100).optional() }).passthrough() }), asyncHandler(async (req, res) => {
  const q = req.valid.query;
  const f = { ...branchFilter(req) };
  if (q.eventId) f.eventId = oid(q.eventId);
  if (q.itemType) f.itemType = q.itemType;
  if (q.search) f.name = new RegExp(escapeRegex(q.search), 'i');
  const p = paging({ ...req.query, limit: req.query.limit || 100 }, ['name', 'itemType', 'createdAt', 'size'], 'itemType');
  const [items, total] = await Promise.all([Inventory.find(f).sort({ itemType: 1, name: 1, size: 1 }).skip(p.skip).limit(p.limit).populate('eventId', 'title').populate('vendorId', 'name'), Inventory.countDocuments(f)]);
  res.json(pageResult(items.map((i) => ({ ...i.toJSON(), event: i.eventId, vendor: i.vendorId, eventId: i.eventId?._id, vendorId: i.vendorId?._id })), total, p));
}));

router.get('/tshirt-demand', requirePerm('inventory:read'), validate({ query: z.object({ eventId: zId }).passthrough() }), asyncHandler(async (req, res) => {
  const ev = await loadScoped(Event, req.valid.query.eventId, req, 'Event');
  const [booked, stock] = await Promise.all([
    Booking.aggregate([{ $match: { eventId: ev._id, status: { $ne: 'cancelled' }, tshirtSize: { $ne: '' } } }, { $group: { _id: '$tshirtSize', n: { $sum: 1 }, confirmed: { $sum: { $cond: [{ $eq: ['$status', 'confirmed'] }, 1, 0] } } } }]),
    Inventory.find({ eventId: ev._id, itemType: 'tshirt' }),
  ]);
  res.json({ items: TSHIRT_SIZES.map((s) => { const b = booked.find((x) => x._id === s); const inv = stock.filter((x) => x.size === s); return { size: s, booked: b?.n || 0, confirmed: b?.confirmed || 0, ordered: inv.reduce((a, x) => a + x.ordered, 0), received: inv.reduce((a, x) => a + x.received, 0), distributed: inv.reduce((a, x) => a + x.distributed, 0) }; }) });
}));

router.post('/', requirePerm('inventory:write'), validate({ body: createSchema }), asyncHandler(async (req, res) => {
  const d = req.valid.body;
  const ev = await loadScoped(Event, d.eventId, req, 'Event');
  if (d.vendorId) await loadInBranch(Vendor, d.vendorId, ev.branchId, 'Vendor');
  const inv = await Inventory.create({ ...d, branchId: ev.branchId, vendorId: d.vendorId || null });
  if (d.ordered) await InventoryTransaction.create({ branchId: ev.branchId, eventId: ev._id, inventoryId: inv._id, type: 'order', quantity: d.ordered, performedBy: req.user._id, note: 'Initial order' });
  if (d.received) await InventoryTransaction.create({ branchId: ev.branchId, eventId: ev._id, inventoryId: inv._id, type: 'receive', quantity: d.received, performedBy: req.user._id, note: 'Initial stock' });
  await audit(req, { action: 'create', entity: 'Inventory', entityId: inv._id, branchId: ev.branchId, summary: `Added inventory ${inv.name}${inv.size ? ' ' + inv.size : ''} (ordered ${inv.ordered})`, after: inv });
  res.status(201).json(inv);
}));

// Create one row per T-shirt size in a single step
router.post('/tshirt-set', requirePerm('inventory:write'), validate({ body: z.object({
  eventId: zId, name: z.string().trim().min(2).max(100).default('T-shirt'), vendorId: zOptId, unitCost: z.coerce.number().min(0).default(0),
  ordered: z.object(Object.fromEntries(TSHIRT_SIZES.map((s) => [s, qty.default(0)]))),
}) }), asyncHandler(async (req, res) => {
  const d = req.valid.body;
  const ev = await loadScoped(Event, d.eventId, req, 'Event');
  if (d.vendorId) await loadInBranch(Vendor, d.vendorId, ev.branchId, 'Vendor');
  const created = [];
  for (const s of TSHIRT_SIZES) {
    if (await Inventory.exists({ eventId: ev._id, itemType: 'tshirt', name: d.name, size: s })) continue;
    const inv = await Inventory.create({ branchId: ev.branchId, eventId: ev._id, itemType: 'tshirt', name: d.name, size: s, vendorId: d.vendorId || null, unitCost: d.unitCost, ordered: d.ordered[s] });
    if (inv.ordered) await InventoryTransaction.create({ branchId: ev.branchId, eventId: ev._id, inventoryId: inv._id, type: 'order', quantity: inv.ordered, performedBy: req.user._id, note: 'Initial order' });
    created.push(inv);
  }
  await audit(req, { action: 'create', entity: 'Inventory', entityId: ev._id, branchId: ev.branchId, summary: `Created T-shirt size set "${d.name}" (${created.length} sizes)` });
  res.status(201).json({ items: created });
}));

router.patch('/:id', requirePerm('inventory:write'), validate({ params: idParams, body: updateSchema }), asyncHandler(async (req, res) => {
  const inv = await loadScoped(Inventory, req.valid.params.id, req, 'Inventory item');
  const before = inv.toObject();
  const { vendorId, ...d } = req.valid.body;
  if (vendorId !== undefined) { if (vendorId) await loadInBranch(Vendor, vendorId, inv.branchId, 'Vendor'); inv.vendorId = vendorId || null; }
  Object.assign(inv, d);
  await inv.save();
  await audit(req, { action: 'update', entity: 'Inventory', entityId: inv._id, branchId: inv.branchId, summary: `Updated inventory ${inv.name}`, before, after: inv });
  res.json(inv);
}));

router.post('/:id/stock', requirePerm('inventory:write'), validate({ params: idParams, body: stockSchema }), asyncHandler(async (req, res) => {
  const inv = await loadScoped(Inventory, req.valid.params.id, req, 'Inventory item');
  const { action, quantity, note } = req.valid.body;
  if ((action === 'order' || action === 'receive') && quantity < 0) throw badRequest('Use an adjustment for negative quantities');
  const field = action.endsWith('ordered') || action === 'order' ? 'ordered' : 'received';
  const ordered = field === 'ordered' ? { $add: ['$ordered', quantity] } : '$ordered';
  const received = field === 'received' ? { $add: ['$received', quantity] } : '$received';
  const updated = await Inventory.findOneAndUpdate(
    { _id: inv._id, $expr: { $and: [{ $gte: [ordered, received] }, { $gte: [received, '$distributed'] }, { $gte: [ordered, 0] }] } },
    { $inc: { [field]: quantity } }, { new: true });
  if (!updated) throw conflict(field === 'received' ? 'Received stock cannot exceed ordered, or go below the quantity already distributed' : 'Ordered quantity cannot be lower than received');
  await InventoryTransaction.create({ branchId: inv.branchId, eventId: inv.eventId, inventoryId: inv._id, type: action === 'order' ? 'order' : action === 'receive' ? 'receive' : 'adjust', quantity, note: note || (action.startsWith('adjust') ? `Adjusted ${field}` : ''), performedBy: req.user._id });
  await audit(req, { action: 'stock', entity: 'Inventory', entityId: inv._id, branchId: inv.branchId, summary: `${action} ${quantity} × ${inv.name}${inv.size ? ' ' + inv.size : ''}` });
  res.json(updated);
}));

router.get('/:id/transactions', requirePerm('inventory:read'), validate({ params: idParams }), asyncHandler(async (req, res) => {
  const inv = await loadScoped(Inventory, req.valid.params.id, req, 'Inventory item');
  const items = await InventoryTransaction.find({ inventoryId: inv._id }).sort({ createdAt: -1 }).limit(100).populate('performedBy', 'name').populate('bookingId', 'bookingCode fullName');
  res.json({ items });
}));

router.delete('/:id', requirePerm('inventory:write'), validate({ params: idParams }), asyncHandler(async (req, res) => {
  const inv = await loadScoped(Inventory, req.valid.params.id, req, 'Inventory item');
  if (inv.distributed > 0) throw conflict('Items from this stock were distributed. It cannot be deleted.');
  await InventoryTransaction.deleteMany({ inventoryId: inv._id });
  await inv.deleteOne();
  await audit(req, { action: 'delete', entity: 'Inventory', entityId: inv._id, branchId: inv.branchId, summary: `Deleted inventory ${inv.name}` });
  res.json({ message: 'Inventory item deleted' });
}));

// ---- Distribution to members ----
router.get('/distribution/list', requirePerm('inventory:read'), validate({ query: z.object({ eventId: zId, search: z.string().max(100).optional() }).passthrough() }), asyncHandler(async (req, res) => {
  const q = req.valid.query;
  const ev = await loadScoped(Event, q.eventId, req, 'Event');
  const f = { eventId: ev._id, status: 'confirmed' };
  if (q.search) { const r = new RegExp(escapeRegex(q.search), 'i'); f.$or = [{ fullName: r }, { mobile: r }, { bookingCode: r }]; }
  const p = paging(req.query, ['fullName', 'bookingCode', 'createdAt'], 'bookingCode');
  const [items, total] = await Promise.all([Booking.find(f).sort(p.sort).skip(p.skip).limit(p.limit), Booking.countDocuments(f)]);
  const cache = new Map();
  const rows = [];
  for (const b of items) {
    const ent = await entitlements(b, cache);
    const done = new Map(b.distributions.map((d) => [d.itemType, d]));
    const list = ent.map((e) => ({ ...e, distributed: done.has(e.itemType), at: done.get(e.itemType)?.at }));
    rows.push({ _id: b._id, bookingCode: b.bookingCode, fullName: b.fullName, mobile: b.mobile, packageName: b.packageName, tshirtSize: b.tshirtSize, paymentStatus: b.paymentStatus, items: list, complete: list.length > 0 && list.every((i) => i.distributed) });
  }
  res.json(pageResult(rows, total, p));
}));

const distSchema = z.object({ bookingId: zId, itemType: z.enum(ITEM_TYPES), inventoryId: zOptId, note: z.string().trim().max(300).default('') });
router.post('/distribute', requirePerm('inventory:write'), validate({ body: distSchema }), asyncHandler(async (req, res) => {
  const d = req.valid.body;
  const booking = await loadScoped(Booking, d.bookingId, req, 'Booking');
  const r = await distribute({ booking, itemType: d.itemType, inventoryId: d.inventoryId, actor: req.user, note: d.note });
  await audit(req, { action: 'distribute', entity: 'Booking', entityId: booking._id, branchId: booking.branchId, summary: `Distributed ${d.itemType} to ${booking.fullName} (${booking.bookingCode})` });
  res.status(201).json({ inventory: r.inventory });
}));
router.post('/distribute/revert', requirePerm('inventory:write'), validate({ body: distSchema.omit({ inventoryId: true }) }), asyncHandler(async (req, res) => {
  const d = req.valid.body;
  const booking = await loadScoped(Booking, d.bookingId, req, 'Booking');
  await revertDistribution({ booking, itemType: d.itemType, actor: req.user, note: d.note });
  await audit(req, { action: 'distribute_revert', entity: 'Booking', entityId: booking._id, branchId: booking.branchId, summary: `Reverted ${d.itemType} distribution for ${booking.bookingCode}` });
  res.json({ message: 'Distribution reverted' });
}));

export default router;

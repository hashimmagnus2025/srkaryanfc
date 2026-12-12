import { Router } from 'express';
import { z } from 'zod';
import { Event, Package, Booking, Expense, Inventory } from '../models/index.js';
import { EVENT_STATUS, EVENT_TYPES } from '../models/constants.js';
import { requirePerm } from '../middleware/permissions.js';
import { validate } from '../middleware/validate.js';
import { uploadPublicImage, PUBLIC_DIR, removeFile } from '../middleware/upload.js';
import { asyncHandler, escapeRegex, pageResult, paging, slugify, zId } from '../utils/helpers.js';
import { badRequest, conflict, notFound } from '../utils/ApiError.js';
import { branchFilter, loadScoped, writeBranch, loadInBranch, docScope } from '../utils/scope.js';
import { audit } from '../utils/audit.js';
import { emptyToUndef, zOptDate } from '../utils/schemas.js';

const router = Router();
const idParams = z.object({ id: zId });

const fields = {
  title: z.string().trim().min(3).max(150),
  eventType: z.enum(EVENT_TYPES),
  date: z.coerce.date(),
  venue: z.string().trim().min(2).max(200),
  description: z.string().trim().max(4000),
  bookingStart: zOptDate, bookingEnd: zOptDate,
  totalSlots: z.coerce.number().int().min(0).max(100000),
  status: z.enum(EVENT_STATUS),
};
const createSchema = z.object({
  ...fields,
  eventType: fields.eventType.default('fdfs'), description: fields.description.default(''), totalSlots: fields.totalSlots.default(0), status: fields.status.default('draft'),
  branchId: emptyToUndef(zId.optional()), slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,60}$/).optional(),
  clonePackagesFrom: emptyToUndef(zId.optional()),
}).refine((d) => !d.bookingStart || !d.bookingEnd || d.bookingEnd >= d.bookingStart, { message: 'Booking end must be after booking start', path: ['bookingEnd'] });
const updateSchema = z.object({ ...fields, slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,60}$/) }).partial().strict();

const withSlots = (e) => ({ ...e.toObject(), slotsLeft: e.totalSlots > 0 ? Math.max(0, e.totalSlots - e.bookedCount) : null });

async function uniqueSlug(branchId, base, excludeId) {
  let slug = slugify(base), n = 1;
  while (await Event.exists({ branchId, slug, ...(excludeId ? { _id: { $ne: excludeId } } : {}) })) slug = `${slugify(base)}-${++n}`;
  return slug;
}

router.get('/', requirePerm('event:read'), validate({ query: z.object({ status: z.enum(EVENT_STATUS).optional(), search: z.string().max(100).optional() }).passthrough() }), asyncHandler(async (req, res) => {
  const q = req.valid.query;
  const filter = { ...branchFilter(req) };
  if (q.status) filter.status = q.status;
  if (q.search) filter.title = new RegExp(escapeRegex(q.search), 'i');
  const p = paging(req.query, ['date', 'title', 'createdAt', 'status'], '-date');
  const [items, total] = await Promise.all([Event.find(filter).sort(p.sort).skip(p.skip).limit(p.limit).populate('branchId', 'name code slug'), Event.countDocuments(filter)]);
  res.json(pageResult(items.map((e) => ({ ...withSlots(e), branch: e.branchId, branchId: e.branchId?._id })), total, p));
}));

router.get('/:id', requirePerm('event:read'), validate({ params: idParams }), asyncHandler(async (req, res) => {
  const e = await loadScoped(Event, req.valid.params.id, req, 'Event');
  await e.populate('branchId', 'name code slug');
  res.json({ ...withSlots(e), branch: e.branchId, branchId: e.branchId._id });
}));

router.post('/', requirePerm('event:write'), validate({ body: createSchema }), asyncHandler(async (req, res) => {
  const { branchId, clonePackagesFrom, slug, ...data } = req.valid.body;
  const branch = await writeBranch(req, branchId);
  const ev = await Event.create({ ...data, branchId: branch._id, slug: slug ? slug : await uniqueSlug(branch._id, data.title) });
  if (clonePackagesFrom) {
    const src = await loadInBranch(Event, clonePackagesFrom, branch._id, 'Source event');
    const pkgs = await Package.find({ eventId: src._id });
    for (const p of pkgs) await Package.create({ branchId: branch._id, eventId: ev._id, name: p.name, price: p.price, description: p.description, inclusions: p.inclusions, active: p.active, sortOrder: p.sortOrder });
  }
  await audit(req, { action: 'create', entity: 'Event', entityId: ev._id, branchId: branch._id, summary: `Created event ${ev.title}`, after: ev });
  res.status(201).json(withSlots(ev));
}));

router.patch('/:id', requirePerm('event:write'), validate({ params: idParams, body: updateSchema }), asyncHandler(async (req, res) => {
  const ev = await loadScoped(Event, req.valid.params.id, req, 'Event');
  const before = ev.toObject();
  const d = req.valid.body;
  if (d.totalSlots > 0 && d.totalSlots < ev.bookedCount) throw badRequest(`Slots cannot be lower than the ${ev.bookedCount} bookings already made`);
  if (d.slug && d.slug !== ev.slug && (await Event.exists({ branchId: ev.branchId, slug: d.slug, _id: { $ne: ev._id } }))) throw conflict('Another event in this branch already uses this link name');
  Object.assign(ev, d);
  if (ev.bookingStart && ev.bookingEnd && ev.bookingEnd < ev.bookingStart) throw badRequest('Booking end must be after booking start');
  await ev.save();
  await audit(req, { action: 'update', entity: 'Event', entityId: ev._id, branchId: ev.branchId, summary: `Updated event ${ev.title}`, before, after: ev });
  res.json(withSlots(ev));
}));

router.post('/:id/poster', requirePerm('event:write'), (req, res, next) => uploadPublicImage(req, res, next), validate({ params: idParams }), asyncHandler(async (req, res) => {
  if (!req.file) throw badRequest('Choose an image file');
  const ev = await Event.findOne({ _id: req.valid.params.id, ...docScope(req) });
  if (!ev) { removeFile(PUBLIC_DIR, req.file.filename); throw notFound('Event not found'); }
  const old = ev.poster;
  ev.poster = `/media/${req.file.filename}`;
  await ev.save();
  if (old) removeFile(PUBLIC_DIR, old);
  await audit(req, { action: 'update', entity: 'Event', entityId: ev._id, branchId: ev.branchId, summary: 'Updated event poster' });
  res.json(withSlots(ev));
}));

router.delete('/:id', requirePerm('event:write'), validate({ params: idParams }), asyncHandler(async (req, res) => {
  const ev = await loadScoped(Event, req.valid.params.id, req, 'Event');
  const [b, x, i] = await Promise.all([Booking.countDocuments({ eventId: ev._id }), Expense.countDocuments({ eventId: ev._id }), Inventory.countDocuments({ eventId: ev._id })]);
  if (b || x || i) throw conflict('This event has bookings, expenses or inventory. Mark it as cancelled/completed instead.');
  await Package.deleteMany({ eventId: ev._id });
  await ev.deleteOne();
  removeFile(PUBLIC_DIR, ev.poster);
  await audit(req, { action: 'delete', entity: 'Event', entityId: ev._id, branchId: ev.branchId, summary: `Deleted event ${ev.title}` });
  res.json({ message: 'Event deleted' });
}));

export default router;

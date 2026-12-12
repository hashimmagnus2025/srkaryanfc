import { Router } from 'express';
import { z } from 'zod';
import { Booking, Branch, Event, Member, Package, Payment, User } from '../models/index.js';
import { PAYMENT_METHODS, TSHIRT_SIZES, BOOKING_STATUS } from '../models/constants.js';
import { can, requirePerm } from '../middleware/permissions.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler, pageResult, paging, zId, zMoney, zOptStr } from '../utils/helpers.js';
import { badRequest, conflict, forbidden } from '../utils/ApiError.js';
import { loadScoped, loadInBranch } from '../utils/scope.js';
import { audit } from '../utils/audit.js';
import { emptyToUndef, zMobile, zOptDate, zOptMobile } from '../utils/schemas.js';
import { assertNotDuplicate, createBooking, setBookingStatus } from '../services/bookingService.js';
import { buildBookingFilter, bookingQuerySchema } from '../services/bookingQuery.js';
import { entitlements } from '../services/inventoryService.js';
import { notify } from '../services/notificationService.js';

const router = Router();
const idParams = z.object({ id: zId });

const paymentInput = z.object({ amount: zMoney.refine((v) => v > 0, 'Amount must be greater than zero'), method: z.enum(PAYMENT_METHODS), transactionRef: z.string().trim().max(100).default(''), paymentDate: zOptDate, notes: z.string().trim().max(500).default('') });
const createSchema = z.object({
  eventId: zId, packageId: zId,
  fullName: z.string().trim().min(2).max(100), mobile: zMobile, whatsapp: zOptMobile,
  tshirtSize: emptyToUndef(z.enum(TSHIRT_SIZES).optional()),
  bookingDate: zOptDate, paymentReference: z.string().trim().max(100).default(''), adminNotes: z.string().trim().max(1000).default(''),
  allowDuplicate: z.boolean().default(false),
  initialPayment: paymentInput.optional(),
});
const updateSchema = z.object({
  fullName: z.string().trim().min(2).max(100), mobile: zMobile, whatsapp: z.union([zMobile, z.literal('')]),
  tshirtSize: z.union([z.enum(TSHIRT_SIZES), z.literal('')]), packageId: zId, bookingDate: z.coerce.date(),
  paymentReference: z.string().trim().max(100), adminNotes: z.string().trim().max(1000),
}).partial().strict();

router.get('/', requirePerm('booking:read'), validate({ query: bookingQuerySchema }), asyncHandler(async (req, res) => {
  const filter = buildBookingFilter(req, req.valid.query);
  const p = paging(req.query, ['bookingDate', 'createdAt', 'fullName', 'totalAmount', 'status', 'paymentStatus', 'bookingCode'], '-createdAt');
  const [items, total] = await Promise.all([
    Booking.find(filter).sort(p.sort).skip(p.skip).limit(p.limit).populate('eventId', 'title').populate('branchId', 'name code'),
    Booking.countDocuments(filter),
  ]);
  res.json(pageResult(items.map((b) => ({ ...b.toJSON(), event: b.eventId, branch: b.branchId, eventId: b.eventId?._id, branchId: b.branchId?._id })), total, p));
}));

router.get('/:id', requirePerm('booking:read'), validate({ params: idParams }), asyncHandler(async (req, res) => {
  const b = await loadScoped(Booking, req.valid.params.id, req, 'Booking');
  const [event, branch, pkg, member, ent] = await Promise.all([Event.findById(b.eventId), Branch.findById(b.branchId).select('name city code contactNumber settings'), Package.findById(b.packageId), Member.findById(b.memberId), entitlements(b)]);
  let payments = null;
  if (can(req.user.role, 'payment:read')) {
    const list = await Payment.find({ bookingId: b._id }).sort({ paymentDate: -1, _id: -1 }).lean();
    const users = await User.find({ _id: { $in: list.map((p) => p.receivedBy) } }).select('name');
    const um = new Map(users.map((u) => [String(u._id), u.name]));
    payments = list.map((p) => ({ ...p, receivedByName: um.get(String(p.receivedBy)) }));
  }
  res.json({ booking: b, event, branch, package: pkg, member, payments, entitlements: ent });
}));

router.post('/', requirePerm('booking:write'), validate({ body: createSchema }), asyncHandler(async (req, res) => {
  const d = req.valid.body;
  if (d.initialPayment && !can(req.user.role, 'payment:write')) throw forbidden('You are not allowed to record payments');
  const event = await loadScoped(Event, d.eventId, req, 'Event');
  const branch = await Branch.findById(event.branchId);
  const booking = await createBooking({
    branch, event, actor: req.user, source: 'admin', allowDuplicate: d.allowDuplicate,
    data: { ...d, whatsapp: d.whatsapp || '' },
    initialPayment: d.initialPayment ? { ...d.initialPayment, paymentDate: d.initialPayment.paymentDate || new Date() } : null,
  });
  const fresh = await Booking.findById(booking._id);
  await audit(req, { action: 'create', entity: 'Booking', entityId: booking._id, branchId: branch._id, summary: `Created booking ${booking.bookingCode} for ${booking.fullName}` });
  res.status(201).json({ booking: fresh, paymentError: booking.$locals?.paymentError });
}));

router.patch('/:id', requirePerm('booking:write'), validate({ params: idParams, body: updateSchema }), asyncHandler(async (req, res) => {
  const b = await loadScoped(Booking, req.valid.params.id, req, 'Booking');
  const before = b.toObject();
  const d = req.valid.body;
  const branch = await Branch.findById(b.branchId);
  if (b.status === 'cancelled') throw conflict('Reactivate a cancelled booking before editing it');

  if (d.packageId && String(d.packageId) !== String(b.packageId)) {
    if (b.paidTotal > 0 || b.refundedTotal > 0) throw conflict('Package cannot be changed after a payment has been recorded');
    if (b.distributions.length) throw conflict('Package cannot be changed after items were distributed');
    const pkg = await loadInBranch(Package, d.packageId, b.branchId, 'Package');
    if (String(pkg.eventId) !== String(b.eventId) || !pkg.active) throw badRequest('Package is not available for this event');
    b.packageId = pkg._id; b.packageName = pkg.name; b.totalAmount = pkg.price;
    if (!pkg.hasTshirt) b.tshirtSize = '';
  }
  const pkg = await Package.findById(b.packageId);
  if (d.tshirtSize !== undefined) {
    if (b.distributions.some((x) => x.itemType === 'tshirt') && d.tshirtSize !== b.tshirtSize) throw conflict('T-shirt already distributed – revert the distribution first');
    b.tshirtSize = pkg.hasTshirt ? d.tshirtSize : '';
  }
  if (pkg.hasTshirt && !b.tshirtSize) throw badRequest('T-shirt size is required for this package');

  if (d.mobile && d.mobile !== b.mobile) {
    await assertNotDuplicate(branch, b.eventId, d.mobile, d.whatsapp ?? b.whatsapp, b._id);
    const member = await Member.findOneAndUpdate({ branchId: b.branchId, mobile: d.mobile }, { $setOnInsert: { fullName: d.fullName || b.fullName, whatsapp: d.whatsapp || '' } }, { upsert: true, new: true });
    b.memberId = member._id; b.mobile = d.mobile;
  }
  for (const k of ['fullName', 'whatsapp', 'bookingDate', 'paymentReference', 'adminNotes']) if (d[k] !== undefined) b[k] = d[k];
  await b.save();
  await audit(req, { action: 'update', entity: 'Booking', entityId: b._id, branchId: b.branchId, summary: `Updated booking ${b.bookingCode}`, before, after: b });
  res.json(b);
}));

router.post('/:id/status', requirePerm('booking:write'), validate({ params: idParams, body: z.object({ status: z.enum(BOOKING_STATUS), reason: zOptStr(300), override: z.boolean().default(false) }) }), asyncHandler(async (req, res) => {
  const b = await loadScoped(Booking, req.valid.params.id, req, 'Booking');
  const from = b.status;
  const { booking, warnings } = await setBookingStatus(b, req.valid.body.status, { reason: req.valid.body.reason || '', override: req.valid.body.override });
  await audit(req, { action: 'status_change', entity: 'Booking', entityId: b._id, branchId: b.branchId, summary: `Booking ${b.bookingCode}: ${from} → ${b.status}${req.valid.body.override ? ' (override)' : ''}`, changes: { status: { from, to: b.status }, reason: req.valid.body.reason || null, override: req.valid.body.override || null } });
  res.json({ booking, warnings });
}));

router.post('/:id/remind', requirePerm('notification:send'), validate({ params: idParams }), asyncHandler(async (req, res) => {
  const b = await loadScoped(Booking, req.valid.params.id, req, 'Booking');
  if (b.status === 'cancelled' || b.outstanding <= 0) throw badRequest('Nothing is pending for this booking');
  const [branch, event] = await Promise.all([Branch.findById(b.branchId), Event.findById(b.eventId)]);
  await notify('payment_pending', { branch, booking: b, event });
  res.json({ message: branch.settings.whatsappEnabled ? 'Reminder queued' : 'Reminder logged (WhatsApp is disabled for this branch)' });
}));

export default router;

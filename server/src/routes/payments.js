import { Router } from 'express';
import { z } from 'zod';
import { Booking, Branch, Event, Payment } from '../models/index.js';
import { PAYMENT_METHODS, PAYMENT_STATUS } from '../models/constants.js';
import { requirePerm } from '../middleware/permissions.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler, dayRange, escapeRegex, oid, pageResult, paging, zId, zMoney } from '../utils/helpers.js';
import { badRequest } from '../utils/ApiError.js';
import { branchFilter, loadScoped } from '../utils/scope.js';
import { audit } from '../utils/audit.js';
import { zOptDate } from '../utils/schemas.js';
import { recordPayment, voidPayment } from '../services/paymentService.js';
import { notify } from '../services/notificationService.js';

const router = Router();
const idParams = z.object({ id: zId });

const createSchema = z.object({
  bookingId: zId,
  amount: zMoney.refine((v) => v > 0, 'Amount received must be greater than zero'),
  method: z.enum(PAYMENT_METHODS),
  transactionRef: z.string().trim().max(100).default(''),
  paymentDate: zOptDate,
  notes: z.string().trim().max(500).default(''),
  type: z.enum(['payment', 'refund']).default('payment'),
}).superRefine((d, ctx) => {
  if (d.method === 'upi' && d.type === 'payment' && !d.transactionRef) ctx.addIssue({ code: 'custom', path: ['transactionRef'], message: 'UPI payments need a transaction reference' });
});

router.get('/', requirePerm('payment:read'), validate({ query: z.object({
  search: z.string().max(100).optional(), method: z.enum(PAYMENT_METHODS).optional(), status: z.enum(PAYMENT_STATUS).optional(),
  type: z.enum(['payment', 'refund']).optional(), eventId: zId.optional(), bookingId: zId.optional(), from: z.string().optional(), to: z.string().optional(), includeVoided: z.enum(['true', 'false']).optional(),
}).passthrough() }), asyncHandler(async (req, res) => {
  const q = req.valid.query;
  const f = { ...branchFilter(req) };
  if (q.method) f.method = q.method;
  if (q.status) f.status = q.status;
  if (q.type) f.type = q.type;
  if (q.eventId) f.eventId = oid(q.eventId);
  if (q.bookingId) f.bookingId = oid(q.bookingId);
  if (q.includeVoided !== 'true') f.voided = false;
  const r = dayRange(q.from, q.to); if (r) f.paymentDate = r;
  if (q.search) { const rx = new RegExp(escapeRegex(q.search), 'i'); f.$or = [{ bookingCode: rx }, { memberName: rx }, { transactionRef: rx }]; }
  const p = paging(req.query, ['paymentDate', 'amount', 'createdAt', 'bookingCode'], '-paymentDate');
  const [items, total, totals] = await Promise.all([
    Payment.find(f).sort(p.sort).skip(p.skip).limit(p.limit).populate('eventId', 'title').populate('branchId', 'name code').populate('receivedBy', 'name').lean(),
    Payment.countDocuments(f),
    Payment.aggregate([{ $match: { ...f, voided: false } }, { $group: { _id: '$type', amount: { $sum: '$amount' } } }]),
  ]);
  const t = Object.fromEntries(totals.map((x) => [x._id, x.amount]));
  res.json({ ...pageResult(items.map((x) => ({ ...x, event: x.eventId, branch: x.branchId, eventId: x.eventId?._id, branchId: x.branchId?._id })), total, p), totals: { received: t.payment || 0, refunded: t.refund || 0, net: (t.payment || 0) - (t.refund || 0) } });
}));

router.post('/', requirePerm('payment:write'), validate({ body: createSchema }), asyncHandler(async (req, res) => {
  const d = req.valid.body;
  const booking = await loadScoped(Booking, d.bookingId, req, 'Booking');
  const result = await recordPayment({ booking, actor: req.user, amount: d.amount, method: d.method, transactionRef: d.transactionRef, paymentDate: d.paymentDate || new Date(), notes: d.notes, type: d.type });
  await audit(req, { action: d.type === 'refund' ? 'refund' : 'payment', entity: 'Payment', entityId: result.payment._id, branchId: booking.branchId, summary: `${d.type === 'refund' ? 'Refunded' : 'Received'} ₹${d.amount} (${d.method}) for ${booking.bookingCode}`, after: result.payment });
  res.status(201).json({ payment: result.payment, booking: result.booking, autoConfirmed: result.autoConfirmed });
}));

router.post('/:id/void', requirePerm('payment:write'), validate({ params: idParams, body: z.object({ reason: z.string().trim().min(3, 'Please give a reason').max(300) }) }), asyncHandler(async (req, res) => {
  const payment = await loadScoped(Payment, req.valid.params.id, req, 'Payment');
  const booking = await voidPayment(payment, req.user, req.valid.body.reason);
  await audit(req, { action: 'void', entity: 'Payment', entityId: payment._id, branchId: payment.branchId, summary: `Voided ${payment.type} of ₹${payment.amount} on ${payment.bookingCode}: ${req.valid.body.reason}` });
  res.json({ payment, booking });
}));

// Bulk "payment pending" reminders for an event (logged / sent via the branch's configured channel)
router.post('/remind-pending', requirePerm('notification:send'), validate({ body: z.object({ eventId: zId }) }), asyncHandler(async (req, res) => {
  const event = await loadScoped(Event, req.valid.body.eventId, req, 'Event');
  const branch = await Branch.findById(event.branchId);
  const pending = await Booking.find({ eventId: event._id, status: { $ne: 'cancelled' }, $expr: { $gt: [{ $subtract: ['$totalAmount', { $subtract: ['$paidTotal', '$refundedTotal'] }] }, 0.001] } }).limit(500);
  if (!pending.length) throw badRequest('No pending payments for this event');
  for (const b of pending) await notify('payment_pending', { branch, booking: b, event });
  await audit(req, { action: 'reminders', entity: 'Event', entityId: event._id, branchId: event.branchId, summary: `Sent ${pending.length} payment reminders for ${event.title}` });
  res.json({ message: `${pending.length} reminder(s) ${branch.settings.whatsappEnabled ? 'queued' : 'logged (WhatsApp disabled for this branch)'}`, count: pending.length });
}));

export default router;

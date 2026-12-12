import { Booking, Payment, Branch, Event } from '../models/index.js';
import { derivePaymentStatus } from '../models/constants.js';
import { badRequest, conflict } from '../utils/ApiError.js';
import { round2 } from '../utils/helpers.js';
import { notify } from './notificationService.js';
import { autoConfirmIfEligible } from './bookingService.js';

const net = (b) => round2(b.paidTotal - b.refundedTotal);

/**
 * Records a payment (or refund) against a booking. The booking's paymentStatus is derived from
 * actual recorded amounts only. Over-payment / over-refund is rejected atomically.
 */
export async function recordPayment({ booking, actor, amount, method, transactionRef = '', paymentDate = new Date(), notes = '', type = 'payment' }) {
  const amt = round2(amount);
  if (!(amt > 0)) throw badRequest('Amount received must be greater than zero');
  if (type === 'payment' && booking.status === 'cancelled') throw badRequest('Cannot record a payment on a cancelled booking');

  const current = net(booking);
  const guard = type === 'payment'
    ? { $expr: { $lte: [{ $add: [{ $subtract: ['$paidTotal', '$refundedTotal'] }, amt] }, { $add: ['$totalAmount', 0.001] }] } }
    : { $expr: { $gte: [{ $add: [{ $subtract: ['$paidTotal', '$refundedTotal'] }, 0.001] }, amt] } };
  const updated = await Booking.findOneAndUpdate(
    { _id: booking._id, ...guard },
    { $inc: type === 'payment' ? { paidTotal: amt } : { refundedTotal: amt } },
    { new: true }
  );
  if (!updated) {
    const fresh = await Booking.findById(booking._id);
    throw conflict(type === 'payment'
      ? `Amount exceeds the outstanding balance of ₹${Math.max(0, round2(fresh.totalAmount - net(fresh)))}`
      : `Refund exceeds the net amount paid (₹${net(fresh)})`);
  }
  const status = derivePaymentStatus(updated.totalAmount, updated.paidTotal, updated.refundedTotal);
  updated.paymentStatus = status;
  await updated.save();

  let payment;
  try {
    payment = await Payment.create({
      branchId: updated.branchId, eventId: updated.eventId, bookingId: updated._id, bookingCode: updated.bookingCode,
      memberId: updated.memberId, memberName: updated.fullName, type,
      packageAmount: updated.totalAmount, amount: amt, remainingAfter: Math.max(0, round2(updated.totalAmount - net(updated))),
      method, transactionRef, paymentDate, status, receivedBy: actor._id, notes,
    });
  } catch (e) {
    await Booking.updateOne({ _id: booking._id }, { $inc: type === 'payment' ? { paidTotal: -amt } : { refundedTotal: -amt } });
    await resyncStatus(booking._id);
    throw e;
  }
  Object.assign(booking, updated.toObject({ virtuals: false }));
  const [branch, event] = await Promise.all([Branch.findById(updated.branchId), Event.findById(updated.eventId)]);
  await notify('payment_received', { branch, booking: updated, event, payment });
  const confirmed = type === 'payment' ? await autoConfirmIfEligible(updated, branch, event) : false;
  return { payment, booking: updated, autoConfirmed: confirmed };
}

async function resyncStatus(bookingId) {
  const b = await Booking.findById(bookingId);
  if (b) { b.paymentStatus = derivePaymentStatus(b.totalAmount, b.paidTotal, b.refundedTotal); await b.save(); }
}

/** Voids a payment/refund (kept for the audit trail) and reverses its effect on the booking. */
export async function voidPayment(payment, actor, reason) {
  if (payment.voided) throw conflict('Payment is already voided');
  const guard = payment.type === 'payment'
    ? { $expr: { $gte: [{ $subtract: ['$paidTotal', payment.amount] }, { $subtract: ['$refundedTotal', 0.001] }] } }
    : { $expr: { $gte: ['$refundedTotal', payment.amount - 0.001] } };
  const r = await Booking.findOneAndUpdate(
    { _id: payment.bookingId, ...guard },
    { $inc: payment.type === 'payment' ? { paidTotal: -payment.amount } : { refundedTotal: -payment.amount } },
    { new: true }
  );
  if (!r) throw conflict('Cannot void this payment because a later refund depends on it – void the refund first');
  r.paymentStatus = derivePaymentStatus(r.totalAmount, r.paidTotal, r.refundedTotal);
  r.paidTotal = Math.max(0, round2(r.paidTotal)); r.refundedTotal = Math.max(0, round2(r.refundedTotal));
  await r.save();
  Object.assign(payment, { voided: true, voidReason: reason, voidedBy: actor._id, voidedAt: new Date() });
  await payment.save();
  return r;
}

import { Booking, Event, Member, Package, nextSeq, Branch } from '../models/index.js';
import { TSHIRT_SIZES } from '../models/constants.js';
import { badRequest, conflict } from '../utils/ApiError.js';
import { notify } from './notificationService.js';
import { recordPayment } from './paymentService.js';

const pad = (n) => String(n).padStart(5, '0');

export async function reserveSlot(event) {
  const filter = { _id: event._id };
  if (event.totalSlots > 0) filter.$expr = { $lt: ['$bookedCount', '$totalSlots'] };
  const r = await Event.findOneAndUpdate(filter, { $inc: { bookedCount: 1 } }, { new: true });
  if (!r) throw conflict('Sorry, all slots for this event are taken');
  return r;
}
export const releaseSlot = (eventId) => Event.updateOne({ _id: eventId, bookedCount: { $gt: 0 } }, { $inc: { bookedCount: -1 } });

export async function assertNotDuplicate(branch, eventId, mobile, whatsapp, excludeId) {
  const { duplicateRule: rule, maxBookingsPerContact: max } = branch.settings;
  if (rule === 'none') return;
  const nums = [mobile, whatsapp].filter(Boolean);
  const match = rule === 'mobile' ? { mobile } : { $or: [{ mobile: { $in: nums } }, { whatsapp: { $in: nums } }] };
  const filter = { eventId, status: { $ne: 'cancelled' }, ...match };
  if (excludeId) filter._id = { $ne: excludeId };
  const count = await Booking.countDocuments(filter);
  if (count >= max) throw conflict('This mobile number is already registered for this event');
}

async function upsertMember(branchId, { fullName, mobile, whatsapp }) {
  const run = () => Member.findOneAndUpdate({ branchId, mobile }, { $setOnInsert: { fullName, whatsapp: whatsapp || '' } }, { upsert: true, new: true });
  let member;
  try { member = await run(); } catch (e) { if (e.code === 11000) member = await run(); else throw e; }
  if (!member.whatsapp && whatsapp) { member.whatsapp = whatsapp; await member.save(); }
  return member;
}

/**
 * Creates a booking (public form or admin). Caller must already have verified that `event` belongs to `branch`.
 * Status is always `pending`; the configured confirmation process (or an admin) confirms it later.
 */
export async function createBooking({ branch, event, data, actor = null, source, allowDuplicate = false, initialPayment = null }) {
  const pkg = await Package.findOne({ _id: data.packageId, eventId: event._id, branchId: branch._id, active: true });
  if (!pkg) throw badRequest('Selected package is not available');
  let tshirtSize = '';
  if (pkg.hasTshirt) {
    if (!TSHIRT_SIZES.includes(data.tshirtSize)) throw badRequest(`T-shirt size is required (${TSHIRT_SIZES.join(', ')})`);
    tshirtSize = data.tshirtSize;
  }
  if (!allowDuplicate) await assertNotDuplicate(branch, event._id, data.mobile, data.whatsapp);
  if (initialPayment && initialPayment.amount > pkg.price) throw badRequest('Initial payment cannot exceed the package price');

  await reserveSlot(event);
  let booking;
  try {
    const member = await upsertMember(branch._id, data);
    const seq = await nextSeq(`booking:${branch._id}`);
    booking = await Booking.create({
      bookingCode: `SRK-${branch.code}-${pad(seq)}`,
      branchId: branch._id, eventId: event._id, memberId: member._id,
      packageId: pkg._id, packageName: pkg.name, totalAmount: pkg.price,
      fullName: data.fullName, mobile: data.mobile, whatsapp: data.whatsapp || '',
      tshirtSize, bookingDate: data.bookingDate || new Date(),
      paymentReference: data.paymentReference || '', adminNotes: data.adminNotes || '',
      source, createdBy: actor?._id ?? null,
    });
  } catch (e) {
    await releaseSlot(event._id);
    throw e;
  }
  await notify('new_registration', { branch, booking, event });
  if (initialPayment) {
    try {
      await recordPayment({ booking, actor, ...initialPayment });
    } catch (e) {
      // booking exists; surface the problem without losing it
      booking.$locals = { paymentError: e.message };
    }
  }
  return booking;
}

const CONFIRM_RULE = {
  on_first_payment: (b) => b.paidTotal - b.refundedTotal > 0,
  on_full_payment: (b) => b.paymentStatus === 'paid',
};

/** Change booking status, enforcing slots and the configured confirmation process. */
export async function setBookingStatus(booking, status, { reason = '', override = false } = {}) {
  if (booking.status === status) throw badRequest(`Booking is already ${status}`);
  const [branch, event] = await Promise.all([Branch.findById(booking.branchId), Event.findById(booking.eventId)]);
  const warnings = [];
  const wasCancelled = booking.status === 'cancelled';

  if (status === 'confirmed') {
    const rule = CONFIRM_RULE[branch.settings.confirmationMode];
    if (rule && !rule(booking) && !override) {
      throw conflict(`Confirmation requires ${branch.settings.confirmationMode === 'on_first_payment' ? 'a recorded payment' : 'full payment'}. Use "override" to confirm anyway.`, { needsOverride: true });
    }
  }
  if (wasCancelled) await reserveSlot(event);
  booking.status = status;
  if (status === 'confirmed') { booking.confirmedAt = new Date(); booking.cancelledAt = undefined; booking.cancelReason = ''; }
  if (status === 'cancelled') {
    booking.cancelledAt = new Date();
    booking.cancelReason = reason;
    await releaseSlot(event._id);
    if (booking.paidTotal - booking.refundedTotal > 0) warnings.push(`₹${booking.paidTotal - booking.refundedTotal} was paid for this booking – record a refund if it should be returned.`);
  }
  if (status === 'pending') { booking.cancelledAt = undefined; booking.cancelReason = ''; }
  await booking.save();
  if (status === 'confirmed') await notify('booking_confirmation', { branch, booking, event });
  if (status === 'cancelled') await notify('booking_cancellation', { branch, booking, event });
  return { booking, warnings };
}

/** Exposed for paymentService auto-confirmation */
export async function autoConfirmIfEligible(booking, branch, event) {
  if (booking.status !== 'pending') return false;
  const rule = CONFIRM_RULE[branch.settings.confirmationMode];
  if (!rule || !rule(booking)) return false;
  booking.status = 'confirmed';
  booking.confirmedAt = new Date();
  await booking.save();
  await notify('booking_confirmation', { branch, booking, event });
  return true;
}

import { Notification } from '../models/index.js';
import { sendWhatsApp, whatsappConfigured } from './whatsapp.js';

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const CONFIRM_TEXT = {
  manual: 'once our team confirms it',
  on_first_payment: 'once your payment is received',
  on_full_payment: 'once your full payment is received and verified',
};

function templates(type, { branch, booking, event, payment }) {
  const sign = `— SRK Aryan FC ${branch.city}`;
  const code = booking.bookingCode;
  const due = Math.max(0, booking.totalAmount - (booking.paidTotal - booking.refundedTotal));
  switch (type) {
    case 'new_registration':
      return {
        staff: `New registration: ${booking.fullName} (${code}) booked ${booking.packageName} for ${event.title}.`,
        member: `Hi ${booking.fullName}, we have received your registration ${code} for ${event.title} (${booking.packageName}, ${inr(booking.totalAmount)}). It is NOT confirmed yet – it will be confirmed ${CONFIRM_TEXT[branch.settings.confirmationMode]}. ${sign}`,
      };
    case 'payment_received':
      return {
        staff: `${payment?.type === 'refund' ? 'Refund' : 'Payment'} of ${inr(payment?.amount)} recorded for ${code} (${booking.fullName}). Outstanding: ${inr(due)}.`,
        member: `Hi ${booking.fullName}, we ${payment?.type === 'refund' ? 'refunded' : 'received'} ${inr(payment?.amount)} for booking ${code}. ${due > 0 ? `Balance due: ${inr(due)}.` : 'Your payment is complete.'} ${sign}`,
      };
    case 'payment_pending':
      return {
        staff: `Payment reminder sent to ${booking.fullName} (${code}) – ${inr(due)} pending.`,
        member: `Hi ${booking.fullName}, a payment of ${inr(due)} is pending for booking ${code} (${event.title}). Please complete it to secure your booking. ${sign}`,
      };
    case 'booking_confirmation':
      return {
        staff: `Booking ${code} (${booking.fullName}) is confirmed.`,
        member: `Hi ${booking.fullName}, your booking ${code} for ${event.title} is CONFIRMED. See you on ${new Date(event.date).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' })} at ${event.venue}. ${sign}`,
      };
    case 'booking_cancellation':
      return {
        staff: `Booking ${code} (${booking.fullName}) was cancelled.`,
        member: `Hi ${booking.fullName}, your booking ${code} for ${event.title} has been cancelled. Contact us for any queries${branch.contactNumber ? ` on ${branch.contactNumber}` : ''}. ${sign}`,
      };
    default:
      return null;
  }
}

/** Create the in-app (staff) notification and optionally a WhatsApp message to the member. Never throws. */
export async function notify(type, ctx) {
  try {
    const { branch, booking, event } = ctx;
    if (branch.settings?.notify?.[type] === false) return;
    const t = templates(type, ctx);
    if (!t) return;
    const base = { branchId: branch._id, type, bookingId: booking._id, eventId: event._id };
    await Notification.create({ ...base, channel: 'in_app', audience: 'staff', message: t.staff, status: 'unread' });
    if (branch.settings?.whatsappEnabled) {
      const n = await Notification.create({ ...base, channel: 'whatsapp', audience: 'member', recipient: booking.whatsapp || booking.mobile, message: t.member, status: 'queued' });
      if (!whatsappConfigured()) {
        await Notification.updateOne({ _id: n._id }, { status: 'skipped', error: 'WhatsApp provider is not configured on the server' });
      } else {
        sendWhatsApp(n.recipient, n.message)
          .then(() => Notification.updateOne({ _id: n._id }, { status: 'sent' }))
          .catch((e) => Notification.updateOne({ _id: n._id }, { status: 'failed', error: String(e.message).slice(0, 200) }))
          .catch(() => {});
      }
    }
  } catch (e) {
    console.error('[notify] failed:', e.message);
  }
}

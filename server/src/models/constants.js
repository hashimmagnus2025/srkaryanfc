export const ROLES = ['super_admin', 'branch_admin', 'event_manager', 'finance_manager'];
export const BOOKING_STATUS = ['pending', 'confirmed', 'cancelled'];
export const PAYMENT_STATUS = ['pending', 'partial', 'paid', 'refunded'];
export const PAYMENT_METHODS = ['upi', 'cash', 'bank_transfer', 'other'];
export const EVENT_STATUS = ['draft', 'open', 'closed', 'completed', 'cancelled'];
export const EVENT_TYPES = ['fdfs', 'fan_meetup', 'other'];
export const ITEM_TYPES = ['tshirt', 'wristband', 'ticket', 'banner', 'other'];
export const TSHIRT_SIZES = ['S', 'M', 'L', 'XL', 'XXL'];
export const EXPENSE_CATEGORIES = [
  'tshirt_printing', 'wristband_printing', 'banner_printing', 'cake', 'movie_tickets',
  'decoration', 'photography', 'transportation', 'marketing', 'other',
];
export const CONFIRMATION_MODES = ['manual', 'on_first_payment', 'on_full_payment'];
export const DUPLICATE_RULES = ['none', 'mobile', 'mobile_or_whatsapp'];
export const NOTIFY_TYPES = ['new_registration', 'payment_received', 'payment_pending', 'booking_confirmation', 'booking_cancellation'];

export function derivePaymentStatus(total, paid, refunded) {
  const r = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const net = r(paid - refunded);
  if (total <= 0) return 'paid';
  if (paid > 0 && refunded > 0 && net <= 0) return 'refunded';
  if (net >= r(total)) return 'paid';
  if (net > 0) return 'partial';
  return 'pending';
}

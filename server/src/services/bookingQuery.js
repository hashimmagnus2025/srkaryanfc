import { z } from 'zod';
import { BOOKING_STATUS, PAYMENT_STATUS, TSHIRT_SIZES } from '../models/constants.js';
import { branchFilter } from '../utils/scope.js';
import { dayRange, escapeRegex, oid, zId } from '../utils/helpers.js';

export const bookingQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: z.enum(BOOKING_STATUS).optional(),
  paymentStatus: z.enum(PAYMENT_STATUS).optional(),
  packageId: zId.optional(),
  eventId: zId.optional(),
  tshirtSize: z.enum(TSHIRT_SIZES).optional(),
  source: z.enum(['public', 'admin']).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  branchId: z.string().optional(),
  page: z.string().optional(), limit: z.string().optional(), sort: z.string().optional(),
  format: z.string().optional(),
}).passthrough();

export function buildBookingFilter(req, q) {
  const f = { ...branchFilter(req) };
  if (q.eventId) f.eventId = oid(q.eventId);
  if (q.packageId) f.packageId = oid(q.packageId);
  if (q.status) f.status = q.status;
  if (q.paymentStatus) f.paymentStatus = q.paymentStatus;
  if (q.tshirtSize) f.tshirtSize = q.tshirtSize;
  if (q.source) f.source = q.source;
  const range = dayRange(q.from, q.to);
  if (range) f.bookingDate = range;
  if (q.search) {
    const r = new RegExp(escapeRegex(q.search), 'i');
    f.$or = [{ fullName: r }, { mobile: r }, { whatsapp: r }, { bookingCode: r }, { paymentReference: r }];
  }
  return f;
}

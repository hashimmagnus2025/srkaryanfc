import { Router } from 'express';
import { z } from 'zod';
import { Branch, Booking, Event, Package } from '../models/index.js';
import { TSHIRT_SIZES } from '../models/constants.js';
import { validate } from '../middleware/validate.js';
import { publicLimiter, publicReadLimiter } from '../middleware/rateLimit.js';
import { asyncHandler, zId } from '../utils/helpers.js';
import { notFound, conflict, badRequest } from '../utils/ApiError.js';
import { emptyToUndef, zMobile, zOptMobile } from '../utils/schemas.js';
import { createBooking } from '../services/bookingService.js';
import { audit } from '../utils/audit.js';

const router = Router();
const slugParams = z.object({ branchSlug: z.string().max(80), eventSlug: z.string().max(80) });

const CONFIRM_NOTE = {
  manual: 'Your booking will be confirmed by our team. You will be informed once it is confirmed.',
  on_first_payment: 'Your booking will be confirmed once your payment is received.',
  on_full_payment: 'Your booking will be confirmed once your full payment is received and verified.',
};

async function loadPublicEvent({ branchSlug, eventSlug }) {
  const branch = await Branch.findOne({ slug: branchSlug.toLowerCase(), active: true });
  if (!branch) throw notFound('Event not found');
  const event = await Event.findOne({ branchId: branch._id, slug: eventSlug.toLowerCase(), status: { $in: ['open', 'closed', 'completed'] } });
  if (!event) throw notFound('Event not found');
  return { branch, event };
}

function registrationState(event) {
  const now = new Date();
  if (event.status !== 'open') return { open: false, reason: event.status === 'completed' ? 'This event has ended.' : 'Registrations are closed.' };
  if (event.bookingStart && now < event.bookingStart) return { open: false, reason: `Registrations open on ${event.bookingStart.toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' })}.` };
  if (event.bookingEnd && now > event.bookingEnd) return { open: false, reason: 'The registration window has ended.' };
  if (event.totalSlots > 0 && event.bookedCount >= event.totalSlots) return { open: false, reason: 'All slots are booked.' };
  return { open: true };
}

router.get('/events/:branchSlug/:eventSlug', publicReadLimiter, validate({ params: slugParams }), asyncHandler(async (req, res) => {
  const { branch, event } = await loadPublicEvent(req.valid.params);
  const packages = await Package.find({ eventId: event._id, active: true }).sort({ sortOrder: 1, price: -1 });
  const state = registrationState(event);
  res.json({
    branch: { name: branch.name, city: branch.city, contactNumber: branch.contactNumber, logo: branch.logo },
    event: {
      title: event.title, date: event.date, venue: event.venue, description: event.description, poster: event.poster,
      bookingStart: event.bookingStart, bookingEnd: event.bookingEnd, eventType: event.eventType,
      slotsLeft: event.totalSlots > 0 ? Math.max(0, event.totalSlots - event.bookedCount) : null,
      registrationOpen: state.open, closedReason: state.reason || null,
    },
    packages: packages.map((p) => ({ id: p._id, name: p.name, price: p.price, description: p.description, inclusions: p.inclusions.map((i) => i.label), hasTshirt: p.hasTshirt })),
    tshirtSizes: TSHIRT_SIZES,
    confirmationNote: CONFIRM_NOTE[branch.settings.confirmationMode],
  });
}));

const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name').max(100),
  mobile: zMobile, whatsapp: zOptMobile,
  packageId: zId,
  tshirtSize: emptyToUndef(z.enum(TSHIRT_SIZES).optional()),
  paymentReference: z.string().trim().max(100).default(''),
  website: z.string().max(200).optional(), // honeypot – real users never fill it
});

router.post('/events/:branchSlug/:eventSlug/register', publicLimiter, validate({ params: slugParams, body: registerSchema }), asyncHandler(async (req, res) => {
  const { branch, event } = await loadPublicEvent(req.valid.params);
  const { website, ...data } = req.valid.body;
  if (website) return res.status(201).json({ bookingCode: 'SRK-RECEIVED', status: 'pending', message: 'Registration received.' }); // silently drop bots
  const state = registrationState(event);
  if (!state.open) throw conflict(state.reason);
  const booking = await createBooking({ branch, event, data: { ...data, whatsapp: data.whatsapp || '' }, source: 'public' });
  await audit({ ip: req.ip }, { action: 'create', entity: 'Booking', entityId: booking._id, branchId: branch._id, summary: `Public registration ${booking.bookingCode} (${booking.fullName})` });
  res.status(201).json({
    bookingCode: booking.bookingCode,
    status: 'pending',
    packageName: booking.packageName,
    amount: booking.totalAmount,
    message: `Thank you, ${booking.fullName}! We have received your registration. It is NOT confirmed yet. ${CONFIRM_NOTE[branch.settings.confirmationMode]} Please save your booking ID: ${booking.bookingCode}.`,
    contactNumber: branch.contactNumber,
  });
}));

// Member can check the status of their own booking: needs BOTH booking ID and mobile number.
router.post('/status', publicLimiter, validate({ body: z.object({ bookingCode: z.string().trim().max(30), mobile: zMobile }) }), asyncHandler(async (req, res) => {
  const b = await Booking.findOne({ bookingCode: req.valid.body.bookingCode.toUpperCase(), mobile: req.valid.body.mobile });
  if (!b) throw notFound('No booking found for these details');
  const event = await Event.findById(b.eventId).select('title date venue');
  res.json({ bookingCode: b.bookingCode, status: b.status, paymentStatus: b.paymentStatus, packageName: b.packageName, event: event?.title, date: event?.date, venue: event?.venue, amountDue: b.outstanding });
}));

router.use((_req, _res, next) => next(badRequest('Unsupported public request')));
export default router;

import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { Branch, User, Event, Booking, Member } from '../models/index.js';
import { CONFIRMATION_MODES, DUPLICATE_RULES, NOTIFY_TYPES } from '../models/constants.js';
import { requirePerm } from '../middleware/permissions.js';
import { validate } from '../middleware/validate.js';
import { uploadPublicImage, PUBLIC_DIR, removeFile } from '../middleware/upload.js';
import { asyncHandler, slugify, zId } from '../utils/helpers.js';
import { conflict, forbidden, notFound, badRequest } from '../utils/ApiError.js';
import { isSuper } from '../utils/scope.js';
import { audit } from '../utils/audit.js';
import { zEmail, zPassword } from '../utils/schemas.js';

const router = Router();
const idParams = z.object({ id: zId });

const settingsSchema = z.object({
  duplicateRule: z.enum(DUPLICATE_RULES).optional(),
  maxBookingsPerContact: z.coerce.number().int().min(1).max(50).optional(),
  confirmationMode: z.enum(CONFIRMATION_MODES).optional(),
  whatsappEnabled: z.boolean().optional(),
  notify: z.object(Object.fromEntries(NOTIFY_TYPES.map((t) => [t, z.boolean().optional()]))).partial().optional(),
}).strict();

const createSchema = z.object({
  name: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(80),
  code: z.string().trim().toUpperCase().regex(/^[A-Z]{2,5}$/, 'Code must be 2-5 letters'),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,60}$/).optional(),
  contactNumber: z.string().trim().max(20).optional().default(''),
  address: z.string().trim().max(300).optional().default(''),
  settings: settingsSchema.optional(),
  admin: z.object({ name: z.string().trim().min(2).max(100), email: zEmail, password: zPassword }).optional(),
});
const updateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  city: z.string().trim().min(2).max(80).optional(),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,60}$/).optional(),
  contactNumber: z.string().trim().max(20).optional(),
  address: z.string().trim().max(300).optional(),
  active: z.boolean().optional(),
  settings: settingsSchema.optional(),
}).strict();

function applySettings(branch, s) {
  if (!s) return;
  const { notify, ...rest } = s;
  Object.assign(branch.settings, rest);
  if (notify) Object.assign(branch.settings.notify, notify);
  branch.markModified('settings');
}

router.get('/', requirePerm('branch:read'), asyncHandler(async (req, res) => {
  const filter = isSuper(req) ? {} : { _id: req.user.branchId };
  const branches = await Branch.find(filter).sort({ name: 1 }).lean();
  const admins = await User.find({ role: 'branch_admin', branchId: { $in: branches.map((b) => b._id) } }).select('name email branchId active').lean();
  res.json({ items: branches.map((b) => ({ ...b, admins: admins.filter((a) => String(a.branchId) === String(b._id)) })) });
}));

router.get('/:id', requirePerm('branch:read'), validate({ params: idParams }), asyncHandler(async (req, res) => {
  if (!isSuper(req) && String(req.valid.params.id) !== String(req.user.branchId)) throw notFound('Branch not found');
  const b = await Branch.findById(req.valid.params.id);
  if (!b) throw notFound('Branch not found');
  res.json(b);
}));

router.post('/', requirePerm('branch:create'), validate({ body: createSchema }), asyncHandler(async (req, res) => {
  const { admin, settings, ...data } = req.valid.body;
  data.slug = data.slug || slugify(data.name);
  const branch = new Branch(data);
  applySettings(branch, settings);
  await branch.save();
  let adminUser = null;
  if (admin) {
    try {
      adminUser = await User.create({ ...admin, passwordHash: await bcrypt.hash(admin.password, 12), role: 'branch_admin', branchId: branch._id });
    } catch (e) {
      await branch.deleteOne();
      throw e;
    }
  }
  await audit(req, { action: 'create', entity: 'Branch', entityId: branch._id, branchId: branch._id, summary: `Created branch ${branch.name}`, after: branch });
  res.status(201).json({ ...branch.toObject(), admins: adminUser ? [{ _id: adminUser._id, name: adminUser.name, email: adminUser.email }] : [] });
}));

router.patch('/:id', requirePerm('branch:update'), validate({ params: idParams, body: updateSchema }), asyncHandler(async (req, res) => {
  const { id } = req.valid.params;
  if (!isSuper(req) && String(id) !== String(req.user.branchId)) throw notFound('Branch not found');
  const branch = await Branch.findById(id);
  if (!branch) throw notFound('Branch not found');
  const before = branch.toObject();
  const { settings, ...rest } = req.valid.body;
  if (!isSuper(req)) {
    const forbiddenKeys = ['name', 'city', 'slug', 'active'].filter((k) => k in rest);
    if (forbiddenKeys.length) throw forbidden(`Only a Super Admin can change: ${forbiddenKeys.join(', ')}`);
  }
  Object.assign(branch, rest);
  applySettings(branch, settings);
  await branch.save();
  await audit(req, { action: 'update', entity: 'Branch', entityId: branch._id, branchId: branch._id, summary: `Updated branch ${branch.name}`, before, after: branch });
  res.json(branch);
}));

router.post('/:id/logo', requirePerm('branch:update'), validate({ params: idParams }), (req, res, next) => {
  if (!isSuper(req) && String(req.params.id) !== String(req.user.branchId)) return next(notFound('Branch not found'));
  uploadPublicImage(req, res, next);
}, asyncHandler(async (req, res) => {
  if (!req.file) throw badRequest('Choose an image file');
  const branch = await Branch.findById(req.valid.params.id);
  if (!branch) { removeFile(PUBLIC_DIR, req.file.filename); throw notFound('Branch not found'); }
  const old = branch.logo;
  branch.logo = `/media/${req.file.filename}`;
  await branch.save();
  if (old) removeFile(PUBLIC_DIR, old);
  await audit(req, { action: 'update', entity: 'Branch', entityId: branch._id, branchId: branch._id, summary: 'Updated branch logo' });
  res.json(branch);
}));

router.delete('/:id', requirePerm('branch:delete'), validate({ params: idParams }), asyncHandler(async (req, res) => {
  const branch = await Branch.findById(req.valid.params.id);
  if (!branch) throw notFound('Branch not found');
  const [events, bookings, members, users] = await Promise.all([
    Event.countDocuments({ branchId: branch._id }), Booking.countDocuments({ branchId: branch._id }),
    Member.countDocuments({ branchId: branch._id }), User.countDocuments({ branchId: branch._id }),
  ]);
  if (events || bookings || members || users) throw conflict('This branch has data. Deactivate it instead of deleting.');
  await branch.deleteOne();
  await audit(req, { action: 'delete', entity: 'Branch', entityId: branch._id, branchId: null, summary: `Deleted branch ${branch.name}` });
  res.json({ message: 'Branch deleted' });
}));

export default router;

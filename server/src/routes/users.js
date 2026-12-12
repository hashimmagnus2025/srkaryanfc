import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { z } from 'zod';
import { User } from '../models/index.js';
import { ROLES } from '../models/constants.js';
import { requirePerm, assignableRoles } from '../middleware/permissions.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler, escapeRegex, paging, pageResult, zId, zOptId } from '../utils/helpers.js';
import { badRequest, forbidden } from '../utils/ApiError.js';
import { branchFilter, isSuper, loadScoped, writeBranch } from '../utils/scope.js';
import { audit } from '../utils/audit.js';
import { zEmail, zPassword } from '../utils/schemas.js';
import { config } from '../config.js';
import { sha } from './auth.js';

const router = Router();
const idParams = z.object({ id: zId });
const createSchema = z.object({
  name: z.string().trim().min(2).max(100), email: zEmail, phone: z.string().trim().max(20).optional().default(''),
  role: z.enum(ROLES), branchId: zOptId, password: zPassword,
});
const updateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(), phone: z.string().trim().max(20).optional(),
  role: z.enum(ROLES).optional(), active: z.boolean().optional(), branchId: zOptId,
}).strict();

async function guardTarget(req, target) {
  if (!assignableRoles(req.user.role).includes(target.role)) throw forbidden('You cannot manage this user');
}
async function ensureNotLastSuper(target, changes) {
  const losing = target.role === 'super_admin' && ((changes.role && changes.role !== 'super_admin') || changes.active === false);
  if (losing && (await User.countDocuments({ role: 'super_admin', active: true, _id: { $ne: target._id } })) === 0)
    throw badRequest('At least one active Super Admin is required');
}

router.use(requirePerm('user:read'));

router.get('/', validate({ query: z.object({ search: z.string().max(100).optional(), role: z.enum(ROLES).optional() }).passthrough() }), asyncHandler(async (req, res) => {
  const q = req.valid.query;
  const filter = { ...branchFilter(req) };
  if (!isSuper(req)) filter.role = { $in: assignableRoles(req.user.role) };
  if (q.role) filter.role = q.role;
  if (q.search) { const r = new RegExp(escapeRegex(q.search), 'i'); filter.$or = [{ name: r }, { email: r }]; }
  const p = paging(req.query, ['name', 'email', 'role', 'createdAt', 'lastLoginAt'], 'name');
  const [items, total] = await Promise.all([User.find(filter).sort(p.sort).skip(p.skip).limit(p.limit).populate('branchId', 'name code'), User.countDocuments(filter)]);
  res.json(pageResult(items, total, p));
}));

router.post('/', requirePerm('user:write'), validate({ body: createSchema }), asyncHandler(async (req, res) => {
  const { password, branchId, ...data } = req.valid.body;
  if (!assignableRoles(req.user.role).includes(data.role)) throw forbidden('You cannot create a user with that role');
  let bId = null;
  if (data.role !== 'super_admin') bId = (await writeBranch(req, branchId))._id;
  const user = await User.create({ ...data, branchId: bId, passwordHash: await bcrypt.hash(password, 12) });
  await audit(req, { action: 'create', entity: 'User', entityId: user._id, branchId: bId, summary: `Created user ${user.email} (${user.role})` });
  res.status(201).json(user);
}));

router.patch('/:id', requirePerm('user:write'), validate({ params: idParams, body: updateSchema }), asyncHandler(async (req, res) => {
  const user = await loadScoped(User, req.valid.params.id, req, 'User');
  await guardTarget(req, user);
  const { branchId, ...changes } = req.valid.body;
  if (String(user._id) === String(req.user._id) && (changes.active === false || (changes.role && changes.role !== user.role))) throw badRequest('You cannot deactivate or change the role of your own account');
  if (changes.role && !assignableRoles(req.user.role).includes(changes.role)) throw forbidden('You cannot assign that role');
  await ensureNotLastSuper(user, changes);
  const before = user.toObject();
  Object.assign(user, changes);
  if (isSuper(req) && branchId) user.branchId = branchId;
  if (user.role === 'super_admin') user.branchId = null;
  else if (!user.branchId) throw badRequest('Branch is required for this role');
  if (changes.active === false || changes.role) user.tokenVersion += 1; // force re-login
  await user.save();
  await audit(req, { action: 'update', entity: 'User', entityId: user._id, branchId: user.branchId, summary: `Updated user ${user.email}`, before, after: user });
  res.json(user);
}));

router.post('/:id/set-password', requirePerm('user:write'), validate({ params: idParams, body: z.object({ password: zPassword }) }), asyncHandler(async (req, res) => {
  const user = await loadScoped(User, req.valid.params.id, req, 'User');
  if (String(user._id) !== String(req.user._id)) await guardTarget(req, user);
  user.passwordHash = await bcrypt.hash(req.valid.body.password, 12);
  user.tokenVersion += 1; user.failedLogins = 0; user.lockUntil = null;
  await user.save();
  await audit(req, { action: 'password_set', entity: 'User', entityId: user._id, branchId: user.branchId, summary: `Password set for ${user.email}` });
  res.json({ message: 'Password updated' });
}));

router.post('/:id/reset-link', requirePerm('user:write'), validate({ params: idParams }), asyncHandler(async (req, res) => {
  const user = await loadScoped(User, req.valid.params.id, req, 'User');
  await guardTarget(req, user);
  const token = crypto.randomBytes(32).toString('hex');
  user.resetTokenHash = sha(token); user.resetTokenExpires = new Date(Date.now() + 3600_000);
  await user.save();
  await audit(req, { action: 'password_reset_link', entity: 'User', entityId: user._id, branchId: user.branchId, summary: `Reset link generated for ${user.email}` });
  res.json({ link: `${config.CLIENT_URL}/reset-password?token=${token}`, expiresInMinutes: 60 });
}));

export default router;

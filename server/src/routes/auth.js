import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { z } from 'zod';
import { User, Branch } from '../models/index.js';
import { authenticate, signToken, cookieOptions, COOKIE } from '../middleware/auth.js';
import { permissionsFor } from '../middleware/permissions.js';
import { validate } from '../middleware/validate.js';
import { authLimiter } from '../middleware/rateLimit.js';
import { asyncHandler } from '../utils/helpers.js';
import { badRequest, unauthorized } from '../utils/ApiError.js';
import { zEmail, zPassword } from '../utils/schemas.js';
import { audit } from '../utils/audit.js';
import { sendMail } from '../services/mailer.js';
import { config } from '../config.js';

const router = Router();
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);
const MAX_FAILS = 5, LOCK_MS = 15 * 60_000;
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

async function profile(user) {
  const branch = user.branchId ? await Branch.findById(user.branchId).select('name city code logo contactNumber slug active') : null;
  return { user, branch, permissions: permissionsFor(user.role) };
}

router.post('/login', authLimiter, validate({ body: z.object({ email: zEmail, password: z.string().min(1).max(100) }) }),
  asyncHandler(async (req, res) => {
    const { email, password } = req.valid.body;
    const user = await User.findOne({ email }).select('+passwordHash');
    if (user?.lockUntil && user.lockUntil > new Date()) throw unauthorized('Account temporarily locked. Try again later.');
    const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok || !user.active) {
      if (user && !ok) {
        user.failedLogins += 1;
        if (user.failedLogins >= MAX_FAILS) { user.lockUntil = new Date(Date.now() + LOCK_MS); user.failedLogins = 0; }
        await user.save();
        await audit({ ip: req.ip, user: null }, { action: 'login_failed', entity: 'User', entityId: user._id, branchId: user.branchId, summary: `Failed login for ${email}` });
      }
      throw unauthorized(user && !user.active && ok ? 'Account is deactivated' : 'Invalid email or password');
    }
    user.failedLogins = 0; user.lockUntil = null; user.lastLoginAt = new Date();
    await user.save();
    res.cookie(COOKIE, signToken(user), { ...cookieOptions(), maxAge: 8 * 3600 * 1000 });
    req.user = user;
    await audit(req, { action: 'login', entity: 'User', entityId: user._id, summary: `${user.name} logged in` });
    res.json(await profile(user));
  }));

router.get('/me', authenticate, asyncHandler(async (req, res) => res.json(await profile(req.user))));

router.post('/logout', authenticate, asyncHandler(async (req, res) => {
  await audit(req, { action: 'logout', entity: 'User', entityId: req.user._id, summary: `${req.user.name} logged out` });
  res.clearCookie(COOKIE, cookieOptions());
  res.json({ message: 'Logged out' });
}));

router.post('/change-password', authenticate, validate({ body: z.object({ currentPassword: z.string().min(1), newPassword: zPassword }) }),
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id).select('+passwordHash');
    if (!(await bcrypt.compare(req.valid.body.currentPassword, user.passwordHash))) throw badRequest('Current password is incorrect');
    user.passwordHash = await bcrypt.hash(req.valid.body.newPassword, 12);
    user.tokenVersion += 1;
    await user.save();
    res.cookie(COOKIE, signToken(user), { ...cookieOptions(), maxAge: 8 * 3600 * 1000 });
    await audit(req, { action: 'password_change', entity: 'User', entityId: user._id, summary: 'Password changed' });
    res.json({ message: 'Password updated' });
  }));

router.post('/forgot-password', authLimiter, validate({ body: z.object({ email: zEmail }) }),
  asyncHandler(async (req, res) => {
    const user = await User.findOne({ email: req.valid.body.email, active: true });
    if (user) {
      const token = crypto.randomBytes(32).toString('hex');
      user.resetTokenHash = sha(token);
      user.resetTokenExpires = new Date(Date.now() + 3600_000);
      await user.save();
      const link = `${config.CLIENT_URL}/reset-password?token=${token}`;
      sendMail({ to: user.email, subject: 'Reset your SRK Aryan FC password', text: `Hi ${user.name},\n\nUse this link within 1 hour to reset your password:\n${link}\n\nIf you did not ask for this, ignore this email.` }).catch((e) => console.error('[mail]', e.message));
      await audit({ ip: req.ip }, { action: 'password_reset_requested', entity: 'User', entityId: user._id, branchId: user.branchId, summary: `Reset requested for ${user.email}` });
    }
    // Same answer whether or not the account exists
    res.json({ message: 'If that email is registered, a reset link has been sent.' });
  }));

router.post('/reset-password', authLimiter, validate({ body: z.object({ token: z.string().min(20).max(200), password: zPassword }) }),
  asyncHandler(async (req, res) => {
    const user = await User.findOne({ resetTokenHash: sha(req.valid.body.token), resetTokenExpires: { $gt: new Date() } }).select('+resetTokenHash +resetTokenExpires');
    if (!user) throw badRequest('This reset link is invalid or has expired');
    user.passwordHash = await bcrypt.hash(req.valid.body.password, 12);
    user.resetTokenHash = null; user.resetTokenExpires = null; user.tokenVersion += 1; user.failedLogins = 0; user.lockUntil = null;
    await user.save();
    await audit({ ip: req.ip }, { action: 'password_reset', entity: 'User', entityId: user._id, branchId: user.branchId, summary: `Password reset for ${user.email}` });
    res.json({ message: 'Password updated. You can now log in.' });
  }));

export default router;
export { sha };

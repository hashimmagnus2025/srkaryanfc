import { Router } from 'express';
import { z } from 'zod';
import { Notification } from '../models/index.js';
import { requirePerm } from '../middleware/permissions.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler, pageResult, paging, zId } from '../utils/helpers.js';
import { branchFilter } from '../utils/scope.js';
import { whatsappConfigured } from '../services/whatsapp.js';
import { config } from '../config.js';

const router = Router();
router.use(requirePerm('notification:read'));

router.get('/status', (_req, res) => res.json({ whatsappProvider: config.WHATSAPP_PROVIDER || null, whatsappConfigured: !!whatsappConfigured(), emailConfigured: !!config.SMTP_HOST }));

router.get('/', validate({ query: z.object({ channel: z.enum(['in_app', 'whatsapp']).optional() }).passthrough() }), asyncHandler(async (req, res) => {
  const f = { ...branchFilter(req), channel: req.valid.query.channel || 'in_app' };
  const p = paging(req.query, ['createdAt'], '-createdAt');
  const [items, total, unread] = await Promise.all([
    Notification.find(f).sort(p.sort).skip(p.skip).limit(p.limit).lean(),
    Notification.countDocuments(f),
    Notification.countDocuments({ ...branchFilter(req), channel: 'in_app', readBy: { $ne: req.user._id } }),
  ]);
  res.json({ ...pageResult(items.map((n) => ({ ...n, read: n.channel !== 'in_app' || (n.readBy || []).some((u) => String(u) === String(req.user._id)), readBy: undefined })), total, p), unread });
}));

router.post('/read', validate({ body: z.object({ ids: z.array(zId).max(200).optional() }) }), asyncHandler(async (req, res) => {
  const f = { ...branchFilter(req), channel: 'in_app' };
  if (req.valid.body.ids) f._id = { $in: req.valid.body.ids };
  await Notification.updateMany(f, { $addToSet: { readBy: req.user._id } });
  res.json({ message: 'Marked as read' });
}));

export default router;

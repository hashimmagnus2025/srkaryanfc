import { Router } from 'express';
import { z } from 'zod';
import { requirePerm, can } from '../middleware/permissions.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler, oid, zId } from '../utils/helpers.js';
import { branchFilter, isSuper } from '../utils/scope.js';
import { buildDashboard } from '../services/dashboardService.js';
import { Event } from '../models/index.js';

const router = Router();
router.get('/', requirePerm('dashboard:read'), validate({ query: z.object({ eventId: zId.optional(), days: z.coerce.number().int().min(7).max(90).optional() }).passthrough() }), asyncHandler(async (req, res) => {
  const match = { ...branchFilter(req) };
  const { eventId, days } = req.valid.query;
  if (eventId) {
    const ev = await Event.findOne({ _id: eventId, ...match });
    match.eventId = ev ? oid(eventId) : oid('000000000000000000000000');
  }
  res.json(await buildDashboard({ match, isSuper: isSuper(req), showFinance: can(req.user.role, 'dashboard:finance'), days: days || 30 }));
}));
export default router;

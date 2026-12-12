import { Router } from 'express';
import { z } from 'zod';
import { can } from '../middleware/permissions.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/helpers.js';
import { forbidden, notFound } from '../utils/ApiError.js';
import { audit } from '../utils/audit.js';
import { Branch } from '../models/index.js';
import { REPORTS, runReport } from '../services/reportService.js';
import { toCsv, toPdf, toXlsx } from '../services/exporters.js';
import { bookingQuerySchema } from '../services/bookingQuery.js';

const router = Router();

router.get('/', (req, res) => {
  res.json({ items: Object.entries(REPORTS).filter(([, d]) => can(req.user.role, d.perm)).map(([type, d]) => ({ type, title: d.title })) });
});

router.get('/:type', validate({ query: bookingQuerySchema.extend({ format: z.enum(['json', 'csv', 'xlsx', 'pdf']).default('json'), method: z.string().max(30).optional(), category: z.string().max(40).optional() }) }), asyncHandler(async (req, res) => {
  const def = REPORTS[req.params.type];
  if (!def) throw notFound('Unknown report');
  if (!can(req.user.role, def.perm)) throw forbidden();
  const q = req.valid.query;
  const report = await runReport(req, req.params.type, q);
  if (q.format === 'json') return res.json(report);

  const scope = req.user.role === 'super_admin' && !q.branchId ? 'All branches' : (await Branch.findById(req.user.role === 'super_admin' ? q.branchId : req.user.branchId))?.name || 'Branch';
  const stamp = new Date().toISOString().slice(0, 10);
  const file = `${req.params.type}-${stamp}`;
  await audit(req, { action: 'export', entity: 'Report', entityId: req.params.type, summary: `Exported ${def.title} as ${q.format.toUpperCase()}` });
  if (q.format === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${file}.csv"`);
    return res.send(toCsv(report));
  }
  if (q.format === 'xlsx') {
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${file}.xlsx"`);
    return res.send(await toXlsx(report, { scope }));
  }
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${file}.pdf"`);
  res.send(await toPdf(report, { scope }));
}));

export default router;

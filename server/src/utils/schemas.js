import { z } from 'zod';
import { normalizeMobile } from './phone.js';

export const zMobile = z.string().trim().transform((v, ctx) => {
  const m = normalizeMobile(v);
  if (!m) { ctx.addIssue({ code: 'custom', message: 'Enter a valid 10-digit mobile number' }); return z.NEVER; }
  return m;
});
export const zOptMobile = z.preprocess((v) => (v === '' || v == null ? undefined : v), zMobile.optional());
export const zPassword = z.string().min(8, 'Password must be at least 8 characters').max(100)
  .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), 'Password must contain letters and numbers');
export const zEmail = z.string().trim().toLowerCase().email().max(120);
// Optional date (empty string / null => undefined)
export const zOptDate = z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.date().optional());
export const emptyToUndef = (s) => z.preprocess((v) => (v === '' || v === null ? undefined : v), s);

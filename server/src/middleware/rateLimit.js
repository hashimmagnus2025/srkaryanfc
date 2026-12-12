import { rateLimit } from 'express-rate-limit';
const make = (windowMs, limit, message) =>
  rateLimit({ windowMs, limit, standardHeaders: 'draft-7', legacyHeaders: false, message: { message }, skip: () => process.env.NODE_ENV === 'test' && !process.env.TEST_RATE_LIMIT });
export const apiLimiter = make(60_000, 600, 'Too many requests, slow down.');
export const authLimiter = make(15 * 60_000, 30, 'Too many attempts, try again in a few minutes.');
export const publicLimiter = make(10 * 60_000, 20, 'Too many registration attempts, try again later.');
export const publicReadLimiter = make(60_000, 120, 'Too many requests, slow down.');

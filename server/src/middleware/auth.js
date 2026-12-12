import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { User, Branch } from '../models/index.js';
import { unauthorized, forbidden } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/helpers.js';

export const COOKIE = 'srk_token';

export const signToken = (user) =>
  jwt.sign({ sub: String(user._id), tv: user.tokenVersion }, config.JWT_SECRET, { expiresIn: config.JWT_EXPIRES_IN });

export const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: config.COOKIE_SECURE,
  path: '/',
});

export const authenticate = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization;
  const token = req.cookies?.[COOKIE] || (header?.startsWith('Bearer ') ? header.slice(7) : null);
  if (!token) throw unauthorized();
  let payload;
  try { payload = jwt.verify(token, config.JWT_SECRET); } catch { throw unauthorized('Session expired, please log in again'); }
  const user = await User.findById(payload.sub);
  if (!user || !user.active || user.tokenVersion !== payload.tv) throw unauthorized('Session expired, please log in again');
  if (user.role !== 'super_admin') {
    if (!user.branchId) throw forbidden('Your account is not assigned to a branch');
    const branch = await Branch.findById(user.branchId).select('active');
    if (!branch || !branch.active) throw forbidden('Your branch is inactive');
  }
  req.user = user;
  next();
});

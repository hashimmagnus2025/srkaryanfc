import { forbidden } from '../utils/ApiError.js';

const S = 'super_admin', B = 'branch_admin', E = 'event_manager', F = 'finance_manager';
const ALL = [S, B, E, F];

/** Single source of truth for authorization. resource:action -> roles */
export const PERMISSIONS = {
  'dashboard:read': ALL,
  'dashboard:finance': [S, B, F],
  'branch:read': ALL,
  'branch:create': [S],
  'branch:update': [S, B], // branch admins may only update their own branch (enforced in route)
  'branch:delete': [S],
  'user:read': [S, B],
  'user:write': [S, B],
  'event:read': ALL,
  'event:write': [S, B, E],
  'package:read': ALL,
  'package:write': [S, B, E],
  'member:read': ALL,
  'member:write': [S, B, E],
  'booking:read': ALL,
  'booking:write': [S, B, E],
  'payment:read': [S, B, F],
  'payment:write': [S, B, F],
  'expense:read': [S, B, F],
  'expense:write': [S, B, F],
  'inventory:read': ALL,
  'inventory:write': [S, B, E],
  'vendor:read': ALL,
  'vendor:write': [S, B, E, F],
  'report:ops': [S, B, E, F],
  'report:finance': [S, B, F],
  'audit:read': [S, B],
  'notification:read': ALL,
  'notification:send': [S, B, E, F],
  'settings:write': [S, B],
};

export const can = (role, perm) => !!PERMISSIONS[perm]?.includes(role);
export const permissionsFor = (role) => Object.keys(PERMISSIONS).filter((p) => can(role, p));

export const requirePerm = (...perms) => (req, _res, next) => {
  if (perms.some((p) => can(req.user.role, p))) return next();
  next(forbidden());
};

/** Roles a user of `role` is allowed to create/edit */
export const assignableRoles = (role) =>
  role === S ? [S, B, E, F] : role === B ? [E, F] : [];

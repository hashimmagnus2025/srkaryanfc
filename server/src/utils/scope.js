import { badRequest, notFound } from './ApiError.js';
import { oid, isOid } from './helpers.js';
import { Branch } from '../models/index.js';

export const isSuper = (req) => req.user.role === 'super_admin';

/** Filter for LIST/aggregate reads. Non-super users are pinned to their branch no matter what they send. */
export function branchFilter(req) {
  if (!isSuper(req)) return { branchId: oid(req.user.branchId) };
  const b = req.query.branchId;
  if (b === undefined || b === '' || b === 'all') return {};
  if (!isOid(b)) throw badRequest('Invalid branchId');
  return { branchId: oid(b) };
}

/** Filter for loading a single document by id: super admin can open any branch, others only their own. */
export const docScope = (req) => (isSuper(req) ? {} : { branchId: req.user.branchId });

/** Load one document by id inside the caller's branch scope, or 404. */
export async function loadScoped(Model, id, req, label = 'Record', select) {
  if (!isOid(String(id))) throw notFound(`${label} not found`);
  const q = Model.findOne({ _id: id, ...docScope(req) });
  if (select) q.select(select);
  const doc = await q;
  if (!doc) throw notFound(`${label} not found`);
  return doc;
}

/** Branch for a create operation. Non-super users can only write into their own branch. */
export async function writeBranch(req, requested) {
  let id;
  if (isSuper(req)) {
    id = requested;
    if (!id) throw badRequest('branchId is required');
  } else {
    if (requested && String(requested) !== String(req.user.branchId)) throw notFound('Branch not found');
    id = req.user.branchId;
  }
  const branch = await Branch.findById(id);
  if (!branch) throw notFound('Branch not found');
  return branch;
}

/** A referenced doc (event/package/vendor/...) must exist and belong to `branchId`. */
export async function loadInBranch(Model, id, branchId, label = 'Record') {
  if (!id || !isOid(String(id))) throw badRequest(`${label} is required`);
  const doc = await Model.findOne({ _id: id, branchId });
  if (!doc) throw badRequest(`${label} not found in this branch`);
  return doc;
}

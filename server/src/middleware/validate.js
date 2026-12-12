import { ZodError } from 'zod';
import { badRequest } from '../utils/ApiError.js';

/** validate({ body, query, params }) – parsed output is stored on req.valid.{body,query,params} */
export const validate = (schemas) => (req, _res, next) => {
  try {
    req.valid = req.valid || {};
    for (const key of ['params', 'query', 'body']) {
      if (schemas[key]) req.valid[key] = schemas[key].parse(req[key] ?? {});
    }
    next();
  } catch (e) {
    if (e instanceof ZodError) {
      const details = e.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
      return next(badRequest(details.map((d) => (d.field ? `${d.field}: ${d.message}` : d.message)).join('; '), details));
    }
    next(e);
  }
};

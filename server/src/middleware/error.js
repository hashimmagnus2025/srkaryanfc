import multer from 'multer';
import { ApiError } from '../utils/ApiError.js';
import { isProd } from '../config.js';

export const notFoundHandler = (req, _res, next) => next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));

// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, req, res, _next) => {
  if (err instanceof ApiError) return res.status(err.status).json({ message: err.message, details: err.details });
  if (err instanceof multer.MulterError) return res.status(400).json({ message: err.code === 'LIMIT_FILE_SIZE' ? 'File is too large' : err.message });
  if (err?.code === 11000) return res.status(409).json({ message: 'A record with the same unique value already exists', details: err.keyValue });
  if (err?.name === 'ValidationError') return res.status(400).json({ message: err.message });
  if (err?.name === 'CastError') return res.status(400).json({ message: `Invalid ${err.path}` });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ message: 'Malformed JSON body' });
  if (err?.type === 'entity.too.large') return res.status(413).json({ message: 'Request body too large' });
  if (process.env.NODE_ENV !== 'test') console.error(`[error] ${req.method} ${req.originalUrl}`, err);
  res.status(500).json({ message: isProd ? 'Something went wrong' : err.message });
};

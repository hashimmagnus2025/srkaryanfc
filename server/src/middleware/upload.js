import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { config } from '../config.js';
import { badRequest } from '../utils/ApiError.js';

export const UPLOAD_ROOT = path.resolve(config.UPLOAD_DIR);
export const PUBLIC_DIR = path.join(UPLOAD_ROOT, 'public');
export const PRIVATE_DIR = path.join(UPLOAD_ROOT, 'private');
for (const d of [PUBLIC_DIR, PRIVATE_DIR]) fs.mkdirSync(d, { recursive: true });

const IMAGE = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const RECEIPT = { ...IMAGE, 'application/pdf': '.pdf' };

const make = (dir, allowed) =>
  multer({
    storage: multer.diskStorage({
      destination: dir,
      filename: (_req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + allowed[file.mimetype]),
    }),
    limits: { fileSize: config.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, cb) =>
      allowed[file.mimetype] ? cb(null, true) : cb(badRequest('Unsupported file type')),
  });

export const uploadPublicImage = make(PUBLIC_DIR, IMAGE).single('file');
export const uploadReceipt = make(PRIVATE_DIR, RECEIPT).single('receipt');

/** Remove a stored file safely (ignores missing files, never leaves its directory) */
export const removeFile = (dir, name) => {
  if (!name) return;
  const p = path.join(dir, path.basename(name));
  fs.promises.unlink(p).catch(() => {});
};

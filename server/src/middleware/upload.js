import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { config } from '../config.js';
import { badRequest } from '../utils/ApiError.js';

// Use UPLOAD_DIR when it is writable; otherwise (e.g. no persistent disk attached) fall back to a temp folder
// instead of crashing. Files in the fallback are lost on restart.
function resolveRoot() {
  const wanted = path.resolve(config.UPLOAD_DIR);
  try {
    fs.mkdirSync(path.join(wanted, 'public'), { recursive: true });
    fs.mkdirSync(path.join(wanted, 'private'), { recursive: true });
    return wanted;
  } catch (e) {
    const fallback = path.join(os.tmpdir(), 'srk-uploads');
    console.warn(`[uploads] Cannot write to ${wanted} (${e.code}). Using temporary ${fallback} – uploaded files will NOT survive restarts. Attach a persistent disk or fix UPLOAD_DIR.`);
    return fallback;
  }
}
export const UPLOAD_ROOT = resolveRoot();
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

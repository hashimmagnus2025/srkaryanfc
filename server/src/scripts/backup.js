// Wraps mongodump. Usage: npm run backup   (needs MongoDB Database Tools installed)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

const dir = path.resolve(process.env.BACKUP_DIR || './backups');
const keep = Number(process.env.BACKUP_KEEP || 14);
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, `srk-${new Date().toISOString().replace(/[:.]/g, '-')}.archive.gz`);
const r = spawnSync('mongodump', [`--uri=${config.MONGODB_URI}`, `--archive=${file}`, '--gzip'], { stdio: 'inherit' });
if (r.error || r.status !== 0) { console.error('mongodump failed. Install MongoDB Database Tools and check MONGODB_URI.'); process.exit(1); }
const all = fs.readdirSync(dir).filter((f) => f.endsWith('.archive.gz')).sort();
for (const old of all.slice(0, Math.max(0, all.length - keep))) fs.unlinkSync(path.join(dir, old));
console.log(`Backup written: ${file}  (keeping last ${keep}). Remember to back up ${path.resolve(config.UPLOAD_DIR)} as well.`);

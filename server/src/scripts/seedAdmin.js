// Creates the first Super Admin from env (SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD). Safe for production; idempotent.
import bcrypt from 'bcryptjs';
import '../config.js';
import { connectDb, disconnectDb } from '../db.js';
import { User } from '../models/index.js';
import { zEmail, zPassword } from '../utils/schemas.js';

const email = zEmail.safeParse(process.env.SEED_ADMIN_EMAIL);
const password = zPassword.safeParse(process.env.SEED_ADMIN_PASSWORD);
if (!email.success || !password.success) {
  console.error('Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD (min 8 chars, letters + numbers) in server/.env');
  process.exit(1);
}
await connectDb();
if (await User.exists({ email: email.data })) console.log('Super admin already exists – nothing to do.');
else {
  await User.create({ name: process.env.SEED_ADMIN_NAME || 'Super Admin', email: email.data, passwordHash: await bcrypt.hash(password.data, 12), role: 'super_admin' });
  console.log(`Super admin created: ${email.data}`);
}
await disconnectDb();

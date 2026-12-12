import bcrypt from 'bcryptjs';
import { User } from './models/index.js';
import { zEmail, zPassword } from './utils/schemas.js';

/**
 * First-run convenience: if NO super admin exists yet and SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD are set,
 * create one. Does nothing once any super admin exists, so it can never reset or overwrite an account.
 * After the first login, remove SEED_ADMIN_PASSWORD from the environment.
 */
export async function bootstrapAdmin() {
  const { SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD, SEED_ADMIN_NAME } = process.env;
  if (!SEED_ADMIN_EMAIL || !SEED_ADMIN_PASSWORD) return;
  if (await User.exists({ role: 'super_admin' })) return;
  const email = zEmail.safeParse(SEED_ADMIN_EMAIL), password = zPassword.safeParse(SEED_ADMIN_PASSWORD);
  if (!email.success || !password.success) {
    console.error('[bootstrap] SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD invalid (password needs 8+ chars with letters and numbers). No admin created.');
    return;
  }
  await User.create({ name: SEED_ADMIN_NAME || 'Super Admin', email: email.data, passwordHash: await bcrypt.hash(password.data, 12), role: 'super_admin' });
  console.log(`[bootstrap] Super admin created: ${email.data}. Remove SEED_ADMIN_PASSWORD from the environment now.`);
}

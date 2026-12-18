import { User, AuditLog } from '../models/index.js';
import { z } from 'zod';

export const accountEmail = z.string().trim().email().max(254).toLowerCase();
export const accountPassword = z.string().min(8).refine(s => s.trim().length >= 8 && Buffer.byteLength(s) <= 72, 'Use at least 8 characters and at most 72 bytes.');

export async function ensureAdmin() {
  await User.init();
  const admins = await User.find({ role: 'admin' }).select('isActive isDemoAccount email').lean();
  if (admins.length > 1 || admins.some(a => !a.isActive || a.isDemoAccount)) {
    throw new Error('The database must have one active, non-demo administrator. Review existing administrator accounts.');
  }
  if (admins.length) return admins[0];
  let email = process.env.ADMIN_EMAIL;
  let password = process.env.ADMIN_PASSWORD;
  if (!email && !password && process.stdin.isTTY && process.env.NODE_ENV !== 'production') {
    const { createInterface } = await import('node:readline/promises');
    const { Writable } = await import('node:stream');
    let hidden = false;
    const output = new Writable({ write(data, encoding, callback) {
      if (!hidden) process.stdout.write(data, encoding);
      callback();
    } });
    const cli = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
    try {
      email = await cli.question('First setup — administrator email: ');
      process.stdout.write('New administrator password (12+ characters, hidden): ');
      hidden = true;
      password = await cli.question('');
      process.stdout.write('\nConfirm password: ');
      const confirm = await cli.question('');
      process.stdout.write('\n');
      if (password !== confirm) throw new Error('Passwords do not match. Restart setup.');
    } finally { cli.close(); }
  }
  const parsed = accountEmail.safeParse(email);
  if (!parsed.success || !accountPassword.safeParse(password).success || password.trim().length < 12) {
    throw new Error('First launch requires ADMIN_EMAIL and ADMIN_PASSWORD (12+ characters, up to 72 bytes) or an interactive terminal.');
  }
  const user = await User.create({ name: 'Administrator', role: 'admin', email: parsed.data,
    passwordHash: await User.hashPassword(password), isDemoAccount: false });
  delete process.env.ADMIN_PASSWORD;
  await AuditLog.create({ actorId: user._id, actorEmail: user.email, actorRole: 'admin', action: 'SYSTEM_INITIALIZED', resourceType: 'System' });
  return user;
}

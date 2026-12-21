import { getModels } from './db.js';
import { hashPassword, validatePasswordStrength, verifyPassword } from './auth.js';

export async function ensureAdminAccount() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;

  if (!email && !password) {
    console.warn('Admin account is not configured. Set ADMIN_EMAIL and ADMIN_PASSWORD to enable it.');
    return;
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('ADMIN_EMAIL must be a valid email address.');
  }

  const passwordError = validatePasswordStrength(password);
  if (passwordError || password.length < 16) {
    throw new Error('ADMIN_PASSWORD must be at least 16 characters and contain letters and numbers.');
  }

  const { User } = getModels();
  const existing = await User.findOne({ email }).lean();
  if (existing?.role === 'admin' && existing.accountStatus === 'active') {
    const passwordMatches = await verifyPassword(password, existing.passwordHash);
    const nextName = process.env.ADMIN_NAME?.trim() || 'Administrator';
    const updates = {};
    if (!passwordMatches) updates.passwordHash = await hashPassword(password);
    if (existing.name !== nextName) updates.name = nextName;
    if (Object.keys(updates).length > 0) {
      await User.updateOne({ _id: existing._id }, { $set: updates });
    }
    return;
  }

  const passwordHash = await hashPassword(password);

  if (existing) {
    await User.updateOne(
      { _id: existing._id },
      {
        $set: {
          name: process.env.ADMIN_NAME?.trim() || 'Administrator',
          passwordHash,
          emailVerified: true,
          accountStatus: 'active',
          role: 'admin',
        },
      }
    );
    return;
  }

  await User.create({
    name: process.env.ADMIN_NAME?.trim() || 'Administrator',
    email,
    passwordHash,
    emailVerified: true,
    accountStatus: 'active',
    role: 'admin',
    preferences: {
      inAppAlerts: false,
      emailAlerts: false,
      pushAlerts: false,
      timezone: 'UTC',
      language: 'en',
      theme: 'light',
    },
  });
}

import express from 'express';
import { randomBytes } from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';
import { User } from '../models/index.js';
import { authenticate, signToken, setMediaCookie } from '../middleware/auth.js';
import { accountEmail, accountPassword } from '../config/bootstrap.js';
import { recordAudit } from '../services/auditService.js';
import { getSocketIO } from '../services/notificationService.js';
import { sendGoogleLoginEmail } from '../services/emailService.js';

import passwordReset from './passwordReset.js';

const router = express.Router();
router.use(passwordReset);
const profile = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(30).optional(),
  city: z.string().trim().min(1).max(80).optional(),
  preferredLanguage: z.enum(['en', 'hi', 'te']).optional()
});
const registration = profile.extend({ email: accountEmail, password: accountPassword });
const loginFields = z.object({ email: accountEmail, password: z.string().min(1).max(100).refine(p => Buffer.byteLength(p) <= 72) });
const throttle = rateLimit({ windowMs: 15 * 60_000, max: 20, skipSuccessfulRequests: true,
  standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Try again later.' } });
const googleAuthSchema = z.object({
  credential: z.string().trim().min(10).max(4096),
  preferredLanguage: z.enum(['en', 'hi', 'te']).optional(),
});
const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(100).refine(p => Buffer.byteLength(p) <= 72),
  newPassword: accountPassword,
});
const googleClient = new OAuth2Client();

function publicUser({ _id, name, email, phone, city, role, departmentId, wardId, preferredLanguage, avatarUrl, authProvider, mustChangePassword }) {
  return {
    id: _id,
    name,
    email,
    phone,
    city,
    role,
    departmentId,
    wardId,
    preferredLanguage,
    avatarUrl: avatarUrl || '',
    authProvider: authProvider || 'local',
    mustChangePassword: Boolean(mustChangePassword),
  };
}
function grant(res, user, status = 200, extra = {}) {
  const token = signToken(user);
  setMediaCookie(res, token);
  return res.status(status).json({ token, user: publicUser(user), ...extra });
}
router.post('/register', throttle, async (req, res, next) => {
  try {
    const parsed = registration.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
    const { password, ...fields } = parsed.data;
    if (await User.exists({ email: fields.email })) return res.status(409).json({ error: 'This email is already registered.' });
    const user = await User.create({ ...fields, passwordHash: await User.hashPassword(password), role: 'citizen' });
    await recordAudit({ actor: user, action: 'USER_REGISTERED', resourceType: 'User', resourceId: user._id, ipAddress: req.ip });
    grant(res, user, 201);
  } catch (err) { next(err); }
});

function login(portal) {
  return async (req, res, next) => {
    try {
      const data = loginFields.safeParse(req.body);
      if (!data.success) return res.status(400).json({ error: 'Enter an email address and password.' });
      const user = await User.findOne({ email: data.data.email, isDemoAccount: { $ne: true } })
        .select('+passwordHash').populate('departmentId', 'name code').populate('wardId', 'name city district');
      const match = user?.passwordHash && await user.comparePassword(data.data.password);
      if (!match || !user.isActive || user.role !== portal) {
        await recordAudit({ action: 'SIGN_IN_DENIED', resourceType: 'Account', details: { portal }, ipAddress: req.ip });
        return res.status(match ? 403 : 401).json({ error: 'Invalid credentials or sign-in portal.' });
      }
      user.lastLoginAt = new Date();
      await user.save();
      await recordAudit({ actor: user, action: 'USER_LOGIN', resourceType: 'User', resourceId: user._id, ipAddress: req.ip });
      grant(res, user);
    } catch (err) { next(err); }
  };
}
router.get('/google-config', (_req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || '';
  res.json({ enabled: Boolean(clientId), clientId });
});

router.post('/google', throttle, async (req, res, next) => {
  try {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || '';
    if (!clientId) {
      return res.status(503).json({ error: 'Google Sign-In is not configured.' });
    }
    const parsed = googleAuthSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid Google credential is required.' });
    }

    let payload;
    try {
      const ticket = await googleClient.verifyIdToken({
        idToken: parsed.data.credential,
        audience: clientId,
      });
      payload = ticket.getPayload();
    } catch {
      await recordAudit({ action: 'SIGN_IN_DENIED', resourceType: 'Account', details: { portal: 'citizen', provider: 'google', reason: 'invalid_token' }, ipAddress: req.ip });
      return res.status(401).json({ error: 'Google Sign-In verification failed.' });
    }

    const parsedEmail = accountEmail.safeParse(payload?.email);
    const googleSub = typeof payload?.sub === 'string' ? payload.sub.trim() : '';
    if (!parsedEmail.success || !googleSub || payload?.email_verified !== true) {
      return res.status(401).json({ error: 'A verified Google email address is required.' });
    }

    const email = parsedEmail.data;
    let user = await User.findOne({ email });
    const firstLogin = !user?.googleSub;

    const loginAt = new Date();
    let statusCode = 200;
    if (user) {
      if (user.role !== 'citizen') {
        await recordAudit({ action: 'SIGN_IN_DENIED', resourceType: 'Account', details: { portal: 'citizen', provider: 'google', reason: 'non_citizen_role' }, ipAddress: req.ip });
        return res.status(403).json({ error: 'Google Sign-In is available for citizens only.' });
      }
      if (!user.isActive || user.isDemoAccount) {
        await recordAudit({ action: 'SIGN_IN_DENIED', resourceType: 'Account', details: { portal: 'citizen', provider: 'google', reason: 'inactive' }, ipAddress: req.ip });
        return res.status(403).json({ error: 'Invalid credentials or inactive account.' });
      }
      // Bind the first verified identity once, even for concurrent sign-ins.
      user = await User.findOneAndUpdate({
        _id: user._id, email, role: 'citizen', isActive: true, isDemoAccount: { $ne: true },
        $or: [{ googleSub }, { googleSub: '' }, { googleSub: null }],
      }, { $set: {
        googleSub, lastLoginAt: loginAt,
        ...(!user.avatarUrl && payload.picture ? { avatarUrl: String(payload.picture).slice(0, 500) } : {}),
      } }, { new: true }).populate('departmentId', 'name code').populate('wardId', 'name city district');
      if (!user) return res.status(401).json({ error: 'Google Sign-In verification failed.' });
      await recordAudit({ actor: user, action: 'USER_LOGIN', resourceType: 'User', resourceId: user._id, details: { provider: 'google' }, ipAddress: req.ip });
    } else {
      const displayName = String(payload.name || email.split('@')[0] || 'Citizen').trim().slice(0, 120);
      const placeholderPassword = randomBytes(32).toString('hex');
      user = await User.create({
        name: displayName.length >= 2 ? displayName : `${displayName} Citizen`,
        email,
        passwordHash: await User.hashPassword(placeholderPassword),
        role: 'citizen',
        authProvider: 'google',
        googleSub,
        avatarUrl: String(payload.picture || '').slice(0, 500),
        preferredLanguage: parsed.data.preferredLanguage || 'en',
        isVerified: true,
        lastLoginAt: loginAt,
      });
      statusCode = 201;
      await recordAudit({ actor: user, action: 'USER_REGISTERED', resourceType: 'User', resourceId: user._id, details: { provider: 'google' }, ipAddress: req.ip });
    }

    // Send right away, but a slow mail provider must not keep the account locked
    // on the sign-in screen. Fast providers still return their delivery receipt.
    let timer;
    const delivery = sendGoogleLoginEmail({ user, loginAt, firstLogin });
    const pending = new Promise(resolve => {
      timer = setTimeout(() => resolve({ pending: true }), 100);
    });
    const emailNotification = await Promise.race([delivery, pending]).finally(() => clearTimeout(timer));
    return grant(res, user, statusCode, { emailNotification });
  } catch (err) {
    next(err);
  }
});

router.post('/login', throttle, login('citizen'));
for (const role of ['citizen', 'officer', 'worker', 'admin']) router.post('/login/' + role, throttle, login(role));
router.get('/me', authenticate, (req, res) => {
  setMediaCookie(res, req.sessionToken);
  res.json({ user: publicUser(req.user) });
});
router.post('/change-password', authenticate, async (req, res, next) => {
  try {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Use at least 8 characters and at most 72 bytes.' });
    }
    const { currentPassword, newPassword } = parsed.data;
    if (currentPassword === newPassword) {
      return res.status(400).json({ error: 'New password must be different from your current password.' });
    }
    const user = await User.findById(req.user._id)
      .select('+passwordHash')
      .populate('departmentId', 'name code')
      .populate('wardId', 'name city district');
    if (!user || !user.isActive || !user.passwordHash || !(await user.comparePassword(currentPassword))) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }
    user.passwordHash = await User.hashPassword(newPassword);
    user.mustChangePassword = false;
    user.passwordChangedAt = new Date();
    user.sessionVersion = (user.sessionVersion ?? 0) + 1;
    await user.save();
    getSocketIO()?.in('user:' + user._id).disconnectSockets(true);
    await recordAudit({ actor: user, action: 'USER_PASSWORD_CHANGED', resourceType: 'User', resourceId: user._id, ipAddress: req.ip });
    grant(res, user);
  } catch (err) {
    next(err);
  }
});
router.post('/logout', authenticate, async (req, res, next) => {
  try {
    await User.updateOne({ _id: req.user._id }, { $inc: { sessionVersion: 1 } });
    getSocketIO()?.in('user:' + req.user._id).disconnectSockets(true);
    setMediaCookie(res, null);
    await recordAudit({ actor: req.user, action: 'USER_LOGOUT', resourceType: 'User', resourceId: req.user._id });
    res.sendStatus(204);
  } catch (err) { next(err); }
});
router.put('/profile', authenticate, async (req, res, next) => {
  try {
    const data = profile.partial().safeParse(req.body);
    if (!data.success) return res.status(400).json({ error: 'Check your profile details.' });
    Object.assign(req.user, data.data);
    await req.user.save();
    await recordAudit({ actor: req.user, action: 'PROFILE_UPDATED', resourceType: 'User', resourceId: req.user._id });
    res.json({ user: publicUser(req.user) });
  } catch (err) { next(err); }
});
export default router;

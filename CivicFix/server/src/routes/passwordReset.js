import express from 'express';
import { createHmac, randomBytes, randomInt } from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { accountEmail, accountPassword } from '../config/bootstrap.js';
import { getJwtSecret, setMediaCookie } from '../middleware/auth.js';
import { User } from '../models/index.js';
import { recordAudit } from '../services/auditService.js';
import { emailConfigured, sendPasswordResetEmail } from '../services/emailService.js';
import { getSocketIO } from '../services/notificationService.js';

const router = express.Router();
const codeMinutes = 10;
const resendSeconds = 60;
const maxAttempts = 5;
const verifySchema = z.object({ email: accountEmail, otp: z.string().regex(/^\d{6}$/) });
const resetSchema = z.object({
  email: accountEmail, resetToken: z.string().regex(/^[a-f0-9]{64}$/), newPassword: accountPassword,
});
const limiter = (max, options = {}) => rateLimit({
  windowMs: 15 * 60_000, max, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many attempts. Try again later.' }, ...options,
});
const checkLimit = limiter(30);
const citizen = email => ({ email, role: 'citizen', isActive: true, isDemoAccount: { $ne: true } });

// A keyed digest keeps the six-digit code private even if the database is read.
function digest(purpose, email, value) {
  return createHmac('sha256', getJwtSecret())
    .update(JSON.stringify(['civicfix-password-reset', purpose, email, value])).digest('hex');
}

function validateEmail(req, res, next) {
  const parsed = accountEmail.safeParse(req.body?.email);
  if (!parsed.success) return res.status(400).json({ error: 'Enter a valid email address.' });
  req.resetEmail = parsed.data;
  next();
}

router.post('/forgot-password', limiter(15), validateEmail,
  limiter(5, { keyGenerator: req => req.resetEmail }), async (req, res, next) => {
    try {
      if (!emailConfigured()) {
        return res.status(503).json({ error: 'Password reset email is temporarily unavailable.' });
      }
      const email = req.resetEmail;
      const now = new Date();
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      const codeHash = digest('otp', email, code);
      const user = await User.findOneAndUpdate({
        ...citizen(email),
        $or: [
          { 'passwordReset.requestedAt': { $exists: false } },
          { 'passwordReset.requestedAt': { $lte: new Date(now.getTime() - resendSeconds * 1000) } },
        ],
      }, {
        $set: { passwordReset: {
          requestedAt: now, expiresAt: new Date(now.getTime() + codeMinutes * 60_000),
          codeHash, attempts: 0,
        } },
      }, { timestamps: false }).select('_id');

      // Respond identically before provider latency can reveal which addresses are registered.
      res.status(202).json({
        message: 'If this email belongs to an active citizen account, a reset code will be sent.',
        resendSeconds,
      });
      if (!user) return;
      try {
        const result = await sendPasswordResetEmail({ email, code, minutes: codeMinutes });
        if (result.sent) return;
      } catch {
        // Provider exceptions may include message contents. Do not log them.
      }
      console.warn('[Email] Password reset email could not be delivered.');
      await User.updateOne({ _id: user._id, 'passwordReset.codeHash': codeHash,
        'passwordReset.requestedAt': now }, { $unset: { passwordReset: 1 } }, { timestamps: false });
    } catch (err) {
      if (res.headersSent) return console.warn('[Auth] Could not revoke an undelivered reset code.');
      next(err);
    }
  });

router.post('/verify-reset-otp', checkLimit, async (req, res, next) => {
  try {
    const invalid = () => res.status(400).json({ error: 'Invalid or expired reset code.' });
    const parsed = verifySchema.safeParse(req.body);
    if (!parsed.success) return invalid();
    const { email, otp } = parsed.data;
    // Reserve each attempt atomically, including parallel requests.
    const user = await User.findOneAndUpdate({
      ...citizen(email), 'passwordReset.codeHash': { $exists: true },
      'passwordReset.expiresAt': { $gt: new Date() },
      'passwordReset.attempts': { $lt: maxAttempts },
    }, { $inc: { 'passwordReset.attempts': 1 } }, { timestamps: false }).select('+passwordReset');
    if (!user) return invalid();

    const resetToken = randomBytes(32).toString('hex');
    const verified = await User.updateOne({
      ...citizen(email), _id: user._id,
      'passwordReset.requestedAt': user.passwordReset.requestedAt,
      'passwordReset.codeHash': digest('otp', email, otp),
      'passwordReset.expiresAt': { $gt: new Date() },
    }, {
      $unset: { 'passwordReset.codeHash': 1 },
      $set: { 'passwordReset.tokenHash': digest('grant', email, resetToken),
        'passwordReset.expiresAt': new Date(Date.now() + 5 * 60_000) },
    }, { timestamps: false });
    if (!verified.modifiedCount) return invalid();
    res.json({ resetToken });
  } catch (err) { next(err); }
});

router.post('/reset-password', checkLimit, async (req, res, next) => {
  try {
    const parsed = resetSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Check your reset details and password.' });
    const { email, resetToken, newPassword } = parsed.data;
    const grant = { ...citizen(email), 'passwordReset.tokenHash': digest('grant', email, resetToken) };
    const invalid = () => res.status(400).json({ error: 'Invalid or expired password reset.' });
    if (!await User.exists({ ...grant, 'passwordReset.expiresAt': { $gt: new Date() } })) return invalid();

    // Recheck after bcrypt. Only one submission can consume the grant and revoke old sessions.
    const passwordHash = await User.hashPassword(newPassword);
    const user = await User.findOneAndUpdate({
      ...grant, 'passwordReset.expiresAt': { $gt: new Date() },
    }, {
      $set: { passwordHash, mustChangePassword: false, passwordChangedAt: new Date() },
      $unset: { passwordReset: 1 },
      $inc: { sessionVersion: 1 },
    }, { new: true });
    if (!user) return invalid();
    getSocketIO()?.in('user:' + user._id).disconnectSockets(true);
    setMediaCookie(res, null);
    await recordAudit({ actor: user, action: 'USER_PASSWORD_RESET', resourceType: 'User',
      resourceId: user._id, ipAddress: req.ip });
    res.sendStatus(204);
  } catch (err) { next(err); }
});

export default router;

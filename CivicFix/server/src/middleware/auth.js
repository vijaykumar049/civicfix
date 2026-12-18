import jwt from 'jsonwebtoken';
import { randomBytes } from 'node:crypto';
import { User } from '../models/index.js';

const ephemeral = randomBytes(48).toString('hex');
export function getJwtSecret() {
  const secret = process.env.JWT_SECRET?.trim();
  if (secret && secret.length >= 48 && !/replace_with|change_in_production/i.test(secret)) return secret;
  if (process.env.NODE_ENV === 'production') throw new Error('Set JWT_SECRET to at least 48 random characters.');
  return ephemeral;
}

export function signToken(user) {
  return jwt.sign({ sub: String(user._id), role: user.role, version: user.sessionVersion ?? 0 },
    getJwtSecret(), { algorithm: 'HS256', expiresIn: process.env.JWT_EXPIRES_IN || '12h' });
}

export async function resolveSession(token) {
  if (!token) return null;
  const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
  const user = await User.findOne({ _id: decoded.sub, isActive: true, isDemoAccount: { $ne: true },
    passwordHash: { $type: 'string', $ne: '' } })
    .populate('departmentId', 'name code').populate('wardId', 'name city district');
  if (!user || user.role !== decoded.role || decoded.version !== user.sessionVersion) return null;
  return { user, expiresAt: decoded.exp * 1000 };
}

export function setMediaCookie(res, token) {
  const options = { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: '/uploads' };
  if (token) res.cookie('cfx_media', token, options);
  else res.clearCookie('cfx_media', options);
}

export async function authenticate(req, res, next) {
  if (req.user) return next();
  const header = req.get('authorization') || '';
  const media = req.baseUrl === '/uploads' && req.headers.cookie?.match(/(?:^|;\s*)cfx_media=([^;]+)/)?.[1];
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : media;
  try {
    const session = await resolveSession(token);
    if (session) {
      req.user = session.user;
      req.sessionToken = token;
      return next();
    }
  } catch { /* Fail closed on invalid signatures, expiry or unavailable account. */ }
  return res.status(401).json({ error: 'Please sign in with an active account.' });
}

export const optionalAuthenticate = authenticate;

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    if (req.user.mustChangePassword) {
      return res.status(403).json({
        error: 'You must change your temporary password before accessing this workspace.',
        code: 'PASSWORD_CHANGE_REQUIRED',
      });
    }
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'This account cannot access that workspace.' });
    next();
  };
}

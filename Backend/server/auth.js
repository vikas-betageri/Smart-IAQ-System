import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
let warnedMissingSecret = false;
function getJwtSecret() {
  const configured = process.env.JWT_SECRET?.trim();
  if (configured && configured.length >= 16) return configured;
  // In serverless environments where cold starts spin up separate instances, derive a deterministic
  // fallback from MONGODB_URI so tokens issued by one instance remain valid on another.
  const dbUri = process.env.MONGODB_URI?.trim();
  if (dbUri) {
    if (!warnedMissingSecret) {
      warnedMissingSecret = true;
      console.warn('JWT_SECRET is missing or shorter than 16 chars; using deterministic fallback derived from MONGODB_URI.');
    }
    return crypto.createHmac('sha256', 'smartiaq-jwt-fallback-v1').update(dbUri).digest('hex');
  }
  return EPHEMERAL_FALLBACK_SECRET;
}

export const REFRESH_COOKIE_NAME = 'smartiaq_refresh';

export function hashPassword(password) {
  return bcrypt.hash(password, 10);
}

export function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

export function hashToken(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex');
}

export function validatePasswordStrength(password) {
  if (typeof password !== 'string' || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include at least one letter and one number.';
  }
  return null;
}

export function signAccessToken(user) {
  return jwt.sign(
    { sub: String(user._id), email: user.email, type: 'access' },
    getJwtSecret(),
    { expiresIn: '1d' }
  );
}

export function signRefreshToken(user) {
  return jwt.sign(
    { sub: String(user._id), type: 'refresh' },
    getJwtSecret(),
    { expiresIn: '30d' }
  );
}

export function verifyToken(token) {
  return jwt.verify(token, getJwtSecret());
}

export function setRefreshCookie(res, token) {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/api/v1/auth',
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
}

export function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/api/v1/auth',
  });
}

export function parseCookies(cookieHeader = '') {
  const result = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) result[key] = decodeURIComponent(val);
  }
  return result;
}

export function verifySameOriginForCookieRoute(req) {
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (origin && host) {
    try {
      const parsed = new URL(origin);
      if (parsed.host === host) return true;
    } catch {
      return false;
    }
  }
  return req.headers['x-requested-with'] === 'SmartIAQ';
}

// Simple sliding-window in-memory rate limiter
const rateBuckets = new Map();
export function createRateLimiter({ windowMs, max, keyPrefix }) {
  return (req, res, next) => {
    const ip = req.ip || req.headers['x-forwarded-for'] || 'unknown';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const entries = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (entries.length >= max) {
      const retryAfterSec = Math.ceil((entries[0] + windowMs - now) / 1000);
      res.setHeader('Retry-After', String(Math.max(1, retryAfterSec)));
      return res.status(429).json({
        error: 'rate_limited',
        message: 'Too many requests. Please wait a moment and try again.',
        retryAfterSeconds: Math.max(1, retryAfterSec),
      });
    }
    entries.push(now);
    rateBuckets.set(key, entries);
    next();
  };
}

export function requireAuth(ModelsGetter) {
  return async (req, res, next) => {
    try {
      const authHeader = req.headers.authorization || '';
      if (!authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'unauthorized', message: 'Authentication required.' });
      }
      const token = authHeader.slice(7).trim();
      const payload = verifyToken(token);
      if (payload.type !== 'access') {
        return res.status(401).json({ error: 'unauthorized', message: 'Invalid session token.' });
      }
      const { User } = ModelsGetter();
      const user = await User.findById(payload.sub);
      if (!user || ['deleted', 'pending_approval', 'rejected'].includes(user.accountStatus)) {
        return res.status(401).json({ error: 'unauthorized', message: 'Account is not active or awaiting admin approval.' });
      }
      req.user = user;
      next();
    } catch {
      return res.status(401).json({ error: 'unauthorized', message: 'Session expired or invalid. Please sign in again.' });
    }
  };
}

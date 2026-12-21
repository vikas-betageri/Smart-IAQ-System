import * as webpush from 'web-push';
import net from 'net';
import { getModels } from './db.js';

let cachedKeys = null;
let vapidConfigured = false;

export function initVapidKeys() {
  if (cachedKeys) return cachedKeys;

  const envPub = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPriv = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:alerts@smartiaq.local';

  if (envPub && envPriv) {
    cachedKeys = { publicKey: envPub, privateKey: envPriv, subject };
  } else {
    // Ephemeral in-memory fallback for preview/dev when env keys are not provisioned; never persisted to disk
    const generated = webpush.generateVAPIDKeys();
    cachedKeys = {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
      subject,
    };
  }

  try {
    webpush.setVapidDetails(cachedKeys.subject, cachedKeys.publicKey, cachedKeys.privateKey);
    vapidConfigured = true;
  } catch (err) {
    console.error('Failed to configure VAPID details:', err.message);
    vapidConfigured = false;
  }

  return cachedKeys;
}

export function getVapidPublicKey() {
  const keys = initVapidKeys();
  return keys.publicKey;
}

export function isPushConfigured() {
  initVapidKeys();
  return vapidConfigured;
}

function isPrivateOrLocalIp(ip) {
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    return false;
  }
  if (version === 6) {
    const normalized = ip.toLowerCase();
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (normalized.startsWith('fe80:')) return true;
    if (normalized.startsWith('::ffff:')) {
      return isPrivateOrLocalIp(normalized.slice(7));
    }
    return false;
  }
  return false;
}

function isBlockedHostname(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  if (net.isIP(host)) {
    return isPrivateOrLocalIp(host);
  }
  return false;
}

export function validatePushSubscription(sub) {
  if (!sub || typeof sub !== 'object') {
    return { valid: false, message: 'Push subscription object is required.' };
  }

  const endpoint = typeof sub.endpoint === 'string' ? sub.endpoint.trim() : '';
  if (!endpoint || endpoint.length > 2048) {
    return { valid: false, message: 'Valid push endpoint URL is required.' };
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(endpoint);
  } catch {
    return { valid: false, message: 'Push endpoint must be a valid URL.' };
  }

  if (parsedUrl.protocol !== 'https:') {
    return { valid: false, message: 'Push endpoint must use HTTPS.' };
  }

  if (isBlockedHostname(parsedUrl.hostname)) {
    return { valid: false, message: 'Push endpoint hostname is not permitted.' };
  }

  const keys = sub.keys;
  if (!keys || typeof keys !== 'object') {
    return { valid: false, message: 'Push subscription encryption keys are required.' };
  }

  const p256dh = typeof keys.p256dh === 'string' ? keys.p256dh.trim() : '';
  const auth = typeof keys.auth === 'string' ? keys.auth.trim() : '';
  const b64UrlPattern = /^[A-Za-z0-9\-_]+=*$/;

  if (p256dh.length < 32 || p256dh.length > 256 || !b64UrlPattern.test(p256dh)) {
    return { valid: false, message: 'Invalid p256dh subscription key.' };
  }
  if (auth.length < 16 || auth.length > 128 || !b64UrlPattern.test(auth)) {
    return { valid: false, message: 'Invalid auth subscription key.' };
  }

  return {
    valid: true,
    subscription: {
      endpoint,
      expirationTime: typeof sub.expirationTime === 'number' ? sub.expirationTime : null,
      keys: { p256dh, auth },
    },
  };
}

export async function sendPushToUser(userId, payload) {
  initVapidKeys();
  if (!vapidConfigured) {
    return { delivered: 0, failed: 0, total: 0, status: 'skipped_vapid_unconfigured' };
  }

  const { PushSubscription } = getModels();
  const subs = await PushSubscription.find({ userId: String(userId) }).lean();
  if (!subs || subs.length === 0) {
    return { delivered: 0, failed: 0, total: 0, status: 'no_registered_devices' };
  }

  const bodyStr = JSON.stringify({
    title: payload.title || 'Smart IAQ Air Alert',
    body: payload.body || 'An air quality threshold was exceeded on your monitor.',
    tag: payload.tag || 'smart-iaq-alert',
    url: payload.url || '/?view=alerts',
    severity: payload.severity || 'elevated',
    alertId: payload.alertId || null,
    deviceId: payload.deviceId || null,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
  });

  let delivered = 0;
  let failed = 0;

  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          expirationTime: sub.expirationTime ?? null,
          keys: sub.keys,
        },
        bodyStr,
        { TTL: 3600 }
      );
      delivered += 1;
    } catch (err) {
      const code = err?.statusCode;
      if (code === 404 || code === 410) {
        await PushSubscription.deleteOne({ _id: sub._id }).catch(() => {});
      } else {
        failed += 1;
      }
    }
  }

  const status = delivered > 0 ? 'delivered' : 'delivery_failed';
  return { delivered, failed, total: subs.length, status };
}

export async function sendPushTest(userId, userName = '') {
  return sendPushToUser(userId, {
    title: 'Smart IAQ Mobile Alerts Active',
    body: `${userName ? `${userName}, y` : 'Y'}our phone is ready to receive indoor air quality warnings and recovery steps.`,
    tag: 'smart-iaq-test',
    url: '/?view=alerts',
    severity: 'elevated',
  });
}

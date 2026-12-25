import express from 'express';
import crypto from 'crypto';
import {
  DEFAULT_ALERT_RULES,
  FRESHNESS_RULES,
  HARDWARE_MODELS,
  METRIC_DEFINITIONS,
  REPORTING_INTERVAL_SECONDS,
  computeFreshness,
  evaluateMetricStatus,
  maskDeviceId,
} from '../config.js';
import { getDatabaseName, getDbEngine, getModels } from '../db.js';
import {
  REFRESH_COOKIE_NAME,
  clearRefreshCookie,
  createRateLimiter,
  hashPassword,
  hashToken,
  parseCookies,
  requireAuth,
  setRefreshCookie,
  signAccessToken,
  signRefreshToken,
  validatePasswordStrength,
  verifyPassword,
  verifySameOriginForCookieRoute,
  verifyToken,
} from '../auth.js';
import { evaluateAlertsForReading } from '../alertsEngine.js';
import { getVapidPublicKey, isPushConfigured, sendPushTest, validatePushSubscription } from '../push.js';
import { getCheckoutExpiry } from '../orders.js';

function sanitizeUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role || 'customer',
    accountStatus: user.accountStatus || 'active',
    emailVerified: Boolean(user.emailVerified),
    preferences: {
      inAppAlerts: user.preferences?.inAppAlerts !== false,
      emailAlerts: Boolean(user.preferences?.emailAlerts),
      pushAlerts: Boolean(user.preferences?.pushAlerts),
      smsAlerts: Boolean(user.preferences?.smsAlerts),
      phoneNumber: user.preferences?.phoneNumber || '',
      timezone: user.preferences?.timezone || 'UTC',
      language: user.preferences?.language || 'en',
      theme: user.preferences?.theme || 'light',
    },
    createdAt: user.createdAt,
  };
}

function formatDevice(device) {
  const modelInfo = HARDWARE_MODELS[device.model] || HARDWARE_MODELS['IAQ-Mini-v1'];
  const freshness = computeFreshness(device);
  const isLive = freshness === 'online' || freshness === 'stale';
  const summary = device.lastReadingSummary || null;

  // Build explicit per-metric status without fabricating zeros when offline or missing (PRD §18, §27, §39)
  let metrics = null;
  if (summary && freshness !== 'pending_first_reading') {
    const vocKey = device.vocMode === 'voc' ? 'voc' : 'vocIndex';
    const pmVal = typeof summary.pm25 === 'number' ? summary.pm25 : null;
    const vocVal = typeof summary[vocKey] === 'number' ? summary[vocKey] : null;
    const co2Val = typeof summary.co2 === 'number' ? summary.co2 : null;

    metrics = {
      pm25: {
        key: 'pm25',
        label: METRIC_DEFINITIONS.pm25.label,
        value: pmVal,
        unit: METRIC_DEFINITIONS.pm25.unit,
        precision: METRIC_DEFINITIONS.pm25.precision,
        status: freshness === 'offline' ? 'Unknown' : evaluateMetricStatus('pm25', pmVal, summary.isSuspect),
      },
      voc: {
        key: vocKey,
        label: METRIC_DEFINITIONS[vocKey].label,
        value: vocVal,
        unit: METRIC_DEFINITIONS[vocKey].unit,
        precision: METRIC_DEFINITIONS[vocKey].precision,
        status: freshness === 'offline' ? 'Unknown' : evaluateMetricStatus(vocKey, vocVal, summary.isSuspect),
      },
      co2: {
        key: 'co2',
        label: METRIC_DEFINITIONS.co2.label,
        value: co2Val,
        unit: METRIC_DEFINITIONS.co2.unit,
        precision: METRIC_DEFINITIONS.co2.precision,
        status: freshness === 'offline' ? 'Unknown' : evaluateMetricStatus('co2', co2Val, summary.isSuspect),
      },
    };
  }

  return {
    deviceId: device.deviceId,
    serialMasked: device.serialMasked || maskDeviceId(device.deviceId),
    friendlyName: device.friendlyName,
    model: device.model,
    modelLabel: modelInfo.label,
    capabilities: device.capabilities || modelInfo.supportedMetrics,
    vocMode: device.vocMode || modelInfo.vocField,
    vocUnit: modelInfo.vocUnit,
    vocLabel: modelInfo.vocLabel,
    status: device.status,
    freshness,
    isLive,
    lastSeenAt: device.lastSeenAt,
    firmware: modelInfo.providesFirmware ? device.firmware : null,
    signalStrength: modelInfo.providesSignal ? device.signalStrength : null,
    batteryLevel: modelInfo.providesBattery ? device.batteryLevel : null,
    metrics,
    alertRules: {
      ...DEFAULT_ALERT_RULES,
      ...(device.alertRules || {}),
    },
    createdAt: device.createdAt,
  };
}

function isPlainString(val) {
  return typeof val === 'string' && val.trim().length > 0;
}

export function createApiRouter() {
  const router = express.Router();
  const authMiddleware = requireAuth(getModels);
  const requireAdmin = (req, res, next) => {
    if (req.user?.role !== 'admin') {
      return res.status(403).json({ error: 'forbidden', message: 'Administrator access required.' });
    }
    next();
  };

  const authLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 30, keyPrefix: 'auth' });
  const pairLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 20, keyPrefix: 'pair' });
  const ingestLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 120, keyPrefix: 'ingest' });
  const pushLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 30, keyPrefix: 'push' });

  // --- Health & Metadata ---
  router.get('/health', (req, res) => {
    res.json({
      status: 'ok',
      service: 'smart-iaq-api',
      dbEngine: getDbEngine(),
      database: getDatabaseName(),
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/config', (req, res) => {
    res.json({
      reportingIntervalSeconds: REPORTING_INTERVAL_SECONDS,
      freshnessRules: FRESHNESS_RULES,
      metrics: METRIC_DEFINITIONS,
      models: HARDWARE_MODELS,
      defaultAlertRules: DEFAULT_ALERT_RULES,
      emailProviderConfigured: Boolean(process.env.RESEND_API_KEY && process.env.ALERT_FROM_EMAIL),
      smsProviderConfigured: Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_NUMBER),
      pushAlertsConfigured: isPushConfigured(),
    });
  });

  // Single-request bootstrap for the Admin Dashboard (avoids parallel serverless cold starts)
  router.get('/admin/bootstrap', authMiddleware, requireAdmin, async (req, res) => {
    try {
      const { User, Device, Reading, Alert, Order, SupportTicket, Feedback } = getModels();
      const customerQuery = { accountStatus: { $ne: 'deleted' }, role: { $ne: 'admin' } };

      const [
        users,
        devices,
        readingsCount,
        activeAlertsCount,
        ordersCount,
        openTicketsCount,
        recentReadings,
        feedbackItems,
        tickets,
      ] = await Promise.all([
        User.find({ accountStatus: { $ne: 'deleted' } }).sort({ createdAt: -1 }).limit(500).lean(),
        Device.find({}).sort({ createdAt: -1 }).limit(500).lean(),
        Reading.countDocuments(),
        Alert.countDocuments({ state: { $in: ['active', 'acknowledged'] } }),
        Order.countDocuments(),
        SupportTicket.countDocuments({ status: 'open' }),
        Reading.find({}).sort({ timestamp: -1 }).limit(10).lean(),
        Feedback.find({}).sort({ createdAt: -1 }).limit(200).lean(),
        SupportTicket.find({}).sort({ createdAt: -1 }).limit(100).lean(),
      ]);

      const readingCounts = Object.fromEntries(
        await Promise.all(
          devices.map(async (d) => [d.deviceId, await Reading.countDocuments({ deviceId: d.deviceId })])
        )
      );

      const userMap = Object.fromEntries(
        users.map((u) => [String(u._id), { id: String(u._id), name: u.name, email: u.email }])
      );
      const deviceCountByOwner = {};
      for (const dev of devices) {
        if (dev.ownerUserId) {
          deviceCountByOwner[dev.ownerUserId] = (deviceCountByOwner[dev.ownerUserId] || 0) + 1;
        }
      }
      const deviceNames = Object.fromEntries(devices.map((d) => [d.deviceId, d.friendlyName]));

      const customers = users.filter((u) => u.role !== 'admin');
      const pendingUsers = users.filter((u) => u.accountStatus === 'pending_approval');
      const newFeedbackCount = feedbackItems.filter((f) => f.status === 'new').length;

      res.json({
        overview: {
          stats: {
            customers: customers.length,
            pendingUsers: pendingUsers.length,
            devices: devices.length,
            pairedDevices: devices.filter((d) => d.pairingStatus === 'paired').length,
            readings: readingsCount,
            activeAlerts: activeAlertsCount,
            orders: ordersCount,
            openTickets: openTicketsCount,
            feedbackCount: feedbackItems.length,
            newFeedback: newFeedbackCount,
          },
          pendingCustomers: pendingUsers.slice(0, 20).map((u) => ({
            id: String(u._id),
            name: u.name,
            email: u.email,
            accountStatus: u.accountStatus || 'pending_approval',
            createdAt: u.createdAt,
          })),
          recentCustomers: customers.slice(0, 8).map((u) => ({
            id: String(u._id),
            name: u.name,
            email: u.email,
            role: u.role || 'customer',
            accountStatus: u.accountStatus || 'active',
            createdAt: u.createdAt,
          })),
          recentFeedback: feedbackItems.slice(0, 6).map((item) => ({
            id: String(item._id),
            rating: item.rating,
            category: item.category,
            message: item.message,
            status: item.status,
            createdAt: item.createdAt,
            customer: userMap[item.userId] || null,
          })),
          recentTickets: tickets.slice(0, 6).map((ticket) => ({
            id: String(ticket._id),
            subject: ticket.subject,
            status: ticket.status,
            createdAt: ticket.createdAt,
            customer: userMap[ticket.userId] || null,
          })),
          recentReadings: recentReadings.map((reading) => ({
            deviceId: reading.deviceId,
            deviceName: deviceNames[reading.deviceId] || maskDeviceId(reading.deviceId),
            timestamp: reading.timestamp,
            pm25: reading.pm25,
            voc: reading.voc ?? reading.vocIndex,
            co2: reading.co2,
          })),
        },
        users: users.map((u) => ({
          ...sanitizeUser(u),
          deviceCount: deviceCountByOwner[String(u._id)] || 0,
        })),
        devices: devices.map((device) => ({
          ...formatDevice(device),
          serialNumber: device.deviceId,
          ownerUserId: device.ownerUserId,
          owner: device.ownerUserId ? userMap[device.ownerUserId] || null : null,
          pairingStatus: device.pairingStatus,
          readingCount: readingCounts[device.deviceId] || 0,
        })),
        feedback: feedbackItems.map((item) => ({
          ...item,
          id: String(item._id),
          customer: userMap[item.userId] || null,
        })),
        tickets: tickets.map((ticket) => ({
          ...ticket,
          customer: userMap[ticket.userId] || null,
        })),
      });
    } catch (err) {
      console.error('Admin bootstrap error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not load admin dashboard.' });
    }
  });

  router.get('/admin/overview', authMiddleware, requireAdmin, async (req, res) => {
    try {
      const { User, Device, Reading, Alert, Order, SupportTicket, Feedback } = getModels();
      const customerQuery = { accountStatus: { $ne: 'deleted' }, role: { $ne: 'admin' } };
      const [
        customers,
        pendingUsers,
        devices,
        pairedDevices,
        readings,
        activeAlerts,
        recentCustomers,
        pendingCustomers,
        recentReadings,
        orders,
        openTickets,
        feedbackCount,
        newFeedback,
        recentFeedback,
        recentTickets,
      ] = await Promise.all([
        User.countDocuments(customerQuery),
        User.countDocuments({ accountStatus: 'pending_approval' }),
        Device.countDocuments(),
        Device.countDocuments({ pairingStatus: 'paired' }),
        Reading.countDocuments(),
        Alert.countDocuments({ state: { $in: ['active', 'acknowledged'] } }),
        User.find(customerQuery).sort({ createdAt: -1 }).limit(8).lean(),
        User.find({ accountStatus: 'pending_approval' }).sort({ createdAt: -1 }).limit(20).lean(),
        Reading.find({}).sort({ timestamp: -1 }).limit(10).lean(),
        Order.countDocuments(),
        SupportTicket.countDocuments({ status: 'open' }),
        Feedback.countDocuments(),
        Feedback.countDocuments({ status: 'new' }),
        Feedback.find({}).sort({ createdAt: -1 }).limit(6).lean(),
        SupportTicket.find({}).sort({ createdAt: -1 }).limit(6).lean(),
      ]);

      const readingDeviceIds = [...new Set(recentReadings.map((reading) => reading.deviceId))];
      const refUserIds = [
        ...new Set([
          ...recentFeedback.map((f) => f.userId),
          ...recentTickets.map((t) => t.userId),
        ]),
      ];
      const [readingDevices, refUsers] = await Promise.all([
        readingDeviceIds.length ? Device.find({ deviceId: { $in: readingDeviceIds } }).lean() : Promise.resolve([]),
        refUserIds.length ? User.find({ _id: { $in: refUserIds } }).lean() : Promise.resolve([]),
      ]);
      const deviceNames = Object.fromEntries(readingDevices.map((device) => [device.deviceId, device.friendlyName]));
      const userMap = Object.fromEntries(refUsers.map((u) => [String(u._id), { name: u.name, email: u.email }]));

      res.json({
        stats: {
          customers,
          pendingUsers,
          devices,
          pairedDevices,
          readings,
          activeAlerts,
          orders,
          openTickets,
          feedbackCount,
          newFeedback,
        },
        pendingCustomers: pendingCustomers.map((user) => ({
          id: String(user._id),
          name: user.name,
          email: user.email,
          accountStatus: user.accountStatus || 'pending_approval',
          createdAt: user.createdAt,
        })),
        recentCustomers: recentCustomers.map((user) => ({
          id: String(user._id),
          name: user.name,
          email: user.email,
          role: user.role || 'customer',
          accountStatus: user.accountStatus || 'active',
          createdAt: user.createdAt,
        })),
        recentFeedback: recentFeedback.map((item) => ({
          id: String(item._id),
          rating: item.rating,
          category: item.category,
          message: item.message,
          status: item.status,
          createdAt: item.createdAt,
          customer: userMap[item.userId] || null,
        })),
        recentTickets: recentTickets.map((ticket) => ({
          id: String(ticket._id),
          subject: ticket.subject,
          status: ticket.status,
          createdAt: ticket.createdAt,
          customer: userMap[ticket.userId] || null,
        })),
        recentReadings: recentReadings.map((reading) => ({
          deviceId: reading.deviceId,
          deviceName: deviceNames[reading.deviceId] || maskDeviceId(reading.deviceId),
          timestamp: reading.timestamp,
          pm25: reading.pm25,
          voc: reading.voc ?? reading.vocIndex,
          co2: reading.co2,
        })),
      });
    } catch (err) {
      console.error('Admin overview error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not load the admin dashboard.' });
    }
  });

  // --- Authentication Routes (PRD Section 22 & 48) ---
  router.post('/auth/register', authLimiter, async (req, res) => {
    try {
      const { name, email, password, acceptedTerms } = req.body || {};
      if (!isPlainString(name) || name.trim().length < 2) {
        return res.status(400).json({ error: 'validation_error', field: 'name', message: 'Please enter your full name.' });
      }
      if (!isPlainString(email) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        return res.status(400).json({ error: 'validation_error', field: 'email', message: 'Please enter a valid email address.' });
      }
      const pwErr = validatePasswordStrength(password);
      if (pwErr) {
        return res.status(400).json({ error: 'validation_error', field: 'password', message: pwErr });
      }
      if (!acceptedTerms) {
        return res.status(400).json({
          error: 'validation_error',
          field: 'acceptedTerms',
          message: 'Please accept the Privacy Notice and Terms to create an account.',
        });
      }

      const normalizedEmail = email.trim().toLowerCase();
      const { User, OperationalLog } = getModels();
      const existing = await User.findOne({ email: normalizedEmail }).lean();
      if (existing && existing.accountStatus !== 'deleted') {
        return res.status(409).json({
          error: 'email_exists',
          field: 'email',
          message: 'An account with this email already exists. Try signing in or resetting your password.',
        });
      }

      const passwordHash = await hashPassword(password);
      const user = await User.create({
        name: name.trim(),
        email: normalizedEmail,
        passwordHash,
        role: 'customer',
        emailVerified: true,
        accountStatus: 'pending_approval',
        preferences: {
          inAppAlerts: true,
          emailAlerts: false,
          pushAlerts: false,
          smsAlerts: false,
          phoneNumber: '',
          timezone: 'UTC',
        },
      });

      await OperationalLog.create({
        category: 'auth',
        outcome: 'register_pending_approval',
        message: 'New customer registered and awaits admin approval.',
      });

      res.status(202).json({
        pendingApproval: true,
        message: 'Account created! Your account is awaiting administrator approval before you can sign in.',
        user: sanitizeUser(user),
      });
    } catch (err) {
      console.error('Register error:', err);
      res.status(500).json({ error: 'server_error', message: 'Unable to create account right now.' });
    }
  });

  router.post('/auth/login', authLimiter, async (req, res) => {
    try {
      const { email, password } = req.body || {};
      if (!isPlainString(email) || typeof password !== 'string') {
        return res.status(400).json({ error: 'validation_error', message: 'Email and password are required.' });
      }

      const normalizedEmail = email.trim().toLowerCase();
      const { User, OperationalLog } = getModels();
      const user = await User.findOne({ email: normalizedEmail }).lean();

      // Always verify against a constant-time hash even if user missing (prevents timing/enumeration, AT-02)
      const passwordOk = user && user.accountStatus !== 'deleted' && (await verifyPassword(password, user.passwordHash));
      if (!passwordOk) {
        await OperationalLog.create({
          category: 'auth',
          outcome: 'login_failed',
          message: 'Rejected sign-in attempt due to invalid credentials.',
        });
        return res.status(401).json({
          error: 'invalid_credentials',
          message: 'Incorrect email or password.',
        });
      }

      if (user.accountStatus === 'pending_approval') {
        return res.status(403).json({
          error: 'pending_approval',
          message: 'Your account is pending administrator approval. Please try signing in after approval.',
        });
      }
      if (user.accountStatus === 'rejected') {
        return res.status(403).json({
          error: 'account_rejected',
          message: 'Your registration request was not approved by the administrator.',
        });
      }

      await OperationalLog.create({
        category: 'auth',
        outcome: 'login_success',
        message: 'Customer signed in.',
      });

      const accessToken = signAccessToken(user);
      const refreshToken = signRefreshToken(user);
      setRefreshCookie(res, refreshToken);

      res.json({ accessToken, user: sanitizeUser(user) });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'server_error', message: 'Unable to sign in right now.' });
    }
  });

  router.post('/auth/refresh', async (req, res) => {
    if (!verifySameOriginForCookieRoute(req)) {
      return res.status(403).json({ error: 'forbidden', message: 'Invalid request origin.' });
    }
    try {
      const cookies = parseCookies(req.headers.cookie);
      const token = cookies[REFRESH_COOKIE_NAME];
      if (!token) {
        return res.status(401).json({ error: 'no_session', message: 'No active session.' });
      }
      const payload = verifyToken(token);
      if (payload.type !== 'refresh') {
        return res.status(401).json({ error: 'invalid_session', message: 'Invalid refresh token.' });
      }
      const { User } = getModels();
      const user = await User.findById(payload.sub);
      if (!user || ['deleted', 'pending_approval', 'rejected'].includes(user.accountStatus)) {
        clearRefreshCookie(res);
        return res.status(401).json({ error: 'invalid_session', message: 'Account is not active or awaiting approval.' });
      }

      const accessToken = signAccessToken(user);
      const newRefreshToken = signRefreshToken(user);
      setRefreshCookie(res, newRefreshToken);
      res.json({ accessToken, user: sanitizeUser(user) });
    } catch {
      clearRefreshCookie(res);
      res.status(401).json({ error: 'expired_session', message: 'Session expired. Please sign in.' });
    }
  });

  router.post('/auth/logout', (req, res) => {
    clearRefreshCookie(res);
    res.json({ ok: true });
  });

  router.post('/auth/forgot-password', authLimiter, async (req, res) => {
    try {
      const { email } = req.body || {};
      if (!isPlainString(email) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        return res.status(400).json({ error: 'validation_error', message: 'Please enter a valid email address.' });
      }
      const normalizedEmail = email.trim().toLowerCase();
      const { User, PasswordResetToken, OperationalLog } = getModels();
      const user = await User.findOne({ email: normalizedEmail }).lean();

      if (user && user.accountStatus !== 'deleted') {
        const rawToken = crypto.randomBytes(24).toString('hex');
        await PasswordResetToken.create({
          userId: String(user._id),
          tokenHash: hashToken(rawToken),
          expiresAt: new Date(Date.now() + 15 * 60 * 1000),
          usedAt: null,
        });
        await OperationalLog.create({
          category: 'auth',
          outcome: 'password_reset_requested',
          message: 'Single-use password reset token issued (15 min expiry).',
        });
      }

      // Generic response prevents account enumeration (FR-AUTH-007, AT-02)
      res.json({
        ok: true,
        message: 'If an account matches that email address, password reset instructions have been sent.',
      });
    } catch (err) {
      console.error('Forgot password error:', err);
      res.status(500).json({ error: 'server_error', message: 'Unable to process request right now.' });
    }
  });

  router.post('/auth/reset-password', authLimiter, async (req, res) => {
    try {
      const { token, newPassword } = req.body || {};
      if (!isPlainString(token)) {
        return res.status(400).json({ error: 'validation_error', message: 'Reset token is required.' });
      }
      const pwErr = validatePasswordStrength(newPassword);
      if (pwErr) {
        return res.status(400).json({ error: 'validation_error', field: 'newPassword', message: pwErr });
      }

      const { PasswordResetToken, User, OperationalLog } = getModels();
      const record = await PasswordResetToken.findOne({ tokenHash: hashToken(token.trim()) }).lean();
      if (!record || record.usedAt || new Date(record.expiresAt).getTime() < Date.now()) {
        return res.status(400).json({
          error: 'invalid_or_expired_token',
          message: 'This reset link is invalid or has expired. Please request a new reset.',
        });
      }

      const passwordHash = await hashPassword(newPassword);
      await User.updateOne({ _id: record.userId }, { $set: { passwordHash } });
      await PasswordResetToken.updateOne({ _id: record._id }, { $set: { usedAt: new Date() } });
      await OperationalLog.create({
        category: 'auth',
        outcome: 'password_reset_completed',
        message: 'Password reset completed using single-use token.',
      });

      res.json({ ok: true, message: 'Password updated. You can now sign in with your new password.' });
    } catch (err) {
      console.error('Reset password error:', err);
      res.status(500).json({ error: 'server_error', message: 'Unable to reset password right now.' });
    }
  });

  // --- Customer Profile & Preferences (PRD Section 33 & 48) ---
  router.get('/me', authMiddleware, (req, res) => {
    res.json({ user: sanitizeUser(req.user) });
  });

  router.patch('/me', authMiddleware, async (req, res) => {
    try {
      const { name, preferences } = req.body || {};
      const updates = {};

      if (name !== undefined) {
        if (!isPlainString(name) || name.trim().length < 2) {
          return res.status(400).json({ error: 'validation_error', field: 'name', message: 'Display name must be at least 2 characters.' });
        }
        updates.name = name.trim();
      }

      if (preferences && typeof preferences === 'object') {
        const allowedLangs = ['en', 'es', 'fr', 'de', 'hi'];
        const allowedThemes = ['light', 'dark'];
        const phoneNumber = preferences.phoneNumber !== undefined
          ? (typeof preferences.phoneNumber === 'string' ? preferences.phoneNumber.trim() : null)
          : req.user.preferences?.phoneNumber || '';
        if (phoneNumber === null || (phoneNumber && !/^\+[1-9]\d{7,14}$/.test(phoneNumber))) {
          return res.status(400).json({
            error: 'validation_error',
            field: 'phoneNumber',
            message: 'Enter a phone number in international format, such as +14155552671.',
          });
        }
        const smsAlerts = preferences.smsAlerts !== undefined
          ? Boolean(preferences.smsAlerts)
          : Boolean(req.user.preferences?.smsAlerts);
        if (smsAlerts && !phoneNumber) {
          return res.status(400).json({ error: 'validation_error', field: 'phoneNumber', message: 'Add a phone number to enable SMS alerts.' });
        }
        updates.preferences = {
          inAppAlerts: preferences.inAppAlerts !== undefined ? Boolean(preferences.inAppAlerts) : req.user.preferences?.inAppAlerts !== false,
          emailAlerts: preferences.emailAlerts !== undefined ? Boolean(preferences.emailAlerts) : Boolean(req.user.preferences?.emailAlerts),
          pushAlerts: preferences.pushAlerts !== undefined ? Boolean(preferences.pushAlerts) : Boolean(req.user.preferences?.pushAlerts),
          smsAlerts,
          phoneNumber,
          timezone: isPlainString(preferences.timezone) ? preferences.timezone.trim() : req.user.preferences?.timezone || 'UTC',
          language: allowedLangs.includes(preferences.language) ? preferences.language : req.user.preferences?.language || 'en',
          theme: allowedThemes.includes(preferences.theme) ? preferences.theme : req.user.preferences?.theme || 'light',
        };
      }

      const { User } = getModels();
      const updated = await User.findOneAndUpdate({ _id: req.user._id }, { $set: updates });
      res.json({ user: sanitizeUser(updated) });
    } catch (err) {
      console.error('Update profile error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not update profile.' });
    }
  });

  router.patch('/me/password', authMiddleware, async (req, res) => {
    try {
      const { currentPassword, newPassword } = req.body || {};
      if (typeof currentPassword !== 'string') {
        return res.status(400).json({ error: 'validation_error', message: 'Current password is required.' });
      }
      const valid = await verifyPassword(currentPassword, req.user.passwordHash);
      if (!valid) {
        return res.status(400).json({ error: 'incorrect_password', field: 'currentPassword', message: 'Current password is incorrect.' });
      }
      const pwErr = validatePasswordStrength(newPassword);
      if (pwErr) {
        return res.status(400).json({ error: 'validation_error', field: 'newPassword', message: pwErr });
      }

      const { User, OperationalLog } = getModels();
      const passwordHash = await hashPassword(newPassword);
      await User.updateOne({ _id: req.user._id }, { $set: { passwordHash } });
      await OperationalLog.create({
        category: 'auth',
        outcome: 'password_changed',
        message: 'Customer updated account password.',
      });

      res.json({ ok: true, message: 'Password updated successfully.' });
    } catch (err) {
      console.error('Change password error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not update password.' });
    }
  });

  router.post('/me/delete', authMiddleware, async (req, res) => {
    try {
      const { password, confirmText } = req.body || {};
      if (confirmText !== 'DELETE') {
        return res.status(400).json({ error: 'validation_error', message: 'Please type DELETE to confirm account deletion.' });
      }
      if (typeof password !== 'string' || !(await verifyPassword(password, req.user.passwordHash))) {
        return res.status(400).json({ error: 'incorrect_password', message: 'Password confirmation did not match.' });
      }

      const userId = String(req.user._id);
      const { User, Device, Alert, OperationalLog, PushSubscription, Order, SupportTicket } = getModels();

      // Unpair devices owned by this customer (readings retained per retention policy, detached from PII)
      const ownedDevices = await Device.find({ ownerUserId: userId }).lean();
      for (const dev of ownedDevices) {
        await Device.updateOne(
          { deviceId: dev.deviceId },
          { $set: { ownerUserId: null, pairingStatus: 'unpaired', friendlyName: 'Unpaired Monitor' } }
        );
      }

      await PushSubscription.deleteMany({ userId });
      await Alert.deleteMany({ ownerUserId: userId });
      const customerOrders = await Order.find({ userId }).lean();
      for (const order of customerOrders) {
        await Order.updateOne(
          { _id: order._id },
          {
            $set: {
              userId: `deleted-${crypto.randomUUID()}`,
              shippingAddress: {
                fullName: '',
                phone: '',
                addressLine: '',
                city: '',
                state: '',
                postalCode: '',
              },
            },
          }
        );
      }
      await SupportTicket.deleteMany({ userId });
      await User.deleteOne({ _id: req.user._id });
      await OperationalLog.create({
        category: 'account',
        outcome: 'account_deleted',
        message: 'Customer completed account deletion workflow and devices were unpaired.',
      });

      clearRefreshCookie(res);
      res.json({ ok: true, message: 'Your account has been deleted and paired monitors have been released.' });
    } catch (err) {
      console.error('Account delete error:', err);
      res.status(500).json({ error: 'server_error', message: 'Unable to delete account right now.' });
    }
  });

  router.get('/preferences', authMiddleware, (req, res) => {
    res.json({ preferences: sanitizeUser(req.user).preferences });
  });

  router.patch('/preferences', authMiddleware, async (req, res) => {
    try {
      const { inAppAlerts, emailAlerts, pushAlerts, smsAlerts, phoneNumber, timezone, language, theme } = req.body || {};
      const allowedLangs = ['en', 'es', 'fr', 'de', 'hi'];
      const allowedThemes = ['light', 'dark'];
      if (phoneNumber !== undefined && typeof phoneNumber !== 'string') {
        return res.status(400).json({ error: 'validation_error', field: 'phoneNumber', message: 'Phone number must be text.' });
      }
      const nextPhone = phoneNumber !== undefined
        ? phoneNumber.trim()
        : req.user.preferences?.phoneNumber || '';
      const nextSmsAlerts = smsAlerts !== undefined ? Boolean(smsAlerts) : Boolean(req.user.preferences?.smsAlerts);
      if (nextPhone && !/^\+[1-9]\d{7,14}$/.test(nextPhone)) {
        return res.status(400).json({ error: 'validation_error', field: 'phoneNumber', message: 'Enter a phone number in international format, such as +14155552671.' });
      }
      if (nextSmsAlerts && !nextPhone) {
        return res.status(400).json({ error: 'validation_error', field: 'phoneNumber', message: 'Add a phone number to enable SMS alerts.' });
      }
      const nextPrefs = {
        inAppAlerts: inAppAlerts !== undefined ? Boolean(inAppAlerts) : req.user.preferences?.inAppAlerts !== false,
        emailAlerts: emailAlerts !== undefined ? Boolean(emailAlerts) : Boolean(req.user.preferences?.emailAlerts),
        pushAlerts: pushAlerts !== undefined ? Boolean(pushAlerts) : Boolean(req.user.preferences?.pushAlerts),
        smsAlerts: nextSmsAlerts,
        phoneNumber: nextPhone,
        timezone: isPlainString(timezone) ? timezone.trim() : req.user.preferences?.timezone || 'UTC',
        language: allowedLangs.includes(language) ? language : req.user.preferences?.language || 'en',
        theme: allowedThemes.includes(theme) ? theme : req.user.preferences?.theme || 'light',
      };
      const { User } = getModels();
      const updated = await User.findOneAndUpdate({ _id: req.user._id }, { $set: { preferences: nextPrefs } });
      res.json({ preferences: sanitizeUser(updated).preferences });
    } catch (err) {
      console.error('Preferences error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not save preferences.' });
    }
  });

  // --- Mobile & Browser Web Push Subscriptions ---
  router.get('/push/public-key', authMiddleware, (req, res) => {
    res.json({
      configured: isPushConfigured(),
      publicKey: getVapidPublicKey(),
    });
  });

  router.get('/push/status', authMiddleware, async (req, res) => {
    try {
      const { PushSubscription } = getModels();
      const subscriptionsCount = await PushSubscription.countDocuments({ userId: String(req.user._id) });
      res.json({
        configured: isPushConfigured(),
        pushAlertsEnabled: Boolean(req.user.preferences?.pushAlerts),
        subscriptionsCount,
      });
    } catch (err) {
      console.error('Push status error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not check mobile notification status.' });
    }
  });

  router.post('/push/subscribe', authMiddleware, pushLimiter, async (req, res) => {
    try {
      const check = validatePushSubscription(req.body?.subscription);
      if (!check.valid) {
        return res.status(400).json({ error: 'invalid_subscription', message: check.message });
      }

      const userId = String(req.user._id);
      const { PushSubscription, User, OperationalLog } = getModels();
      const userAgent = String(req.headers['user-agent'] || '').slice(0, 180);

      const existing = await PushSubscription.findOne({ endpoint: check.subscription.endpoint }).lean();
      if (existing) {
        await PushSubscription.updateOne(
          { _id: existing._id },
          {
            $set: {
              userId,
              expirationTime: check.subscription.expirationTime,
              keys: check.subscription.keys,
              userAgent,
            },
          }
        );
      } else {
        await PushSubscription.create({
          userId,
          endpoint: check.subscription.endpoint,
          expirationTime: check.subscription.expirationTime,
          keys: check.subscription.keys,
          userAgent,
        });
      }

      const nextPrefs = {
        ...sanitizeUser(req.user).preferences,
        pushAlerts: true,
      };
      await User.updateOne({ _id: req.user._id }, { $set: { preferences: nextPrefs } });

      await OperationalLog.create({
        category: 'push',
        outcome: 'subscribed',
        message: 'Registered mobile push notification endpoint.',
      });

      const subscriptionsCount = await PushSubscription.countDocuments({ userId });
      res.status(201).json({ ok: true, subscriptionsCount, preferences: nextPrefs });
    } catch (err) {
      console.error('Push subscribe error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not register mobile notifications.' });
    }
  });

  router.delete('/push/subscribe', authMiddleware, pushLimiter, async (req, res) => {
    try {
      const userId = String(req.user._id);
      const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
      const { PushSubscription, User } = getModels();

      if (endpoint) {
        await PushSubscription.deleteOne({ userId, endpoint });
      } else {
        await PushSubscription.deleteMany({ userId });
      }

      const subscriptionsCount = await PushSubscription.countDocuments({ userId });
      let preferences = sanitizeUser(req.user).preferences;
      if (subscriptionsCount === 0 || !endpoint) {
        preferences = { ...preferences, pushAlerts: false };
        await User.updateOne({ _id: req.user._id }, { $set: { preferences } });
      }

      res.json({ ok: true, subscriptionsCount, preferences });
    } catch (err) {
      console.error('Push unsubscribe error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not disable mobile notifications.' });
    }
  });

  router.post('/push/test', authMiddleware, pushLimiter, async (req, res) => {
    try {
      const result = await sendPushTest(String(req.user._id), req.user.name);
      res.json(result);
    } catch (err) {
      console.error('Push test error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not send test push notification.' });
    }
  });

  // --- Devices & Pairing (PRD Sections 23, 24, 48) ---
  router.get('/devices', authMiddleware, async (req, res) => {
    try {
      const { Device } = getModels();
      const devices = await Device.find({ ownerUserId: String(req.user._id) }).sort({ createdAt: 1 }).lean();
      res.json({ devices: devices.map(formatDevice) });
    } catch (err) {
      console.error('List devices error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not load devices.' });
    }
  });

  router.post('/devices/pair', authMiddleware, pairLimiter, async (req, res) => {
    try {
      const { pairingCode, serialNumber, friendlyName } = req.body || {};
      if (!isPlainString(pairingCode)) {
        return res.status(400).json({
          error: 'validation_error',
          message: 'Enter the pairing code printed on your monitor card or scan its QR code.',
        });
      }

      const normalizedCode = pairingCode.trim().toUpperCase();
      // Reject attempts to claim by public serial number alone (FR-PAIR-006)
      if (/^IAQ-[A-Z0-9]+-[A-Z0-9]+$/i.test(normalizedCode)) {
        return res.status(400).json({
          error: 'serial_not_allowed',
          message: 'A public serial number cannot pair a device. Please enter the single-use pairing code from the setup card or QR code.',
        });
      }

      const { PairingToken, Device, OperationalLog } = getModels();
      const tokenRecord = await PairingToken.findOne({ codeHash: hashToken(normalizedCode) }).lean();

      if (!tokenRecord) {
        await OperationalLog.create({
          category: 'pairing',
          outcome: 'rejected_invalid_code',
          message: 'Pairing attempt rejected: unrecognized pairing code.',
        });
        return res.status(400).json({
          error: 'invalid_code',
          message: 'Pairing code not recognized. Check the 12-character code (for example, PAIR-XXXX-XXXX) and try again.',
        });
      }

      if (new Date(tokenRecord.expiresAt).getTime() < Date.now()) {
        await OperationalLog.create({
          category: 'pairing',
          outcome: 'rejected_expired_code',
          deviceIdMasked: maskDeviceId(tokenRecord.deviceId),
          message: 'Pairing attempt rejected: pairing code expired.',
        });
        return res.status(400).json({
          error: 'expired_code',
          message: 'This pairing code has expired. Generate a fresh pairing code from the device or setup screen.',
        });
      }

      const device = await Device.findOne({ deviceId: tokenRecord.deviceId }).lean();
      if (!device) {
        return res.status(404).json({ error: 'device_not_found', message: 'Associated monitor could not be found.' });
      }
      if (
        serialNumber !== undefined &&
        (!isPlainString(serialNumber) || device.deviceId.toUpperCase() !== serialNumber.trim().toUpperCase())
      ) {
        return res.status(400).json({
          error: 'serial_mismatch',
          message: 'That serial number does not match the one-time pairing code.',
        });
      }

      const userId = String(req.user._id);

      // Idempotent handling if the same user submits twice
      if (tokenRecord.usedAt && device.ownerUserId === userId) {
        return res.json({ device: formatDevice(device), idempotent: true });
      }

      // Already claimed by another owner: never reveal another owner's details (PRD §17)
      if (tokenRecord.usedAt || (device.pairingStatus === 'paired' && device.ownerUserId && device.ownerUserId !== userId)) {
        await OperationalLog.create({
          category: 'pairing',
          outcome: 'rejected_already_claimed',
          deviceIdMasked: maskDeviceId(device.deviceId),
          message: 'Pairing attempt rejected: device already claimed.',
        });
        return res.status(409).json({
          error: 'already_claimed',
          message: 'This pairing code has already been used or the monitor is paired to another account.',
        });
      }

      const cleanName = isPlainString(friendlyName) ? friendlyName.trim().slice(0, 40) : device.friendlyName;
      await PairingToken.updateOne(
        { _id: tokenRecord._id },
        { $set: { usedAt: new Date(), usedByUserId: userId } }
      );
      const updated = await Device.findOneAndUpdate(
        { deviceId: device.deviceId },
        {
          $set: {
            ownerUserId: userId,
            pairingStatus: 'paired',
            friendlyName: cleanName,
          },
        }
      );

      await OperationalLog.create({
        category: 'pairing',
        outcome: 'success',
        deviceIdMasked: maskDeviceId(device.deviceId),
        message: 'Monitor paired to customer account.',
      });

      res.status(201).json({ device: formatDevice(updated) });
    } catch (err) {
      console.error('Pair device error:', err);
      res.status(500).json({ error: 'server_error', message: 'Unable to pair device right now.' });
    }
  });

  router.get('/devices/:deviceId', authMiddleware, async (req, res) => {
    try {
      const { Device } = getModels();
      const device = await Device.findOne({ deviceId: req.params.deviceId }).lean();
      if (!device || device.ownerUserId !== String(req.user._id)) {
        return res.status(404).json({ error: 'not_found', message: 'Monitor not found on your account.' });
      }
      res.json({ device: formatDevice(device) });
    } catch (err) {
      console.error('Get device error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not load device details.' });
    }
  });

  router.patch('/devices/:deviceId', authMiddleware, async (req, res) => {
    try {
      const { Device } = getModels();
      const device = await Device.findOne({ deviceId: req.params.deviceId }).lean();
      if (!device || device.ownerUserId !== String(req.user._id)) {
        return res.status(404).json({ error: 'not_found', message: 'Monitor not found on your account.' });
      }

      const updates = {};
      const { friendlyName, alertRules } = req.body || {};

      if (friendlyName !== undefined) {
        if (!isPlainString(friendlyName) || friendlyName.trim().length > 40) {
          return res.status(400).json({ error: 'validation_error', message: 'Device name must be 1 to 40 characters.' });
        }
        updates.friendlyName = friendlyName.trim();
      }

      if (alertRules && typeof alertRules === 'object') {
        const nextRules = { ...(device.alertRules || {}) };
        for (const metricKey of Object.keys(alertRules)) {
          const def = METRIC_DEFINITIONS[metricKey];
          if (!def || !(device.capabilities || []).includes(metricKey)) continue;
          const incoming = alertRules[metricKey];
          const prev = nextRules[metricKey] || DEFAULT_ALERT_RULES[metricKey];

          const threshold = incoming.threshold !== undefined ? Number(incoming.threshold) : prev.threshold;
          if (
            Number.isNaN(threshold) ||
            threshold < def.minConfigurableThreshold ||
            threshold > def.maxConfigurableThreshold
          ) {
            return res.status(400).json({
              error: 'threshold_out_of_bounds',
              message: `${def.label} threshold must be between ${def.minConfigurableThreshold} and ${def.maxConfigurableThreshold} ${def.unit}.`,
            });
          }

          const recovery = Math.min(threshold - 1, Math.round(threshold * 0.75));
          nextRules[metricKey] = {
            enabled: incoming.enabled !== undefined ? Boolean(incoming.enabled) : prev.enabled,
            threshold,
            recoveryThreshold: recovery,
            persistenceMinutes: prev.persistenceMinutes || 3,
            recoveryMinutes: prev.recoveryMinutes || 2,
          };
        }
        updates.alertRules = nextRules;
      }

      const updated = await Device.findOneAndUpdate({ deviceId: device.deviceId }, { $set: updates });
      res.json({ device: formatDevice(updated) });
    } catch (err) {
      console.error('Update device error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not update monitor settings.' });
    }
  });

  router.delete('/devices/:deviceId', authMiddleware, async (req, res) => {
    try {
      const { Device, Alert, OperationalLog } = getModels();
      const device = await Device.findOne({ deviceId: req.params.deviceId }).lean();
      if (!device || device.ownerUserId !== String(req.user._id)) {
        return res.status(404).json({ error: 'not_found', message: 'Monitor not found on your account.' });
      }

      // Controlled unpair: retains historical readings per retention policy (FR-DEV-008)
      await Device.updateOne(
        { deviceId: device.deviceId },
        { $set: { ownerUserId: null, pairingStatus: 'unpaired', friendlyName: 'Unpaired Monitor' } }
      );

      // Resolve any open alerts for this unpaired device
      const activeAlerts = await Alert.find({
        deviceId: device.deviceId,
        ownerUserId: String(req.user._id),
        state: { $in: ['active', 'acknowledged'] },
      }).lean();
      for (const a of activeAlerts) {
        await Alert.updateOne({ _id: a._id }, { $set: { state: 'resolved', resolvedAt: new Date() } });
      }

      await OperationalLog.create({
        category: 'pairing',
        outcome: 'unpaired',
        deviceIdMasked: maskDeviceId(device.deviceId),
        message: 'Customer unpaired monitor from account.',
      });

      res.json({ ok: true, message: 'Monitor removed from your account.' });
    } catch (err) {
      console.error('Unpair device error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not remove monitor.' });
    }
  });

  // --- Latest Readings & History (PRD Sections 28, 32, 48) ---
  router.get('/devices/:deviceId/latest', authMiddleware, async (req, res) => {
    try {
      const { Device, Reading } = getModels();
      const device = await Device.findOne({ deviceId: req.params.deviceId }).lean();
      if (!device || device.ownerUserId !== String(req.user._id)) {
        return res.status(404).json({ error: 'not_found', message: 'Monitor not found on your account.' });
      }

      const recentReadings = await Reading.find({ deviceId: device.deviceId, isSuspect: false })
        .sort({ timestamp: -1 })
        .limit(24)
        .lean();

      const formatted = formatDevice(device);
      const sparklines = {
        pm25: [],
        voc: [],
        co2: [],
      };
      const vocKey = device.vocMode === 'voc' ? 'voc' : 'vocIndex';
      for (const r of [...recentReadings].reverse()) {
        if (typeof r.pm25 === 'number') sparklines.pm25.push({ t: r.timestamp, v: r.pm25 });
        if (typeof r[vocKey] === 'number') sparklines.voc.push({ t: r.timestamp, v: r[vocKey] });
        if (typeof r.co2 === 'number') sparklines.co2.push({ t: r.timestamp, v: r.co2 });
      }

      res.json({
        device: formatted,
        sparklines,
        latestReadingTimestamp: recentReadings[0]?.timestamp || null,
      });
    } catch (err) {
      console.error('Latest readings error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not load latest readings.' });
    }
  });

  router.get('/devices/:deviceId/readings', authMiddleware, async (req, res) => {
    try {
      const { Device, Reading } = getModels();
      const device = await Device.findOne({ deviceId: req.params.deviceId }).lean();
      if (!device || device.ownerUserId !== String(req.user._id)) {
        return res.status(404).json({ error: 'not_found', message: 'Monitor not found on your account.' });
      }

      const preset = req.query.range || '24h';
      const allowedPresets = { '24h': 24 * 60 * 60 * 1000, '7d': 7 * 24 * 60 * 60 * 1000, '30d': 30 * 24 * 60 * 60 * 1000 };
      const durationMs = allowedPresets[preset] || allowedPresets['24h'];

      const vocKey = device.vocMode === 'voc' ? 'voc' : 'vocIndex';
      const requestedMetric = req.query.metric || 'pm25';
      const normalizedMetric = requestedMetric === 'voc' || requestedMetric === 'vocIndex' ? vocKey : requestedMetric;

      if (!(device.capabilities || []).includes(normalizedMetric)) {
        return res.status(400).json({ error: 'unsupported_metric', message: 'This monitor does not support the requested parameter.' });
      }

      const now = Date.now();
      const fromDate = req.query.from ? new Date(req.query.from) : new Date(now - durationMs);
      const toDate = req.query.to ? new Date(req.query.to) : new Date(now);

      const raw = await Reading.find({
        deviceId: device.deviceId,
        isSuspect: false,
        timestamp: { $gte: fromDate, $lte: toDate },
      })
        .sort({ timestamp: 1 })
        .limit(600)
        .lean();

      const points = raw
        .filter((r) => typeof r[normalizedMetric] === 'number')
        .map((r) => ({
          timestamp: r.timestamp,
          value: r[normalizedMetric],
        }));

      // Compute min, avg, max only when points exist (FR-HIST-005)
      let summary = null;
      if (points.length > 0) {
        const vals = points.map((p) => p.value);
        const sum = vals.reduce((a, b) => a + b, 0);
        const def = METRIC_DEFINITIONS[normalizedMetric];
        const decimals = def?.precision ?? 1;
        summary = {
          min: Number(Math.min(...vals).toFixed(decimals)),
          avg: Number((sum / vals.length).toFixed(decimals)),
          max: Number(Math.max(...vals).toFixed(decimals)),
          count: vals.length,
        };
      }

      // Detect gaps (> 95 minutes between readings for hourly/minute series) so frontend never interpolates over offline gaps
      let gapCount = 0;
      const gapThresholdMs = preset === '24h' ? 75 * 60 * 1000 : 110 * 60 * 1000;
      for (let i = 1; i < points.length; i++) {
        const delta = new Date(points[i].timestamp).getTime() - new Date(points[i - 1].timestamp).getTime();
        if (delta > gapThresholdMs) gapCount++;
      }

      res.json({
        deviceId: device.deviceId,
        metric: normalizedMetric,
        definition: METRIC_DEFINITIONS[normalizedMetric],
        range: preset,
        gapThresholdMs,
        hasGaps: gapCount > 0,
        gapCount,
        summary,
        points,
      });
    } catch (err) {
      console.error('History readings error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not load reading history.' });
    }
  });

  // --- Alerts & Notifications (PRD Sections 30, 31, 41, 48) ---
  router.get('/alerts', authMiddleware, async (req, res) => {
    try {
      const { Alert, Device } = getModels();
      const alerts = await Alert.find({ ownerUserId: String(req.user._id) }).sort({ openedAt: -1 }).limit(100).lean();
      const devices = await Device.find({ ownerUserId: String(req.user._id) }).lean();
      const nameMap = Object.fromEntries(devices.map((d) => [d.deviceId, d.friendlyName]));

      const enriched = alerts.map((a) => ({
        id: String(a._id),
        deviceId: a.deviceId,
        deviceName: nameMap[a.deviceId] || maskDeviceId(a.deviceId),
        metric: a.metric,
        metricLabel: METRIC_DEFINITIONS[a.metric]?.label || a.metric,
        unit: a.unit,
        threshold: a.threshold,
        recoveryThreshold: a.recoveryThreshold,
        observedValue: a.observedValue,
        peakValue: a.peakValue,
        severity: a.severity,
        state: a.state,
        read: Boolean(a.read),
        openedAt: a.openedAt,
        lastObservedAt: a.lastObservedAt,
        resolvedAt: a.resolvedAt,
        acknowledgedAt: a.acknowledgedAt,
        durationMinutes: a.durationMinutes || 0,
        notificationDelivery: a.notificationDelivery || [],
      }));

      res.json({ alerts: enriched });
    } catch (err) {
      console.error('List alerts error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not load alerts.' });
    }
  });

  router.patch('/alerts/:alertId/read', authMiddleware, async (req, res) => {
    try {
      const { Alert } = getModels();
      const alert = await Alert.findById(req.params.alertId);
      if (!alert || alert.ownerUserId !== String(req.user._id)) {
        return res.status(404).json({ error: 'not_found', message: 'Alert not found.' });
      }
      await Alert.updateOne({ _id: alert._id }, { $set: { read: true } });
      res.json({ ok: true });
    } catch (err) {
      console.error('Mark alert read error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not update alert.' });
    }
  });

  router.patch('/alerts/:alertId/acknowledge', authMiddleware, async (req, res) => {
    try {
      const { Alert } = getModels();
      const alert = await Alert.findById(req.params.alertId);
      if (!alert || alert.ownerUserId !== String(req.user._id)) {
        return res.status(404).json({ error: 'not_found', message: 'Alert not found.' });
      }
      if (alert.state === 'resolved') {
        return res.json({ ok: true, state: 'resolved' });
      }
      await Alert.updateOne(
        { _id: alert._id },
        { $set: { state: 'acknowledged', read: true, acknowledgedAt: new Date() } }
      );
      res.json({ ok: true, state: 'acknowledged' });
    } catch (err) {
      console.error('Acknowledge alert error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not acknowledge alert.' });
    }
  });

  // --- Shared Device Telemetry Ingestion Core (PRD Section 25, 26, 49) ---
  async function ingestTelemetry({ deviceId, body }) {
    const { Device, Reading, OperationalLog } = getModels();
    const device = await Device.findOne({ deviceId }).lean();
    if (!device) {
      return { status: 401, payload: { error: 'invalid_device', message: 'Unknown device.' } };
    }
    if (device.status === 'disabled' || device.pairingStatus !== 'paired') {
      await OperationalLog.create({
        category: 'ingest',
        outcome: 'rejected_unpaired_or_disabled',
        deviceIdMasked: maskDeviceId(deviceId),
        message: 'Telemetry rejected: device is unpaired or disabled.',
      });
      return { status: 403, payload: { error: 'device_unpaired', message: 'Device is not currently paired or is disabled.' } };
    }

    const { schemaVersion, timestamp, pm25, voc, vocUnit, vocIndex, co2, sensorMetadata } = body || {};
    if (schemaVersion !== '1.0') {
      return { status: 400, payload: { error: 'invalid_schema', message: 'Unsupported or missing schemaVersion (expected "1.0").' } };
    }

    const parsedTs = new Date(timestamp);
    if (!timestamp || Number.isNaN(parsedTs.getTime())) {
      return { status: 400, payload: { error: 'invalid_timestamp', message: 'Valid UTC ISO timestamp is required.' } };
    }
    if (parsedTs.getTime() > Date.now() + 15 * 60 * 1000) {
      return { status: 400, payload: { error: 'future_timestamp', message: 'Device timestamp cannot be more than 15 minutes in the future.' } };
    }

    // Validate VOC unit discipline (PRD §26: A VOC index must never be labelled as ppb)
    if (device.vocMode === 'vocIndex' && voc !== undefined && vocUnit === 'ppb') {
      return {
        status: 400,
        payload: { error: 'unit_mismatch', message: 'This monitor reports a VOC index, not concentration in ppb.' },
      };
    }

    const flags = [];
    const checkMetric = (key, rawVal) => {
      if (rawVal === undefined || rawVal === null) return null;
      if (typeof rawVal !== 'number' || Number.isNaN(rawVal)) {
        throw new Error(`Invalid numeric value for ${key}`);
      }
      const def = METRIC_DEFINITIONS[key];
      if (rawVal < def.minValid || rawVal > def.maxValid) {
        flags.push(`${key}_out_of_range`);
      }
      return rawVal;
    };

    let cleanPm25, cleanVoc, cleanVocIndex, cleanCo2;
    try {
      cleanPm25 = checkMetric('pm25', pm25);
      cleanCo2 = checkMetric('co2', co2);
      if (device.vocMode === 'voc') {
        cleanVoc = checkMetric('voc', voc);
        cleanVocIndex = null;
      } else {
        cleanVocIndex = checkMetric('vocIndex', vocIndex);
        cleanVoc = null;
      }
    } catch (err) {
      return { status: 400, payload: { error: 'invalid_payload', message: err.message } };
    }

    if (cleanPm25 === null && cleanCo2 === null && cleanVoc === null && cleanVocIndex === null) {
      return { status: 400, payload: { error: 'empty_reading', message: 'At least one supported air-quality metric is required.' } };
    }

    // Duplicate check (FR-READ-007, AT-06)
    const duplicate = await Reading.findOne({ deviceId, timestamp: parsedTs }).lean();
    if (duplicate) {
      await OperationalLog.create({
        category: 'ingest',
        outcome: 'duplicate_rejected',
        deviceIdMasked: maskDeviceId(deviceId),
        message: 'Duplicate telemetry timestamp ignored.',
      });
      return {
        status: 409,
        payload: { error: 'duplicate_reading', duplicate: true, message: 'Reading for this timestamp has already been recorded.' },
      };
    }

    const isSuspect = flags.length > 0;
    const receivedAt = new Date();

    const reading = await Reading.create({
      deviceId,
      timestamp: parsedTs,
      receivedAt,
      schemaVersion: '1.0',
      pm25: cleanPm25,
      voc: cleanVoc,
      vocUnit: device.vocMode === 'voc' ? 'ppb' : null,
      vocIndex: cleanVocIndex,
      co2: cleanCo2,
      sensorMetadata: sensorMetadata && typeof sensorMetadata === 'object' ? sensorMetadata : null,
      validationFlags: flags,
      isSuspect,
    });

    const deviceUpdate = {
      lastSeenAt: parsedTs,
    };
    if (sensorMetadata?.firmware) deviceUpdate.firmware = String(sensorMetadata.firmware);
    if (typeof sensorMetadata?.signalStrength === 'number') deviceUpdate.signalStrength = sensorMetadata.signalStrength;
    if (typeof sensorMetadata?.batteryLevel === 'number') deviceUpdate.batteryLevel = sensorMetadata.batteryLevel;

    // Only promote valid (non-suspect) readings as current dashboard summary (PRD §26, §52)
    if (!isSuspect) {
      deviceUpdate.lastReadingSummary = {
        timestamp: parsedTs,
        pm25: cleanPm25,
        voc: cleanVoc,
        vocUnit: device.vocMode === 'voc' ? 'ppb' : undefined,
        vocIndex: cleanVocIndex,
        co2: cleanCo2,
      };
    }

    const updatedDevice = await Device.findOneAndUpdate({ deviceId }, { $set: deviceUpdate });

    // Non-blocking alert evaluation (FR-READ-010)
    if (!isSuspect) {
      setImmediate(() => {
        evaluateAlertsForReading(updatedDevice, reading).catch((err) => {
          console.error('Async alert evaluation error:', err);
        });
      });
    } else {
      await OperationalLog.create({
        category: 'ingest',
        outcome: 'accepted_suspect_flagged',
        deviceIdMasked: maskDeviceId(deviceId),
        message: `Reading flagged as suspect (${flags.join(', ')}).`,
      });
    }

    return {
      status: 201,
      payload: {
        accepted: 1,
        flaggedSuspect: isSuspect,
        validationFlags: flags,
        serverTime: receivedAt.toISOString(),
      },
    };
  }

  // Hardware HTTPS Ingestion Endpoint (PRD Section 49)
  router.post('/ingest', ingestLimiter, async (req, res) => {
    try {
      const headerDeviceId = req.headers['x-device-id'];
      const headerDeviceKey = req.headers['x-device-key'];
      if (!isPlainString(headerDeviceId) || !isPlainString(headerDeviceKey)) {
        return res.status(401).json({ error: 'missing_device_credentials', message: 'X-Device-Id and X-Device-Key headers are required.' });
      }

      const { Device, OperationalLog } = getModels();
      const device = await Device.findOne({ deviceId: headerDeviceId.trim() }).lean();
      if (!device || hashToken(headerDeviceKey.trim()) !== device.deviceSecretHash) {
        await OperationalLog.create({
          category: 'ingest',
          outcome: 'rejected_auth',
          deviceIdMasked: maskDeviceId(headerDeviceId.trim()),
          message: 'Telemetry rejected: invalid device credentials.',
        });
        return res.status(401).json({ error: 'invalid_device_credentials', message: 'Invalid device credentials.' });
      }

      if (req.body?.deviceId && req.body.deviceId !== device.deviceId) {
        return res.status(400).json({ error: 'device_id_mismatch', message: 'Body deviceId does not match authenticated X-Device-Id.' });
      }

      const result = await ingestTelemetry({ deviceId: device.deviceId, body: req.body });
      res.status(result.status).json(result.payload);
    } catch (err) {
      console.error('Ingest error:', err);
      res.status(500).json({ error: 'server_error', message: 'Transient ingestion failure.' });
    }
  });

  // --- Authenticated Hardware Simulator & Provisioning Helper (for verifying MVP without physical sensor hardware) ---
  router.post('/sandbox/generate-pairing-code', authMiddleware, async (req, res) => {
    try {
      const model = req.body?.model === 'IAQ-Pro-v1' ? 'IAQ-Pro-v1' : 'IAQ-Mini-v1';
      const modelInfo = HARDWARE_MODELS[model];
      const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
      const deviceId = `${model === 'IAQ-Pro-v1' ? 'IAQ-P1' : 'IAQ-M1'}-${suffix}`;
      const rawCode = `PAIR-${crypto.randomInt(1000, 9999)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      const rawDeviceKey = `devkey_${crypto.randomBytes(16).toString('hex')}`;

      const { Device, PairingToken } = getModels();
      await Device.create({
        deviceId,
        serialMasked: maskDeviceId(deviceId),
        deviceSecretHash: hashToken(rawDeviceKey),
        ownerUserId: null,
        pairingStatus: 'unpaired',
        friendlyName: modelInfo.label,
        model,
        capabilities: modelInfo.supportedMetrics,
        vocMode: modelInfo.vocField,
        status: 'active',
        firmware: model === 'IAQ-Pro-v1' ? '2.1.0' : '1.4.2',
        lastSeenAt: null,
        lastReadingSummary: null,
        alertRules: {
          pm25: DEFAULT_ALERT_RULES.pm25,
          [modelInfo.vocField]: DEFAULT_ALERT_RULES[modelInfo.vocField],
          co2: DEFAULT_ALERT_RULES.co2,
        },
      });

      await PairingToken.create({
        codeHash: hashToken(rawCode),
        displayCodeMasked: `PAIR-••••-${rawCode.slice(-4)}`,
        deviceId,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        usedAt: null,
        usedByUserId: null,
      });

      // Note: device secret key is NOT returned to browser (AT-18); only the single-use pairing code is returned.
      res.status(201).json({
        pairingCode: rawCode,
        serialNumber: deviceId,
        model,
        modelLabel: modelInfo.label,
        expiresInHours: 24,
      });
    } catch (err) {
      console.error('Generate pairing code error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not provision simulated monitor.' });
    }
  });

  router.post('/sandbox/simulate-reading', authMiddleware, async (req, res) => {
    try {
      const { deviceId, scenario } = req.body || {};
      const { Device, Reading } = getModels();
      const device = await Device.findOne({ deviceId }).lean();
      if (!device || device.ownerUserId !== String(req.user._id)) {
        return res.status(404).json({ error: 'not_found', message: 'Monitor not found on your account.' });
      }

      const now = Date.now();
      const vocKey = device.vocMode === 'voc' ? 'voc' : 'vocIndex';

      if (scenario === 'duplicate') {
        const latest = await Reading.findOne({ deviceId }).sort({ timestamp: -1 }).lean();
        if (!latest) {
          return res.status(400).json({ error: 'no_prior_reading', message: 'Send a normal reading first before testing duplicate rejection.' });
        }
        const dupRes = await ingestTelemetry({
          deviceId,
          body: {
            schemaVersion: '1.0',
            deviceId,
            timestamp: new Date(latest.timestamp).toISOString(),
            pm25: latest.pm25,
            [vocKey]: latest[vocKey],
            vocUnit: device.vocMode === 'voc' ? 'ppb' : undefined,
            co2: latest.co2,
          },
        });
        return res.status(dupRes.status).json(dupRes.payload);
      }

      if (scenario === 'sustained_high') {
        // Send two valid readings spaced 3 minutes apart so persistence duration triggers an alert cleanly
        const t1 = new Date(now - 3 * 60 * 1000).toISOString();
        const t2 = new Date(now).toISOString();
        const highVoc = device.vocMode === 'voc' ? 640 : 295;
        await ingestTelemetry({
          deviceId,
          body: {
            schemaVersion: '1.0',
            deviceId,
            timestamp: t1,
            pm25: 44.2,
            [vocKey]: highVoc,
            vocUnit: device.vocMode === 'voc' ? 'ppb' : undefined,
            co2: 1480,
          },
        });
        const r2 = await ingestTelemetry({
          deviceId,
          body: {
            schemaVersion: '1.0',
            deviceId,
            timestamp: t2,
            pm25: 48.6,
            [vocKey]: highVoc + 18,
            vocUnit: device.vocMode === 'voc' ? 'ppb' : undefined,
            co2: 1540,
            sensorMetadata: { firmware: device.firmware || '1.4.2', signalStrength: -50 },
          },
        });
        return res.status(r2.status).json({ ...r2.payload, scenario });
      }

      if (scenario === 'recovery') {
        const t1 = new Date(now - 2 * 60 * 1000).toISOString();
        const t2 = new Date(now).toISOString();
        const normVoc = device.vocMode === 'voc' ? 140 : 95;
        await ingestTelemetry({
          deviceId,
          body: {
            schemaVersion: '1.0',
            deviceId,
            timestamp: t1,
            pm25: 8.5,
            [vocKey]: normVoc,
            vocUnit: device.vocMode === 'voc' ? 'ppb' : undefined,
            co2: 610,
          },
        });
        const r2 = await ingestTelemetry({
          deviceId,
          body: {
            schemaVersion: '1.0',
            deviceId,
            timestamp: t2,
            pm25: 7.2,
            [vocKey]: normVoc - 5,
            vocUnit: device.vocMode === 'voc' ? 'ppb' : undefined,
            co2: 560,
          },
        });
        return res.status(r2.status).json({ ...r2.payload, scenario });
      }

      if (scenario === 'suspect') {
        const resSuspect = await ingestTelemetry({
          deviceId,
          body: {
            schemaVersion: '1.0',
            deviceId,
            timestamp: new Date(now).toISOString(),
            pm25: 2500, // out of hardware range [0..1000]
            [vocKey]: device.vocMode === 'voc' ? 180 : 105,
            vocUnit: device.vocMode === 'voc' ? 'ppb' : undefined,
            co2: 650,
          },
        });
        return res.status(resSuspect.status).json({ ...resSuspect.payload, scenario });
      }

      // Default: normal fresh reading
      const normalVoc = device.vocMode === 'voc' ? Math.round(145 + Math.random() * 45) : Math.round(85 + Math.random() * 35);
      const resNormal = await ingestTelemetry({
        deviceId,
        body: {
          schemaVersion: '1.0',
          deviceId,
          timestamp: new Date(now).toISOString(),
          pm25: Number((6 + Math.random() * 5).toFixed(1)),
          [vocKey]: normalVoc,
          vocUnit: device.vocMode === 'voc' ? 'ppb' : undefined,
          co2: Math.round(560 + Math.random() * 140),
          sensorMetadata: {
            firmware: device.firmware || '1.4.2',
            signalStrength: -53,
            batteryLevel: HARDWARE_MODELS[device.model]?.providesBattery ? 86 : undefined,
          },
        },
      });
      res.status(resNormal.status).json({ ...resNormal.payload, scenario: 'normal' });
    } catch (err) {
      console.error('Simulate reading error:', err);
      res.status(500).json({ error: 'server_error', message: 'Simulation failed.' });
    }
  });

  // --- Minimal Operational Logs (non-PII diagnostic events, PRD §55, US-09) ---
  router.get('/ops/logs', authMiddleware, async (req, res) => {
    try {
      const { OperationalLog } = getModels();
      const logs = await OperationalLog.find({}).sort({ createdAt: -1 }).limit(30).lean();
      res.json({ logs });
    } catch (err) {
      console.error('Ops logs error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not load operational logs.' });
    }
  });

  // --- Storefront, checkout, orders, and customer support ---
  router.get('/store/products', async (req, res) => {
    try {
      const { Product } = getModels();
      const products = await Product.find({ active: true }).sort({ createdAt: 1 }).lean();
      res.json({
        products: products.map(({ _id, slug, name, model, description, price, currency, stock, specs }) => ({
          id: String(_id),
          slug,
          name,
          model,
          description,
          price,
          currency,
          inStock: stock > 0,
          specs,
        })),
      });
    } catch (err) {
      console.error('List products error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not load products.' });
    }
  });

  router.post('/checkout', authMiddleware, async (req, res) => {
    let reservedProduct = null;
    let order = null;
    try {
      const { productSlug, quantity, shippingAddress } = req.body || {};
      const count = Number(quantity);
      const address = shippingAddress || {};
      const requiredAddressFields = ['fullName', 'phone', 'addressLine', 'city', 'state', 'postalCode'];
      if (
        productSlug !== 'smart-iaq-mini' ||
        !Number.isInteger(count) ||
        count < 1 ||
        count > 5 ||
        requiredAddressFields.some((field) => !isPlainString(address[field]) || address[field].trim().length > 160)
      ) {
        return res.status(400).json({
          error: 'validation_error',
          message: 'Enter a valid quantity and complete shipping address.',
        });
      }

      const { Product, Order } = getModels();
      const product = await Product.findOneAndUpdate(
        { slug: productSlug, active: true, stock: { $gte: count } },
        { $inc: { stock: -count } },
        { new: true }
      );
      if (!product) {
        return res.status(409).json({ error: 'out_of_stock', message: 'This monitor is currently out of stock.' });
      }
      reservedProduct = product;

      const orderNumber = `SIAQ-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
      const totalAmount = product.price * count;
      order = await Order.create({
        orderNumber,
        userId: String(req.user._id),
        items: [{ productId: String(product._id), slug: product.slug, name: product.name, quantity: count, unitPrice: product.price }],
        totalAmount,
        currency: product.currency,
        status: 'awaiting_payment',
        paymentStatus: 'pending',
        checkoutExpiresAt: getCheckoutExpiry(),
        shippingAddress: Object.fromEntries(
          requiredAddressFields.map((field) => [field, address[field].trim()])
        ),
      });

      const keyId = process.env.RAZORPAY_KEY_ID?.trim();
      const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
      if (!keyId || !keySecret) {
        await Order.deleteOne({ _id: order._id });
        await Product.updateOne({ slug: product.slug }, { $inc: { stock: count } });
        return res.status(503).json({
          error: 'payment_not_configured',
          message: 'Online checkout is not configured yet. Contact support to complete your purchase.',
        });
      }

      const providerResponse = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: totalAmount * 100,
          currency: product.currency,
          receipt: orderNumber,
          notes: { orderId: String(order._id), orderNumber },
        }),
      });
      const providerOrder = await providerResponse.json();
      if (!providerResponse.ok || !providerOrder?.id) {
        console.error('Razorpay order creation failed with status:', providerResponse.status);
        await Order.deleteOne({ _id: order._id });
        await Product.updateOne({ slug: product.slug }, { $inc: { stock: count } });
        return res.status(502).json({ error: 'payment_provider_error', message: 'Could not start payment. Please try again.' });
      }

      await Order.updateOne(
        { _id: order._id },
        { $set: { paymentProviderOrderId: providerOrder.id } }
      );
      res.status(201).json({
        orderId: String(order._id),
        orderNumber,
        amount: providerOrder.amount,
        currency: providerOrder.currency,
        razorpayOrderId: providerOrder.id,
        razorpayKeyId: keyId,
        customer: { name: req.user.name, email: req.user.email },
      });
    } catch (err) {
      console.error('Checkout error:', err);
      if (order) await getModels().Order.deleteOne({ _id: order._id });
      if (reservedProduct) {
        await getModels().Product.updateOne(
          { slug: reservedProduct.slug },
          { $inc: { stock: Number(req.body?.quantity) || 0 } }
        );
      }
      res.status(500).json({ error: 'server_error', message: 'Could not create your order.' });
    }
  });

  router.post('/payments/razorpay/verify', authMiddleware, async (req, res) => {
    try {
      const { razorpay_order_id: providerOrderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body || {};
      if (![providerOrderId, paymentId, signature].every(isPlainString)) {
        return res.status(400).json({ error: 'validation_error', message: 'Payment verification details are incomplete.' });
      }

      const secret = process.env.RAZORPAY_KEY_SECRET?.trim();
      if (!secret) {
        return res.status(503).json({ error: 'payment_not_configured', message: 'Payment verification is unavailable.' });
      }
      const expected = crypto.createHmac('sha256', secret).update(`${providerOrderId}|${paymentId}`).digest('hex');
      const expectedBuffer = Buffer.from(expected);
      const receivedBuffer = Buffer.from(signature);
      if (expectedBuffer.length !== receivedBuffer.length || !crypto.timingSafeEqual(expectedBuffer, receivedBuffer)) {
        return res.status(400).json({ error: 'invalid_payment_signature', message: 'Payment could not be verified.' });
      }

      const { Order } = getModels();
      const order = await Order.findOne({ paymentProviderOrderId: providerOrderId, userId: String(req.user._id) }).lean();
      if (!order) {
        return res.status(404).json({ error: 'not_found', message: 'Order not found.' });
      }
      if (order.status === 'cancelled' || order.paymentStatus === 'cancelled') {
        return res.status(409).json({
          error: 'checkout_expired',
          message: 'This checkout expired. Contact support with your payment details for assistance.',
        });
      }
      if (order.paymentStatus !== 'paid') {
        await Order.updateOne(
          { _id: order._id },
          { $set: { paymentStatus: 'paid', status: 'processing', paymentId } }
        );
      }
      res.json({ ok: true, orderId: String(order._id), orderNumber: order.orderNumber });
    } catch (err) {
      console.error('Payment verification error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not verify payment.' });
    }
  });

  router.post('/payments/razorpay/webhook', async (req, res) => {
    try {
      const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
      const signature = req.headers['x-razorpay-signature'];
      if (!secret || typeof signature !== 'string' || !Buffer.isBuffer(req.rawBody)) {
        return res.status(503).json({ error: 'webhook_not_configured', message: 'Payment webhook verification is not configured.' });
      }
      const expected = crypto.createHmac('sha256', secret).update(req.rawBody).digest('hex');
      const expectedBuffer = Buffer.from(expected);
      const receivedBuffer = Buffer.from(signature);
      if (expectedBuffer.length !== receivedBuffer.length || !crypto.timingSafeEqual(expectedBuffer, receivedBuffer)) {
        return res.status(400).json({ error: 'invalid_signature', message: 'Invalid webhook signature.' });
      }

      const payment = req.body?.payload?.payment?.entity;
      if (['payment.captured', 'order.paid'].includes(req.body?.event) && payment?.order_id && payment?.id) {
        const { Order, OperationalLog } = getModels();
        const order = await Order.findOne({ paymentProviderOrderId: payment.order_id }).lean();
        if (order && order.status === 'awaiting_payment' && order.paymentStatus === 'pending') {
          await Order.updateOne(
            { _id: order._id },
            { $set: { paymentStatus: 'paid', status: 'processing', paymentId: payment.id } }
          );
        } else if (order && order.status === 'cancelled' && order.paymentStatus !== 'paid') {
          await OperationalLog.create({
            category: 'payment',
            outcome: 'captured_after_checkout_expired',
            message: 'A payment was captured after its checkout reservation expired and requires review.',
            metadata: { orderNumber: order.orderNumber },
          });
        }
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('Razorpay webhook error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not process payment notification.' });
    }
  });

  router.get('/orders', authMiddleware, async (req, res) => {
    try {
      const { Order } = getModels();
      const orders = await Order.find({ userId: String(req.user._id) }).sort({ createdAt: -1 }).limit(50).lean();
      res.json({ orders });
    } catch (err) {
      console.error('List orders error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not load your orders.' });
    }
  });

  router.post('/orders/:orderId/cancel', authMiddleware, async (req, res) => {
    try {
      const { Order, Product } = getModels();
      const order = await Order.findOne({ _id: req.params.orderId, userId: String(req.user._id) }).lean();
      if (!order) return res.status(404).json({ error: 'not_found', message: 'Order not found.' });
      if (order.paymentStatus === 'paid' || order.status !== 'awaiting_payment') {
        return res.status(409).json({ error: 'cannot_cancel', message: 'This order can no longer be cancelled online.' });
      }
      const cancelled = await Order.findOneAndUpdate(
        { _id: order._id, status: 'awaiting_payment', paymentStatus: 'pending' },
        { $set: { status: 'cancelled', paymentStatus: 'cancelled' } },
        { new: true }
      );
      if (cancelled) {
        await Product.updateOne(
          { slug: order.items[0]?.slug },
          { $inc: { stock: Number(order.items[0]?.quantity) || 0 } }
        );
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('Cancel order error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not cancel this order.' });
    }
  });

  router.post('/orders/track', async (req, res) => {
    try {
      const orderNumber = typeof req.body?.orderNumber === 'string' ? req.body.orderNumber.trim().toUpperCase() : '';
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      if (!orderNumber || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: 'validation_error', message: 'Enter your order number and checkout email.' });
      }
      const { Order, User } = getModels();
      const order = await Order.findOne({ orderNumber }).lean();
      const owner = order ? await User.findById(order.userId) : null;
      if (!order || owner?.email !== email) {
        return res.status(404).json({ error: 'not_found', message: 'No matching order was found.' });
      }
      res.json({
        orderNumber: order.orderNumber,
        status: order.status,
        paymentStatus: order.paymentStatus,
        trackingNumber: order.trackingNumber,
        updatedAt: order.updatedAt,
      });
    } catch (err) {
      console.error('Track order error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not track your order.' });
    }
  });

  router.post('/support/tickets', authMiddleware, async (req, res) => {
    try {
      const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : '';
      const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
      const orderNumber = typeof req.body?.orderNumber === 'string' ? req.body.orderNumber.trim().toUpperCase() : null;
      if (subject.length < 3 || subject.length > 120 || message.length < 10 || message.length > 3000) {
        return res.status(400).json({ error: 'validation_error', message: 'Use a subject (3–120 characters) and message (10–3000 characters).' });
      }
      const { SupportTicket, Order } = getModels();
      if (orderNumber && !(await Order.findOne({ orderNumber, userId: String(req.user._id) }).lean())) {
        return res.status(400).json({ error: 'invalid_order', message: 'That order is not on your account.' });
      }
      const ticket = await SupportTicket.create({
        userId: String(req.user._id),
        subject,
        message,
        status: 'open',
        orderNumber,
      });
      res.status(201).json({ ticket });
    } catch (err) {
      console.error('Create support ticket error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not submit your support request.' });
    }
  });

  router.get('/support/tickets', authMiddleware, async (req, res) => {
    try {
      const { SupportTicket } = getModels();
      const tickets = await SupportTicket.find({ userId: String(req.user._id) }).sort({ createdAt: -1 }).limit(50).lean();
      res.json({ tickets });
    } catch (err) {
      console.error('List support tickets error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not load your support requests.' });
    }
  });

  // --- User Feedback ---
  router.post('/feedback', authMiddleware, async (req, res) => {
    try {
      const { rating, category, message } = req.body || {};
      const cleanRating = Number(rating ?? 5);
      const allowedCategories = ['general', 'app', 'monitor', 'alerts', 'other'];
      const cleanCategory = allowedCategories.includes(category) ? category : 'general';
      const cleanMessage = typeof message === 'string' ? message.trim() : '';

      if (!Number.isInteger(cleanRating) || cleanRating < 1 || cleanRating > 5) {
        return res.status(400).json({ error: 'validation_error', message: 'Rating must be between 1 and 5.' });
      }
      if (cleanMessage.length < 5 || cleanMessage.length > 2000) {
        return res.status(400).json({ error: 'validation_error', message: 'Feedback message must be 5–2000 characters.' });
      }

      const { Feedback, OperationalLog } = getModels();
      const feedback = await Feedback.create({
        userId: String(req.user._id),
        rating: cleanRating,
        category: cleanCategory,
        message: cleanMessage,
        status: 'new',
        adminNote: '',
      });
      await OperationalLog.create({
        category: 'feedback',
        outcome: 'submitted',
        message: `User submitted ${cleanCategory} feedback (${cleanRating}/5).`,
      });
      res.status(201).json({ feedback });
    } catch (err) {
      console.error('Create feedback error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not submit feedback.' });
    }
  });

  router.get('/feedback/mine', authMiddleware, async (req, res) => {
    try {
      const { Feedback } = getModels();
      const items = await Feedback.find({ userId: String(req.user._id) }).sort({ createdAt: -1 }).limit(30).lean();
      res.json({ feedback: items });
    } catch (err) {
      console.error('List own feedback error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not load your feedback.' });
    }
  });

  // --- Admin: Users CRUD & Approvals ---
  router.get('/admin/users', authMiddleware, requireAdmin, async (req, res) => {
    try {
      const { User, Device } = getModels();
      const [users, devices] = await Promise.all([
        User.find({ accountStatus: { $ne: 'deleted' } }).sort({ createdAt: -1 }).limit(500).lean(),
        Device.find({}).lean(),
      ]);
      const counts = {};
      for (const dev of devices) {
        if (dev.ownerUserId) {
          counts[dev.ownerUserId] = (counts[dev.ownerUserId] || 0) + 1;
        }
      }
      res.json({
        users: users.map((u) => ({
          ...sanitizeUser(u),
          deviceCount: counts[String(u._id)] || 0,
        })),
      });
    } catch (err) {
      console.error('Admin list users error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not load users.' });
    }
  });

  router.post('/admin/users', authMiddleware, requireAdmin, async (req, res) => {
    try {
      const { name, email, password, role, accountStatus } = req.body || {};
      if (!isPlainString(name) || name.trim().length < 2) {
        return res.status(400).json({ error: 'validation_error', message: 'Name must be at least 2 characters.' });
      }
      if (!isPlainString(email) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        return res.status(400).json({ error: 'validation_error', message: 'Enter a valid email address.' });
      }
      const pwErr = validatePasswordStrength(password);
      if (pwErr) {
        return res.status(400).json({ error: 'validation_error', message: pwErr });
      }
      const cleanRole = role === 'admin' ? 'admin' : 'customer';
      const cleanStatus = ['active', 'pending_approval', 'rejected'].includes(accountStatus) ? accountStatus : 'active';
      const normalizedEmail = email.trim().toLowerCase();

      const { User, OperationalLog } = getModels();
      const existing = await User.findOne({ email: normalizedEmail }).lean();
      if (existing && existing.accountStatus !== 'deleted') {
        return res.status(409).json({ error: 'email_exists', message: 'An account with this email already exists.' });
      }

      const passwordHash = await hashPassword(password);
      const user = await User.create({
        name: name.trim(),
        email: normalizedEmail,
        passwordHash,
        role: cleanRole,
        emailVerified: true,
        accountStatus: cleanStatus,
        preferences: {
          inAppAlerts: true,
          emailAlerts: false,
          pushAlerts: false,
          smsAlerts: false,
          phoneNumber: '',
          timezone: 'UTC',
          language: 'en',
          theme: 'light',
        },
      });

      await OperationalLog.create({
        category: 'admin',
        outcome: 'user_created',
        message: `Admin created ${cleanRole} account (${cleanStatus}).`,
      });
      res.status(201).json({ user: sanitizeUser(user) });
    } catch (err) {
      console.error('Admin create user error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not create user.' });
    }
  });

  router.patch('/admin/users/:userId', authMiddleware, requireAdmin, async (req, res) => {
    try {
      const targetId = String(req.params.userId);
      const isSelf = targetId === String(req.user._id);
      const { name, email, role, accountStatus, password } = req.body || {};

      const { User, OperationalLog } = getModels();
      const existing = await User.findById(targetId);
      if (!existing || existing.accountStatus === 'deleted') {
        return res.status(404).json({ error: 'not_found', message: 'User not found.' });
      }

      const updates = {};
      if (name !== undefined) {
        if (!isPlainString(name) || name.trim().length < 2) {
          return res.status(400).json({ error: 'validation_error', message: 'Name must be at least 2 characters.' });
        }
        updates.name = name.trim();
      }
      if (email !== undefined) {
        if (!isPlainString(email) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
          return res.status(400).json({ error: 'validation_error', message: 'Enter a valid email address.' });
        }
        const normalizedEmail = email.trim().toLowerCase();
        if (normalizedEmail !== existing.email) {
          const conflict = await User.findOne({ email: normalizedEmail }).lean();
          if (conflict && String(conflict._id) !== targetId) {
            return res.status(409).json({ error: 'email_exists', message: 'Another account already uses this email.' });
          }
          updates.email = normalizedEmail;
        }
      }
      if (role !== undefined) {
        if (!['customer', 'admin'].includes(role)) {
          return res.status(400).json({ error: 'validation_error', message: 'Role must be customer or admin.' });
        }
        if (isSelf && role !== 'admin') {
          return res.status(400).json({ error: 'validation_error', message: 'You cannot remove your own admin role.' });
        }
        updates.role = role;
      }
      if (accountStatus !== undefined) {
        if (!['active', 'pending_approval', 'rejected'].includes(accountStatus)) {
          return res.status(400).json({ error: 'validation_error', message: 'Invalid account status.' });
        }
        if (isSelf && accountStatus !== 'active') {
          return res.status(400).json({ error: 'validation_error', message: 'You cannot deactivate your own admin account.' });
        }
        updates.accountStatus = accountStatus;
      }
      if (password !== undefined && password !== '') {
        const pwErr = validatePasswordStrength(password);
        if (pwErr) {
          return res.status(400).json({ error: 'validation_error', message: pwErr });
        }
        updates.passwordHash = await hashPassword(password);
      }

      const updated = await User.findOneAndUpdate({ _id: existing._id }, { $set: updates }, { new: true });
      await OperationalLog.create({
        category: 'admin',
        outcome: accountStatus === 'active' && existing.accountStatus === 'pending_approval' ? 'user_approved' : 'user_updated',
        message: `Admin updated account status/details for user.`,
      });
      res.json({ user: sanitizeUser(updated) });
    } catch (err) {
      console.error('Admin update user error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not update user.' });
    }
  });

  router.delete('/admin/users/:userId', authMiddleware, requireAdmin, async (req, res) => {
    try {
      const targetId = String(req.params.userId);
      if (targetId === String(req.user._id)) {
        return res.status(400).json({ error: 'validation_error', message: 'You cannot delete your own admin account.' });
      }
      const { User, Device, Alert, PushSubscription, SupportTicket, Feedback, PasswordResetToken, OperationalLog } = getModels();
      const target = await User.findById(targetId);
      if (!target) {
        return res.status(404).json({ error: 'not_found', message: 'User not found.' });
      }

      const ownedDevices = await Device.find({ ownerUserId: targetId }).lean();
      for (const dev of ownedDevices) {
        await Device.updateOne(
          { deviceId: dev.deviceId },
          { $set: { ownerUserId: null, pairingStatus: 'unpaired' } }
        );
      }

      await Promise.all([
        Alert.deleteMany({ ownerUserId: targetId }),
        PushSubscription.deleteMany({ userId: targetId }),
        SupportTicket.deleteMany({ userId: targetId }),
        Feedback.deleteMany({ userId: targetId }),
        PasswordResetToken.deleteMany({ userId: targetId }),
        User.deleteOne({ _id: target._id }),
      ]);

      await OperationalLog.create({
        category: 'admin',
        outcome: 'user_deleted',
        message: 'Admin deleted user account and unpaired monitors.',
      });
      res.json({ ok: true });
    } catch (err) {
      console.error('Admin delete user error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not delete user.' });
    }
  });

  // --- Admin: Feedback CRUD ---
  router.get('/admin/feedback', authMiddleware, requireAdmin, async (req, res) => {
    try {
      const { Feedback, User } = getModels();
      const items = await Feedback.find({}).sort({ createdAt: -1 }).limit(200).lean();
      const userIds = [...new Set(items.map((item) => item.userId))];
      const users = userIds.length ? await User.find({ _id: { $in: userIds } }).lean() : [];
      const userMap = Object.fromEntries(users.map((u) => [String(u._id), { name: u.name, email: u.email }]));
      res.json({
        feedback: items.map((item) => ({
          ...item,
          id: String(item._id),
          customer: userMap[item.userId] || null,
        })),
      });
    } catch (err) {
      console.error('Admin feedback list error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not load feedback.' });
    }
  });

  router.patch('/admin/feedback/:feedbackId', authMiddleware, requireAdmin, async (req, res) => {
    try {
      const { status, adminNote } = req.body || {};
      const updates = {};
      if (status !== undefined) {
        if (!['new', 'reviewed'].includes(status)) {
          return res.status(400).json({ error: 'validation_error', message: 'Status must be new or reviewed.' });
        }
        updates.status = status;
      }
      if (adminNote !== undefined) {
        if (typeof adminNote !== 'string' || adminNote.trim().length > 1000) {
          return res.status(400).json({ error: 'validation_error', message: 'Note must be 1000 characters or fewer.' });
        }
        updates.adminNote = adminNote.trim();
      }
      const { Feedback } = getModels();
      const updated = await Feedback.findOneAndUpdate(
        { _id: req.params.feedbackId },
        { $set: updates },
        { new: true }
      );
      if (!updated) return res.status(404).json({ error: 'not_found', message: 'Feedback item not found.' });
      res.json({ feedback: updated });
    } catch (err) {
      console.error('Admin update feedback error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not update feedback.' });
    }
  });

  router.delete('/admin/feedback/:feedbackId', authMiddleware, requireAdmin, async (req, res) => {
    try {
      const { Feedback } = getModels();
      const deleted = await Feedback.deleteOne({ _id: req.params.feedbackId });
      if (!deleted.deletedCount) return res.status(404).json({ error: 'not_found', message: 'Feedback item not found.' });
      res.json({ ok: true });
    } catch (err) {
      console.error('Admin delete feedback error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not delete feedback.' });
    }
  });

  // --- Commerce administration ---
  router.get('/admin/products', authMiddleware, requireAdmin, async (req, res) => {
    try {
      const { Product } = getModels();
      res.json({ products: await Product.find({}).sort({ createdAt: 1 }).lean() });
    } catch (err) {
      console.error('Admin products error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not load inventory.' });
    }
  });

  router.get('/admin/devices', authMiddleware, requireAdmin, async (req, res) => {
    try {
      const { Device, User, Reading } = getModels();
      const [devices, users] = await Promise.all([
        Device.find({}).sort({ createdAt: -1 }).limit(500).lean(),
        User.find({ accountStatus: { $ne: 'deleted' } }).lean(),
      ]);
      const userMap = Object.fromEntries(users.map((u) => [String(u._id), { id: String(u._id), name: u.name, email: u.email }]));
      const readingCounts = Object.fromEntries(
        await Promise.all(
          devices.map(async (d) => [d.deviceId, await Reading.countDocuments({ deviceId: d.deviceId })])
        )
      );
      res.json({
        devices: devices.map((device) => ({
          ...formatDevice(device),
          serialNumber: device.deviceId,
          ownerUserId: device.ownerUserId,
          owner: device.ownerUserId ? userMap[device.ownerUserId] || null : null,
          pairingStatus: device.pairingStatus,
          readingCount: readingCounts[device.deviceId] || 0,
        })),
      });
    } catch (err) {
      console.error('Admin devices error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not load the device registry.' });
    }
  });

  router.post('/admin/devices', authMiddleware, requireAdmin, async (req, res) => {
    try {
      const { deviceId: customId, friendlyName, model: rawModel, ownerUserId, status: rawStatus } = req.body || {};
      const model = rawModel === 'IAQ-Pro-v1' ? 'IAQ-Pro-v1' : 'IAQ-Mini-v1';
      const modelInfo = HARDWARE_MODELS[model];
      const status = rawStatus === 'disabled' ? 'disabled' : 'active';
      const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
      const deviceId = isPlainString(customId)
        ? customId.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '')
        : `${model === 'IAQ-Pro-v1' ? 'IAQ-P1' : 'IAQ-M1'}-${suffix}`;

      if (deviceId.length < 4 || deviceId.length > 32) {
        return res.status(400).json({ error: 'validation_error', message: 'Serial / Device ID must be 4–32 characters (letters, numbers, hyphens).' });
      }

      const { Device, PairingToken, User, OperationalLog } = getModels();
      const existing = await Device.findOne({ deviceId }).lean();
      if (existing) {
        return res.status(409).json({ error: 'device_exists', message: `Monitor ${deviceId} already exists.` });
      }

      let resolvedOwnerId = null;
      if (isPlainString(ownerUserId)) {
        const owner = await User.findById(ownerUserId.trim());
        if (!owner || owner.accountStatus === 'deleted') {
          return res.status(400).json({ error: 'invalid_owner', message: 'Selected owner user does not exist.' });
        }
        resolvedOwnerId = String(owner._id);
      }

      const rawDeviceKey = `devkey_${crypto.randomBytes(16).toString('hex')}`;
      const device = await Device.create({
        deviceId,
        serialMasked: maskDeviceId(deviceId),
        deviceSecretHash: hashToken(rawDeviceKey),
        ownerUserId: resolvedOwnerId,
        pairingStatus: resolvedOwnerId ? 'paired' : 'unpaired',
        friendlyName: isPlainString(friendlyName) ? friendlyName.trim().slice(0, 40) : modelInfo.label,
        model,
        capabilities: modelInfo.supportedMetrics,
        vocMode: modelInfo.vocField,
        status,
        firmware: model === 'IAQ-Pro-v1' ? '2.1.0' : '1.4.2',
        lastSeenAt: null,
        lastReadingSummary: null,
        alertRules: {
          pm25: DEFAULT_ALERT_RULES.pm25,
          [modelInfo.vocField]: DEFAULT_ALERT_RULES[modelInfo.vocField],
          co2: DEFAULT_ALERT_RULES.co2,
        },
      });

      let pairingCode = null;
      if (!resolvedOwnerId) {
        pairingCode = `PAIR-${crypto.randomInt(1000, 9999)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
        await PairingToken.create({
          codeHash: hashToken(pairingCode),
          displayCodeMasked: `PAIR-••••-${pairingCode.slice(-4)}`,
          deviceId,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          usedAt: null,
          usedByUserId: null,
        });
      }

      await OperationalLog.create({
        category: 'admin',
        outcome: 'device_created',
        deviceIdMasked: maskDeviceId(deviceId),
        message: `Admin registered monitor (${model}).`,
      });

      res.status(201).json({
        device: {
          ...formatDevice(device),
          serialNumber: device.deviceId,
          ownerUserId: device.ownerUserId,
          pairingStatus: device.pairingStatus,
        },
        pairingCode,
      });
    } catch (err) {
      console.error('Admin create device error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not add monitor.' });
    }
  });

  router.patch('/admin/devices/:deviceId', authMiddleware, requireAdmin, async (req, res) => {
    try {
      const { status, friendlyName, model, ownerUserId } = req.body || {};
      if (status !== undefined && !['active', 'disabled'].includes(status)) {
        return res.status(400).json({ error: 'validation_error', message: 'Device status must be active or disabled.' });
      }
      if (friendlyName !== undefined && (!isPlainString(friendlyName) || friendlyName.trim().length > 40)) {
        return res.status(400).json({ error: 'validation_error', message: 'Device name must be 1 to 40 characters.' });
      }
      const updates = {
        ...(status !== undefined ? { status } : {}),
        ...(friendlyName !== undefined ? { friendlyName: friendlyName.trim() } : {}),
      };
      if (model !== undefined) {
        if (!HARDWARE_MODELS[model]) {
          return res.status(400).json({ error: 'validation_error', message: 'Unsupported hardware model.' });
        }
        const info = HARDWARE_MODELS[model];
        updates.model = model;
        updates.capabilities = info.supportedMetrics;
        updates.vocMode = info.vocField;
      }
      const { Device, User } = getModels();
      if (ownerUserId !== undefined) {
        if (ownerUserId === null || ownerUserId === '') {
          updates.ownerUserId = null;
          updates.pairingStatus = 'unpaired';
        } else {
          const owner = await User.findById(String(ownerUserId).trim());
          if (!owner || owner.accountStatus === 'deleted') {
            return res.status(400).json({ error: 'invalid_owner', message: 'Selected owner user does not exist.' });
          }
          updates.ownerUserId = String(owner._id);
          updates.pairingStatus = 'paired';
        }
      }
      const device = await Device.findOneAndUpdate(
        { deviceId: req.params.deviceId },
        { $set: updates },
        { new: true }
      );
      if (!device) return res.status(404).json({ error: 'not_found', message: 'Device not found.' });
      res.json({ device: { ...formatDevice(device), serialNumber: device.deviceId, ownerUserId: device.ownerUserId, pairingStatus: device.pairingStatus } });
    } catch (err) {
      console.error('Update device registry error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not update the device.' });
    }
  });

  router.delete('/admin/devices/:deviceId', authMiddleware, requireAdmin, async (req, res) => {
    try {
      const deviceId = req.params.deviceId;
      const { Device, PairingToken, Reading, Alert, OperationalLog } = getModels();
      const device = await Device.findOne({ deviceId }).lean();
      if (!device) return res.status(404).json({ error: 'not_found', message: 'Monitor not found.' });

      await Promise.all([
        PairingToken.deleteMany({ deviceId }),
        Reading.deleteMany({ deviceId }),
        Alert.deleteMany({ deviceId }),
        Device.deleteOne({ deviceId }),
      ]);
      await OperationalLog.create({
        category: 'admin',
        outcome: 'device_deleted',
        deviceIdMasked: maskDeviceId(deviceId),
        message: 'Admin deleted monitor and its associated readings.',
      });
      res.json({ ok: true });
    } catch (err) {
      console.error('Admin delete device error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not delete monitor.' });
    }
  });

  router.patch('/admin/products/:slug', authMiddleware, requireAdmin, async (req, res) => {
    try {
      const price = Number(req.body?.price);
      const stock = Number(req.body?.stock);
      if (!Number.isSafeInteger(price) || price < 1 || !Number.isSafeInteger(stock) || stock < 0) {
        return res.status(400).json({ error: 'validation_error', message: 'Price and stock must be valid whole numbers.' });
      }
      const { Product } = getModels();
      const product = await Product.findOneAndUpdate(
        { slug: req.params.slug },
        { $set: { price, stock } },
        { new: true }
      );
      if (!product) return res.status(404).json({ error: 'not_found', message: 'Product not found.' });
      res.json({ product });
    } catch (err) {
      console.error('Update inventory error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not update inventory.' });
    }
  });

  router.get('/admin/orders', authMiddleware, requireAdmin, async (req, res) => {
    try {
      const { Order, User } = getModels();
      const orders = await Order.find({}).sort({ createdAt: -1 }).limit(100).lean();
      const userIds = [...new Set(orders.map((order) => order.userId))];
      const users = await User.find({ _id: { $in: userIds } }).lean();
      const userMap = Object.fromEntries(users.map((user) => [String(user._id), { name: user.name, email: user.email }]));
      res.json({ orders: orders.map((order) => ({ ...order, customer: userMap[order.userId] || null })) });
    } catch (err) {
      console.error('Admin orders error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not load orders.' });
    }
  });

  router.patch('/admin/orders/:orderId', authMiddleware, requireAdmin, async (req, res) => {
    try {
      const { status, trackingNumber } = req.body || {};
      const allowedStatuses = ['processing', 'shipped', 'delivered'];
      if (!allowedStatuses.includes(status)) {
        return res.status(400).json({ error: 'validation_error', message: 'Choose processing, shipped, or delivered.' });
      }
      if (trackingNumber !== undefined && (typeof trackingNumber !== 'string' || trackingNumber.trim().length > 100)) {
        return res.status(400).json({ error: 'validation_error', message: 'Tracking number must be 100 characters or fewer.' });
      }
      const { Order } = getModels();
      const order = await Order.findOne({ _id: req.params.orderId }).lean();
      if (!order) return res.status(404).json({ error: 'not_found', message: 'Order not found.' });
      if (order.paymentStatus !== 'paid') {
        return res.status(409).json({ error: 'payment_required', message: 'Only paid orders can be fulfilled.' });
      }
      await Order.updateOne(
        { _id: order._id },
        { $set: { status, ...(trackingNumber !== undefined ? { trackingNumber: trackingNumber.trim() || null } : {}) } }
      );
      res.json({ ok: true });
    } catch (err) {
      console.error('Update order status error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not update order status.' });
    }
  });

  router.get('/admin/tickets', authMiddleware, requireAdmin, async (req, res) => {
    try {
      const { SupportTicket, User } = getModels();
      const tickets = await SupportTicket.find({}).sort({ createdAt: -1 }).limit(100).lean();
      const userIds = [...new Set(tickets.map((ticket) => ticket.userId))];
      const users = await User.find({ _id: { $in: userIds } }).lean();
      const userMap = Object.fromEntries(users.map((user) => [String(user._id), { name: user.name, email: user.email }]));
      res.json({ tickets: tickets.map((ticket) => ({ ...ticket, customer: userMap[ticket.userId] || null })) });
    } catch (err) {
      console.error('Admin tickets error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not load support tickets.' });
    }
  });

  router.patch('/admin/tickets/:ticketId', authMiddleware, requireAdmin, async (req, res) => {
    try {
      const { status, reply } = req.body || {};
      if (!['open', 'resolved'].includes(status) || typeof reply !== 'string' || reply.trim().length > 3000) {
        return res.status(400).json({ error: 'validation_error', message: 'A valid status and reply (up to 3000 characters) are required.' });
      }
      const { SupportTicket } = getModels();
      const updated = await SupportTicket.findOneAndUpdate(
        { _id: req.params.ticketId },
        { $set: { status, reply: reply.trim() || null, repliedAt: reply.trim() ? new Date() : null } },
        { new: true }
      );
      if (!updated) return res.status(404).json({ error: 'not_found', message: 'Support ticket not found.' });
      res.json({ ticket: updated });
    } catch (err) {
      console.error('Update support ticket error:', err);
      res.status(500).json({ error: 'server_error', message: 'Could not update the support ticket.' });
    }
  });

  return router;
}

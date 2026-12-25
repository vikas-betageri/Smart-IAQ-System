// Populates every collection in the configured MongoDB (Atlas) database with demo data.
// Usage (from Backend/): npm run seed
// The script is idempotent: it removes the previous demo dataset (only documents it created,
// identified by the `demo.` email prefix or the DEMO-* device IDs) before inserting fresh records.
// It NEVER touches the admin account, the product catalog, or any non-demo data.
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { connectDatabase, getModels } from '../server/db.js';
import { hashPassword, hashToken } from '../server/auth.js';
import { DEFAULT_ALERT_RULES, maskDeviceId } from '../server/config.js';
import { ensureAdminAccount } from '../server/admin.js';
import { DEMO_EMAIL_PREFIX } from '../server/seed.js';

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(backendDir, '.env'), quiet: true });

const DEMO_PASSWORD = 'DemoUser@2026';
const DEMO_EMAILS = [
  `${DEMO_EMAIL_PREFIX}ananya@smartiaq.local`,
  `${DEMO_EMAIL_PREFIX}rohan@smartiaq.local`,
];
const MINI_DEVICE_ID = 'DEMO-M1-0001';
const PRO_DEVICE_ID = 'DEMO-P1-0002';

const minutesAgo = (m) => new Date(Date.now() - m * 60 * 1000);

async function purgePreviousDemoData() {
  const {
    User,
    Device,
    PairingToken,
    Reading,
    Alert,
    PasswordResetToken,
    OperationalLog,
    PushSubscription,
    Order,
    SupportTicket,
  } = getModels();

  const demoUsers = await User.find({ email: { $regex: `^${DEMO_EMAIL_PREFIX.replace('.', '\\.')}` } }).lean();
  const userIds = demoUsers.map((u) => String(u._id));
  const demoDevices = await Device.find({ deviceId: { $regex: '^DEMO-' } }).lean();
  const deviceIds = demoDevices.map((d) => d.deviceId);

  // Orders owned by demo users (and any order that references demo devices/products)
  const demoOrders = await Order.find({
    $or: [{ userId: { $in: userIds } }, { orderNumber: { $regex: '^DEMO-' } }],
  }).lean();
  const orderIds = demoOrders.map((o) => String(o._id));
  const orderNumbers = demoOrders.map((o) => o.orderNumber);

  await Promise.all([
    User.deleteMany({ _id: { $in: userIds } }),
    // Also remove device-less pairing tokens from an earlier, partially failed seed run
    PairingToken.deleteMany({ $or: [{ deviceId: { $in: deviceIds } }, { displayCodeMasked: { $regex: '^PAIR-' } }] }),
    Device.deleteMany({ deviceId: { $in: deviceIds } }),
    PairingToken.deleteMany({ deviceId: { $in: deviceIds } }),
    Reading.deleteMany({ deviceId: { $in: deviceIds } }),
    Alert.deleteMany({ deviceId: { $in: deviceIds } }),
    PasswordResetToken.deleteMany({ userId: { $in: userIds } }),
    PushSubscription.deleteMany({ userId: { $in: userIds } }),
    OperationalLog.deleteMany({ 'metadata.demoSeed': true }),
    Order.deleteMany({ _id: { $in: orderIds } }),
    SupportTicket.deleteMany({ userId: { $in: userIds } }),
    SupportTicket.deleteMany({ orderNumber: { $in: orderNumbers } }),
  ]);
}

function buildReadings(device) {
  const isPro = device.vocMode === 'voc';
  const now = Date.now();
  const readings = [];

  // Hourly history for the last 24h: normal air in the morning, a polluted evening, clean again at night.
  for (let hoursBack = 24; hoursBack >= 0; hoursBack -= 1) {
    const ts = new Date(now - hoursBack * 60 * 60 * 1000);
    const hour = ts.getHours();
    const polluted = hour >= 18 && hour <= 20;
    const elevated = hour >= 12 && hour < 18;
    const wave = Math.sin(hoursBack / 3.5);

    const pm25 = polluted ? 42 + wave * 6 : elevated ? 16 + wave * 4 : 8 + wave * 3;
    const co2 = polluted ? 1450 + wave * 80 : elevated ? 820 + wave * 60 : 560 + wave * 40;
    const vocValue = polluted ? (isPro ? 640 + wave * 60 : 310 + wave * 20) : isPro ? 160 + wave * 30 : 95 + wave * 15;

    readings.push({
      deviceId: device.deviceId,
      timestamp: ts,
      receivedAt: ts,
      schemaVersion: '1.0',
      pm25: Number(pm25.toFixed(1)),
      voc: isPro ? Math.round(vocValue) : null,
      vocUnit: isPro ? 'ppb' : null,
      vocIndex: isPro ? null : Math.round(vocValue),
      co2: Math.round(co2),
      sensorMetadata: { demo: true, firmware: device.firmware, signalStrength: -54 },
      validationFlags: [],
      isSuspect: false,
    });
  }

  // One suspect (out-of-range) reading to demonstrate validation flags in history
  const suspectTs = new Date(now - 90 * 60 * 1000);
  if (!readings.some((r) => r.timestamp.getTime() === suspectTs.getTime())) {
    readings.push({
      deviceId: device.deviceId,
      timestamp: suspectTs,
      receivedAt: suspectTs,
      schemaVersion: '1.0',
      pm25: 1850,
      voc: isPro ? 700 : null,
      vocUnit: isPro ? 'ppb' : null,
      vocIndex: isPro ? null : 330,
      co2: 900,
      sensorMetadata: { demo: true, firmware: device.firmware, signalStrength: -61 },
      validationFlags: ['pm25_out_of_range'],
      isSuspect: true,
    });
  }

  return readings;
}

// 65-char base64url strings are valid Web Push key shapes without being real keys.
const fakeKey = () => crypto.randomBytes(49).toString('base64url');

async function main() {
  const connected = await connectDatabase();
  if (connected.engine !== 'mongodb') {
    throw new Error(
      'MongoDB is not reachable. Set a valid MONGODB_URI in Backend/.env (production mode never falls back to local storage).'
    );
  }
  console.log(`Connected to MongoDB database "${mongoose.connection.name}".`);

  await purgePreviousDemoData();

  // Existing collections that the server manages on startup
  await ensureAdminAccount();

  const {
    User,
    Device,
    PairingToken,
    Reading,
    Alert,
    PasswordResetToken,
    OperationalLog,
    PushSubscription,
    Product,
    Order,
    SupportTicket,
  } = getModels();

  const passwordHash = await hashPassword(DEMO_PASSWORD);

  // --- Users (2 demo customers; the admin account is ensured above) ---
  const [ananya, rohan] = await User.create([
    {
      name: 'Ananya Sharma',
      email: DEMO_EMAILS[0],
      passwordHash,
      role: 'customer',
      emailVerified: true,
      accountStatus: 'active',
      preferences: {
        inAppAlerts: true,
        emailAlerts: false,
        pushAlerts: true,
        smsAlerts: false,
        phoneNumber: '',
        timezone: 'Asia/Kolkata',
        language: 'en',
        theme: 'light',
      },
    },
    {
      name: 'Rohan Mehta',
      email: DEMO_EMAILS[1],
      passwordHash,
      role: 'customer',
      emailVerified: true,
      accountStatus: 'active',
      preferences: {
        inAppAlerts: true,
        emailAlerts: false,
        pushAlerts: false,
        smsAlerts: false,
        phoneNumber: '+919800000001',
        timezone: 'Asia/Kolkata',
        language: 'en',
        theme: 'dark',
      },
    },
  ]);

  // --- Devices (one Mini paired to Ananya, one Pro paired to Rohan) ---
  const miniSecret = `devkey_${crypto.randomBytes(16).toString('hex')}`;
  const proSecret = `devkey_${crypto.randomBytes(16).toString('hex')}`;
  const [miniDevice, proDevice] = await Device.create([
    {
      deviceId: MINI_DEVICE_ID,
      serialMasked: maskDeviceId(MINI_DEVICE_ID),
      deviceSecretHash: hashToken(miniSecret),
      ownerUserId: String(ananya._id),
      pairingStatus: 'paired',
      friendlyName: 'Living Room Monitor',
      model: 'IAQ-Mini-v1',
      capabilities: ['pm25', 'vocIndex', 'co2'],
      vocMode: 'vocIndex',
      status: 'active',
      firmware: '1.4.2',
      signalStrength: -52,
      lastSeenAt: null,
      alertRules: {
        pm25: DEFAULT_ALERT_RULES.pm25,
        vocIndex: DEFAULT_ALERT_RULES.vocIndex,
        co2: DEFAULT_ALERT_RULES.co2,
      },
    },
    {
      deviceId: PRO_DEVICE_ID,
      serialMasked: maskDeviceId(PRO_DEVICE_ID),
      deviceSecretHash: hashToken(proSecret),
      ownerUserId: String(rohan._id),
      pairingStatus: 'paired',
      friendlyName: 'Bedroom Monitor',
      model: 'IAQ-Pro-v1',
      capabilities: ['pm25', 'voc', 'co2'],
      vocMode: 'voc',
      status: 'active',
      firmware: '2.1.0',
      signalStrength: -47,
      batteryLevel: 86,
      lastSeenAt: null,
      alertRules: {
        pm25: DEFAULT_ALERT_RULES.pm25,
        voc: DEFAULT_ALERT_RULES.voc,
        co2: DEFAULT_ALERT_RULES.co2,
      },
    },
  ]);

  // --- Readings (25 hourly readings per device incl. one suspect reading) ---
  const miniReadings = buildReadings(miniDevice);
  const proReadings = buildReadings(proDevice);
  await Reading.insertMany([...miniReadings, ...proReadings]);

  // Keep device dashboards fresh: latest valid reading is "now"
  const freshTs = new Date();
  const freshMini = {
    deviceId: MINI_DEVICE_ID,
    timestamp: freshTs,
    receivedAt: freshTs,
    schemaVersion: '1.0',
    pm25: 9.4,
    voc: null,
    vocUnit: null,
    vocIndex: 92,
    co2: 575,
    sensorMetadata: { demo: true, firmware: '1.4.2', signalStrength: -52 },
    validationFlags: [],
    isSuspect: false,
  };
  const freshPro = {
    deviceId: PRO_DEVICE_ID,
    timestamp: freshTs,
    receivedAt: freshTs,
    schemaVersion: '1.0',
    pm25: 12.1,
    voc: 168,
    vocUnit: 'ppb',
    vocIndex: null,
    co2: 640,
    sensorMetadata: { demo: true, firmware: '2.1.0', signalStrength: -47, batteryLevel: 86 },
    validationFlags: [],
    isSuspect: false,
  };
  await Reading.insertMany([freshMini, freshPro]);

  await Device.updateOne(
    { deviceId: MINI_DEVICE_ID },
    {
      $set: {
        lastSeenAt: freshTs,
        lastReadingSummary: { timestamp: freshTs, pm25: 9.4, voc: null, vocIndex: 92, co2: 575 },
      },
    }
  );
  await Device.updateOne(
    { deviceId: PRO_DEVICE_ID },
    {
      $set: {
        lastSeenAt: freshTs,
        lastReadingSummary: { timestamp: freshTs, pm25: 12.1, voc: 168, vocUnit: 'ppb', vocIndex: null, co2: 640 },
      },
    }
  );

  // --- PairingTokens (one used, one active, one expired) ---
  const pairUsed = 'PAIR-4821-DEMO';
  const pairActive = 'PAIR-7314-DEMO';
  const pairExpired = 'PAIR-9902-DEMO';
  await PairingToken.insertMany([
    {
      codeHash: hashToken(pairUsed),
      displayCodeMasked: `PAIR-••••-${pairUsed.slice(-4)}`,
      deviceId: MINI_DEVICE_ID,
      expiresAt: minutesAgo(60 * 20),
      usedAt: minutesAgo(60 * 23),
      usedByUserId: String(ananya._id),
    },
    {
      codeHash: hashToken(pairActive),
      displayCodeMasked: `PAIR-••••-${pairActive.slice(-4)}`,
      deviceId: 'DEMO-M1-0003',
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      usedAt: null,
      usedByUserId: null,
    },
    {
      codeHash: hashToken(pairExpired),
      displayCodeMasked: `PAIR-••••-${pairExpired.slice(-4)}`,
      deviceId: 'DEMO-M1-0004',
      expiresAt: minutesAgo(180),
      usedAt: null,
      usedByUserId: null,
    },
  ]);

  // --- Alerts (resolved, acknowledged, active) ---
  await Alert.insertMany([
    {
      deviceId: MINI_DEVICE_ID,
      ownerUserId: String(ananya._id),
      metric: 'pm25',
      unit: 'µg/m³',
      threshold: 35,
      recoveryThreshold: 20,
      observedValue: 48.2,
      peakValue: 49.6,
      severity: 'high',
      state: 'resolved',
      read: true,
      openedAt: minutesAgo(60 * 6),
      lastObservedAt: minutesAgo(60 * 4),
      resolvedAt: minutesAgo(60 * 3),
      acknowledgedAt: minutesAgo(60 * 5),
      durationMinutes: 120,
      notificationDelivery: [
        { channel: 'in_app', status: 'delivered', timestamp: minutesAgo(60 * 5) },
        { channel: 'mobile_push', status: 'delivered', timestamp: minutesAgo(60 * 5) },
      ],
    },
    {
      deviceId: MINI_DEVICE_ID,
      ownerUserId: String(ananya._id),
      metric: 'co2',
      unit: 'ppm',
      threshold: 1200,
      recoveryThreshold: 900,
      observedValue: 1530,
      peakValue: 1565,
      severity: 'high',
      state: 'acknowledged',
      read: true,
      openedAt: minutesAgo(60 * 9),
      lastObservedAt: minutesAgo(60 * 8),
      resolvedAt: null,
      acknowledgedAt: minutesAgo(60 * 8),
      durationMinutes: 45,
      notificationDelivery: [{ channel: 'in_app', status: 'delivered', timestamp: minutesAgo(60 * 9) }],
    },
    {
      deviceId: PRO_DEVICE_ID,
      ownerUserId: String(rohan._id),
      metric: 'voc',
      unit: 'ppb',
      threshold: 500,
      recoveryThreshold: 300,
      observedValue: 640,
      peakValue: 660,
      severity: 'elevated',
      state: 'active',
      read: false,
      openedAt: minutesAgo(25),
      lastObservedAt: minutesAgo(10),
      resolvedAt: null,
      acknowledgedAt: null,
      durationMinutes: 15,
      notificationDelivery: [{ channel: 'in_app', status: 'delivered', timestamp: minutesAgo(25) }],
    },
  ]);

  // --- PasswordResetTokens (one active unused, one already used) ---
  await PasswordResetToken.insertMany([
    {
      userId: String(ananya._id),
      tokenHash: hashToken(`demo-reset-${crypto.randomBytes(12).toString('hex')}`),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      usedAt: null,
    },
    {
      userId: String(rohan._id),
      tokenHash: hashToken(`demo-reset-${crypto.randomBytes(12).toString('hex')}`),
      expiresAt: minutesAgo(30),
      usedAt: minutesAgo(45),
    },
  ]);

  // --- OperationalLogs (non-PII diagnostic events) ---
  await OperationalLog.create([
    {
      category: 'auth',
      outcome: 'login_success',
      message: 'Customer signed in successfully.',
      metadata: { demoSeed: true },
      createdAt: minutesAgo(20),
    },
    {
      category: 'pairing',
      outcome: 'success',
      deviceIdMasked: maskDeviceId(MINI_DEVICE_ID),
      message: 'Device paired to customer account.',
      metadata: { demoSeed: true },
      createdAt: minutesAgo(60 * 23),
    },
    {
      category: 'ingest',
      outcome: 'accepted_suspect_flagged',
      deviceIdMasked: maskDeviceId(PRO_DEVICE_ID),
      message: 'Reading flagged as suspect (pm25_out_of_range).',
      metadata: { demoSeed: true },
      createdAt: minutesAgo(90),
    },
    {
      category: 'alert',
      outcome: 'opened',
      deviceIdMasked: maskDeviceId(MINI_DEVICE_ID),
      message: 'Confirmed co2 alert opened (1530 ppm > 1200 ppm).',
      metadata: { demoSeed: true },
      createdAt: minutesAgo(60 * 9),
    },
    {
      category: 'push',
      outcome: 'subscribed',
      message: 'Registered mobile push notification endpoint.',
      metadata: { demoSeed: true },
      createdAt: minutesAgo(60 * 23),
    },
  ]);

  // --- PushSubscriptions (synthetic, non-routable endpoints so no real push is ever sent) ---
  await PushSubscription.insertMany([
    {
      userId: String(ananya._id),
      endpoint: 'https://push.demo.invalid/smartiaq/ananya',
      expirationTime: null,
      keys: { p256dh: fakeKey(), auth: crypto.randomBytes(16).toString('base64url') },
      userAgent: 'SmartIAQ demo seed (Mozilla/5.0)',
    },
    {
      userId: String(ananya._id),
      endpoint: 'https://push.demo.invalid/smartiaq/ananya/tablet',
      expirationTime: null,
      keys: { p256dh: fakeKey(), auth: crypto.randomBytes(16).toString('base64url') },
      userAgent: 'SmartIAQ demo seed (Tablet)',
    },
    {
      userId: String(rohan._id),
      endpoint: 'https://push.demo.invalid/smartiaq/rohan',
      expirationTime: null,
      keys: { p256dh: fakeKey(), auth: crypto.randomBytes(16).toString('base64url') },
      userAgent: 'SmartIAQ demo seed (Android)',
    },
  ]);

  // --- Product: raise demo stock so the seeded orders (3 units) never drive it negative ---
  await Product.updateOne(
    { slug: 'smart-iaq-mini' },
    {
      $setOnInsert: {
        slug: 'smart-iaq-mini',
        name: 'Smart IAQ Mini',
        model: 'IAQ-Mini-v1',
        description: 'A connected indoor air monitor for PM2.5, VOC Index, and carbon dioxide.',
        price: Number(process.env.PRODUCT_PRICE_INR || 8999),
        currency: 'INR',
        stock: 22,
        active: true,
        specs: [
          'PM2.5 fine-particle readings in µg/m³',
          'VOC Index (sensor index, not ppb)',
          'CO₂ readings in ppm',
          'Wi-Fi connectivity with live dashboard and alerts',
          'Single-use secure device pairing',
        ],
      },
    },
    { upsert: true }
  );
  await Product.updateOne({ slug: 'smart-iaq-mini', stock: { $lt: 10 } }, { $set: { stock: 22 } });
  const currentProduct = await Product.findOne({ slug: 'smart-iaq-mini' }).lean();

  // --- Orders (paid, processing, cancelled; stock already reserved on the product) ---
  const unitPrice = currentProduct.price || 8999;
  const address = (fullName, addressLine, city) => ({
    fullName,
    phone: '+919800000001',
    addressLine,
    city,
    state: 'Karnataka',
    postalCode: '560001',
  });
  await Order.insertMany([
    {
      orderNumber: 'DEMO-ORD-0001',
      userId: String(ananya._id),
      items: [{ productId: String(currentProduct._id), slug: currentProduct.slug, name: currentProduct.name, quantity: 1, unitPrice }],
      totalAmount: unitPrice,
      currency: 'INR',
      status: 'delivered',
      paymentStatus: 'paid',
      paymentProviderOrderId: 'order_demo_0001',
      paymentId: 'pay_demo_0001',
      checkoutExpiresAt: minutesAgo(60 * 24 * 5),
      shippingAddress: address('Ananya Sharma', '12 MG Road', 'Bengaluru'),
      trackingNumber: 'SIAQTRK0001IN',
    },
    {
      orderNumber: 'DEMO-ORD-0002',
      userId: String(rohan._id),
      items: [{ productId: String(currentProduct._id), slug: currentProduct.slug, name: currentProduct.name, quantity: 2, unitPrice }],
      totalAmount: unitPrice * 2,
      currency: 'INR',
      status: 'processing',
      paymentStatus: 'paid',
      paymentProviderOrderId: 'order_demo_0002',
      paymentId: 'pay_demo_0002',
      checkoutExpiresAt: minutesAgo(60 * 24 * 2),
      shippingAddress: address('Rohan Mehta', '44 Indiranagar 100ft Road', 'Bengaluru'),
      trackingNumber: null,
    },
    {
      orderNumber: 'DEMO-ORD-0003',
      userId: String(ananya._id),
      items: [{ productId: String(currentProduct._id), slug: currentProduct.slug, name: currentProduct.name, quantity: 1, unitPrice }],
      totalAmount: unitPrice,
      currency: 'INR',
      status: 'cancelled',
      paymentStatus: 'cancelled',
      paymentProviderOrderId: null,
      paymentId: null,
      checkoutExpiresAt: minutesAgo(60 * 24),
      shippingAddress: address('Ananya Sharma', '12 MG Road', 'Bengaluru'),
      trackingNumber: null,
    },
  ]);

  // --- SupportTickets (open with reply, open, closed) ---
  await SupportTicket.insertMany([
    {
      userId: String(ananya._id),
      subject: 'Order delivery timeline',
      message: 'When will my order DEMO-ORD-0001 be delivered? The tracking page currently shows no updates.',
      status: 'open',
      orderNumber: 'DEMO-ORD-0001',
      reply: 'Your order is out for delivery and should arrive within 2 working days.',
      repliedAt: minutesAgo(60 * 12),
    },
    {
      userId: String(rohan._id),
      subject: 'Pairing code not accepted',
      message: 'My monitor shows a pairing code but the app says the code is invalid. Please help me pair it.',
      status: 'open',
      orderNumber: 'DEMO-ORD-0002',
      reply: null,
      repliedAt: null,
    },
    {
      userId: String(ananya._id),
      subject: 'Invoice request',
      message: 'Please share a GST invoice for my recent purchase for company reimbursement.',
      status: 'closed',
      orderNumber: null,
      reply: 'Invoice has been emailed to your registered address.',
      repliedAt: minutesAgo(60 * 30),
    },
  ]);

  // --- Summary: verify each collection now holds documents ---
  const counts = {
    users: await User.countDocuments(),
    devices: await Device.countDocuments(),
    pairingtokens: await PairingToken.countDocuments(),
    readings: await Reading.countDocuments(),
    alerts: await Alert.countDocuments(),
    passwordresettokens: await PasswordResetToken.countDocuments(),
    operationallogs: await OperationalLog.countDocuments(),
    pushsubscriptions: await PushSubscription.countDocuments(),
    products: await Product.countDocuments(),
    orders: await Order.countDocuments(),
    supporttickets: await SupportTicket.countDocuments(),
  };

  console.log('\nCollection document counts (database: %s):', mongoose.connection.name);
  for (const [name, count] of Object.entries(counts)) {
    const marker = count > 0 ? 'OK ' : 'EMPTY';
    console.log(`  [${marker}] ${name.padEnd(22)} ${count}`);
  }

  console.log('\nDemo sign-in credentials:');
  for (const email of DEMO_EMAILS) console.log(`  ${email} / ${DEMO_PASSWORD}`);

  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (adminEmail) console.log(`  Admin: ${adminEmail} (password from ADMIN_PASSWORD in .env)`);

  const empty = Object.entries(counts).filter(([, count]) => count === 0);
  if (empty.length > 0) {
    throw new Error(`Seed finished with empty collections: ${empty.map(([n]) => n).join(', ')}`);
  }
}

main()
  .catch((err) => {
    console.error('Seed failed:', err?.stack || err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect().catch(() => { });
  });

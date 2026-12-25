import crypto from 'crypto';
import { getDbEngine, getModels } from './db.js';
import { DEFAULT_ALERT_RULES, HARDWARE_MODELS, maskDeviceId } from './config.js';
import { hashToken } from './auth.js';

const DEMO_DEVICE_IDS = [
  'IAQ-M1-8842A1',
  'IAQ-P1-4419C7',
  'IAQ-M1-9055B2',
  'IAQ-P1-7731D9',
];

// Demo records created by earlier local preview sessions. The demo seed script uses the
// `demo.` email prefix below, so it is excluded from cleanup to keep its data intact.
export const DEMO_EMAIL = 'demo@smartiaq.local';
export const DEMO_EMAIL_PREFIX = 'demo.';

export async function removeLegacyDemoData() {
  const { User, Device, PairingToken, Reading, Alert, OperationalLog } = getModels();
  const demoUsers = await User.find({ email: DEMO_EMAIL }).lean();
  const demoUserIds = demoUsers.map((user) => String(user._id));

  await Promise.all([
    User.deleteMany({ email: DEMO_EMAIL }),
    Device.deleteMany({ deviceId: { $in: DEMO_DEVICE_IDS } }),
    PairingToken.deleteMany({ deviceId: { $in: DEMO_DEVICE_IDS } }),
    Reading.deleteMany({ deviceId: { $in: DEMO_DEVICE_IDS } }),
    Alert.deleteMany({ deviceId: { $in: DEMO_DEVICE_IDS } }),
    OperationalLog.deleteMany({
      message: {
        $in: [
          'Device paired to customer account.',
          'Confirmed CO₂ alert opened (> 1200 ppm).',
        ],
      },
    }),
  ]);

  if (demoUserIds.length > 0) {
    const { PasswordResetToken, PushSubscription } = getModels();
    await Promise.all([
      PasswordResetToken.deleteMany({ userId: { $in: demoUserIds } }),
      PushSubscription.deleteMany({ userId: { $in: demoUserIds } }),
    ]);
  }
}

// Startup cleanup: removes only the legacy preview demo data (demo@smartiaq.local and the
// IAQ-* preview devices). Data created by `npm run seed` (the `demo.` email prefix and DEMO-*
// devices) is left intact so seeded demo accounts keep working after a server restart.
export async function removeDemoData() {
  await removeLegacyDemoData();
}

export async function ensureProductCatalog() {
  const { Product } = getModels();
  const existing = await Product.findOne({ slug: 'smart-iaq-mini' }).lean();
  if (existing) return;

  const price = Number(process.env.PRODUCT_PRICE_INR || 8999);
  if (!Number.isSafeInteger(price) || price < 1) {
    throw new Error('PRODUCT_PRICE_INR must be a positive whole number.');
  }

  await Product.create({
    slug: 'smart-iaq-mini',
    name: 'Smart IAQ Mini',
    model: 'IAQ-Mini-v1',
    description: 'A connected indoor air monitor for PM2.5, VOC Index, and carbon dioxide.',
    price,
    currency: 'INR',
    stock: 25,
    active: true,
    specs: [
      'PM2.5 fine-particle readings in µg/m³',
      'VOC Index (sensor index, not ppb)',
      'CO₂ readings in ppm',
      'Wi-Fi connectivity with live dashboard and alerts',
      'Single-use secure device pairing',
    ],
  });
}

export const ADMIN_MONITOR_DEVICE_ID = 'IAQ-ADM-0001';

// Idempotently ensures the admin account owns one active monitor with 7 days of hourly readings.
export async function ensureAdminMonitorAndReadings() {
  const { User, Device, Reading } = getModels();
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const admin = (adminEmail ? await User.findOne({ email: adminEmail }).lean() : null)
    || await User.findOne({ role: 'admin', accountStatus: 'active' }).lean();
  if (!admin) return { createdDevice: false, insertedReadings: 0 };

  const adminUserId = String(admin._id);
  const model = 'IAQ-Mini-v1';
  const modelInfo = HARDWARE_MODELS[model];
  let device = await Device.findOne({ deviceId: ADMIN_MONITOR_DEVICE_ID }).lean();
  let createdDevice = false;

  if (!device) {
    device = await Device.create({
      deviceId: ADMIN_MONITOR_DEVICE_ID,
      serialMasked: maskDeviceId(ADMIN_MONITOR_DEVICE_ID),
      deviceSecretHash: hashToken(`admin_devkey_${crypto.randomBytes(16).toString('hex')}`),
      ownerUserId: adminUserId,
      pairingStatus: 'paired',
      friendlyName: 'Admin Office Monitor',
      model,
      capabilities: modelInfo.supportedMetrics,
      vocMode: modelInfo.vocField,
      status: 'active',
      firmware: '1.4.2',
      signalStrength: -48,
      batteryLevel: null,
      lastSeenAt: null,
      lastReadingSummary: null,
      alertRules: {
        pm25: DEFAULT_ALERT_RULES.pm25,
        vocIndex: DEFAULT_ALERT_RULES.vocIndex,
        co2: DEFAULT_ALERT_RULES.co2,
      },
    });
    createdDevice = true;
  } else if (!device.ownerUserId || device.ownerUserId !== adminUserId || device.pairingStatus !== 'paired') {
    await Device.updateOne(
      { deviceId: ADMIN_MONITOR_DEVICE_ID },
      { $set: { ownerUserId: adminUserId, pairingStatus: 'paired', status: 'active' } }
    );
  }

  const nowMs = Date.now();
  const sevenDaysAgo = new Date(nowMs - 7 * 24 * 60 * 60 * 1000);
  const existingCount = await Reading.countDocuments({
    deviceId: ADMIN_MONITOR_DEVICE_ID,
    timestamp: { $gte: sevenDaysAgo },
  });

  if (existingCount >= 160) {
    return { createdDevice, insertedReadings: 0, existingCount };
  }

  // Generate 168 hourly readings (7 days × 24h) ending near current time with realistic indoor patterns
  const docs = [];
  const totalHours = 7 * 24;
  const endTs = Math.floor(nowMs / 1000) * 1000;
  for (let i = totalHours - 1; i >= 0; i--) {
    const ts = new Date(endTs - i * 60 * 60 * 1000);
    const hour = ts.getUTCHours();
    // Gentle diurnal curve peaking during workday / evening cooking hours
    const workdayWave = Math.max(0, Math.sin(((hour - 4) / 24) * Math.PI * 2));
    const eveningPeak = hour >= 13 && hour <= 16 ? 1 : 0;
    const jitter = Math.sin(i * 1.73) * 0.5 + Math.cos(i * 0.91) * 0.5;

    const pm25 = Number(Math.max(4.2, 8.5 + workdayWave * 9.5 + eveningPeak * 12.0 + jitter * 3.1).toFixed(1));
    const vocIndex = Math.round(Math.max(55, 92 + workdayWave * 58 + eveningPeak * 65 + jitter * 18));
    const co2 = Math.round(Math.max(430, 520 + workdayWave * 420 + (i % 37 === 0 ? 280 : 0) + jitter * 45));

    docs.push({
      deviceId: ADMIN_MONITOR_DEVICE_ID,
      timestamp: ts,
      receivedAt: ts,
      schemaVersion: '1.0',
      pm25,
      voc: null,
      vocUnit: null,
      vocIndex,
      co2,
      sensorMetadata: { firmware: '1.4.2', signalStrength: -48 },
      validationFlags: [],
      isSuspect: false,
    });
  }

  // Insert in one bulk operation on MongoDB (ignoring duplicate timestamps) for fast cold start
  let insertedReadings = 0;
  if (getDbEngine() === 'mongodb') {
    try {
      const inserted = await Reading.insertMany(docs, { ordered: false });
      insertedReadings = inserted.length;
    } catch (err) {
      if (err?.code === 11000 || err?.name === 'MongoBulkWriteError') {
        insertedReadings = err.insertedDocs?.length ?? err.result?.insertedCount ?? 0;
      } else {
        throw err;
      }
    }
  } else {
    for (const doc of docs) {
      try {
        await Reading.create(doc);
        insertedReadings += 1;
      } catch (err) {
        if (err?.code !== 11000) throw err;
      }
    }
  }

  const latest = docs[docs.length - 1];
  await Device.updateOne(
    { deviceId: ADMIN_MONITOR_DEVICE_ID },
    {
      $set: {
        lastSeenAt: latest.timestamp,
        lastReadingSummary: {
          timestamp: latest.timestamp,
          pm25: latest.pm25,
          vocIndex: latest.vocIndex,
          co2: latest.co2,
        },
      },
    }
  );

  return { createdDevice, insertedReadings };
}

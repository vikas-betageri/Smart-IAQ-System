import { getModels } from './db.js';

const DEMO_DEVICE_IDS = [
  'IAQ-M1-8842A1',
  'IAQ-P1-4419C7',
  'IAQ-M1-9055B2',
  'IAQ-P1-7731D9',
];

export async function removeDemoData() {
  const { User, Device, PairingToken, Reading, Alert, OperationalLog } = getModels();
  const demoUsers = await User.find({ email: 'demo@smartiaq.local' }).lean();
  const demoUserIds = demoUsers.map((user) => String(user._id));

  await Promise.all([
    User.deleteMany({ email: 'demo@smartiaq.local' }),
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

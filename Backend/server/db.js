import mongoose from 'mongoose';
import { MongoClient } from 'mongodb';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import dns from 'dns';

let usingMongo = false;

function isProductionEnv() {
  return process.env.NODE_ENV === 'production';
}

// Atlas SRV records occasionally resolve to IPv6-only hosts on networks without IPv6 routing;
// Node 17+ no longer reorders results, so prefer IPv4 first to keep Atlas connections reliable.
try {
  dns.setDefaultResultOrder('ipv4first');
} catch {
  // Ignore on runtimes that do not support result ordering
}

function getConfiguredDbName() {
  return process.env.MONGODB_DB_NAME?.trim() || 'smart_iaq';
}

// --- Mongoose Schemas (MERN Standard) ---
const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['customer', 'admin'], default: 'customer', index: true },
    emailVerified: { type: Boolean, default: false },
    accountStatus: { type: String, enum: ['active', 'pending_verification', 'pending_approval', 'rejected', 'deleted'], default: 'active' },
    preferences: {
      inAppAlerts: { type: Boolean, default: true },
      emailAlerts: { type: Boolean, default: false },
      pushAlerts: { type: Boolean, default: false },
      smsAlerts: { type: Boolean, default: false },
      phoneNumber: { type: String, default: '' },
      timezone: { type: String, default: 'UTC' },
      language: { type: String, default: 'en' },
      theme: { type: String, default: 'light' },
    },
  },
  { timestamps: true }
);

const deviceSchema = new mongoose.Schema(
  {
    deviceId: { type: String, required: true, unique: true, index: true },
    serialMasked: { type: String, required: true },
    deviceSecretHash: { type: String, required: true },
    ownerUserId: { type: String, default: null, index: true },
    pairingStatus: { type: String, enum: ['unpaired', 'paired'], default: 'unpaired' },
    friendlyName: { type: String, default: 'Smart IAQ Monitor' },
    model: { type: String, default: 'IAQ-Mini-v1' },
    capabilities: { type: Array, default: ['pm25', 'vocIndex', 'co2'] },
    vocMode: { type: String, enum: ['vocIndex', 'voc'], default: 'vocIndex' },
    status: { type: String, enum: ['active', 'disabled'], default: 'active' },
    firmware: { type: String, default: null },
    signalStrength: { type: Number, default: null },
    batteryLevel: { type: Number, default: null },
    lastSeenAt: { type: Date, default: null },
    lastReadingSummary: { type: Object, default: null },
    alertRules: { type: Object, default: () => ({}) },
  },
  { timestamps: true }
);

const pairingTokenSchema = new mongoose.Schema(
  {
    codeHash: { type: String, required: true, unique: true, index: true },
    displayCodeMasked: { type: String, required: true },
    deviceId: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    usedByUserId: { type: String, default: null },
  },
  { timestamps: true }
);

const readingSchema = new mongoose.Schema(
  {
    deviceId: { type: String, required: true, index: true },
    timestamp: { type: Date, required: true },
    receivedAt: { type: Date, required: true },
    schemaVersion: { type: String, default: '1.0' },
    pm25: { type: Number, default: null },
    voc: { type: Number, default: null },
    vocUnit: { type: String, default: null },
    vocIndex: { type: Number, default: null },
    co2: { type: Number, default: null },
    sensorMetadata: { type: Object, default: null },
    validationFlags: { type: Array, default: [] },
    isSuspect: { type: Boolean, default: false },
  },
  { timestamps: false }
);
readingSchema.index({ deviceId: 1, timestamp: -1 });
readingSchema.index({ deviceId: 1, timestamp: 1 }, { unique: true });

const alertSchema = new mongoose.Schema(
  {
    deviceId: { type: String, required: true, index: true },
    ownerUserId: { type: String, required: true, index: true },
    metric: { type: String, required: true },
    unit: { type: String, required: true },
    threshold: { type: Number, required: true },
    recoveryThreshold: { type: Number, required: true },
    observedValue: { type: Number, required: true },
    peakValue: { type: Number, required: true },
    severity: { type: String, enum: ['elevated', 'high'], default: 'elevated' },
    state: { type: String, enum: ['active', 'acknowledged', 'resolved'], default: 'active' },
    read: { type: Boolean, default: false },
    openedAt: { type: Date, required: true },
    lastObservedAt: { type: Date, required: true },
    resolvedAt: { type: Date, default: null },
    acknowledgedAt: { type: Date, default: null },
    durationMinutes: { type: Number, default: 0 },
    notificationDelivery: { type: Array, default: [] },
  },
  { timestamps: true }
);
alertSchema.index({ ownerUserId: 1, openedAt: -1 });

const passwordResetTokenSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

const operationalLogSchema = new mongoose.Schema(
  {
    category: { type: String, required: true },
    outcome: { type: String, required: true },
    deviceIdMasked: { type: String, default: null },
    message: { type: String, required: true },
    metadata: { type: Object, default: {} },
    createdAt: { type: Date, default: Date.now },
  },
  { timestamps: false }
);

const pushSubscriptionSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    endpoint: { type: String, required: true, unique: true },
    expirationTime: { type: Number, default: null },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    },
    userAgent: { type: String, default: '' },
  },
  { timestamps: true }
);

const productSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    model: { type: String, required: true },
    description: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR' },
    stock: { type: Number, required: true, min: 0, default: 0 },
    active: { type: Boolean, default: true },
    specs: { type: Array, default: [] },
  },
  { timestamps: true }
);

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    items: { type: Array, required: true },
    totalAmount: { type: Number, required: true },
    currency: { type: String, default: 'INR' },
    status: { type: String, default: 'awaiting_payment', index: true },
    paymentStatus: { type: String, default: 'pending', index: true },
    paymentProviderOrderId: { type: String, default: null },
    paymentId: { type: String, default: null },
    checkoutExpiresAt: { type: Date, default: null, index: true },
    shippingAddress: { type: Object, required: true },
    trackingNumber: { type: String, default: null },
  },
  { timestamps: true }
);

const supportTicketSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    subject: { type: String, required: true },
    message: { type: String, required: true },
    status: { type: String, default: 'open', index: true },
    orderNumber: { type: String, default: null },
    reply: { type: String, default: null },
    repliedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

const feedbackSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    rating: { type: Number, min: 1, max: 5, default: 5 },
    category: { type: String, enum: ['general', 'app', 'monitor', 'alerts', 'other'], default: 'general' },
    message: { type: String, required: true },
    status: { type: String, enum: ['new', 'reviewed'], default: 'new', index: true },
    adminNote: { type: String, default: '' },
  },
  { timestamps: true }
);

const MongoModels = {
  User: mongoose.models.User || mongoose.model('User', userSchema),
  Device: mongoose.models.Device || mongoose.model('Device', deviceSchema),
  PairingToken: mongoose.models.PairingToken || mongoose.model('PairingToken', pairingTokenSchema),
  Reading: mongoose.models.Reading || mongoose.model('Reading', readingSchema),
  Alert: mongoose.models.Alert || mongoose.model('Alert', alertSchema),
  PasswordResetToken: mongoose.models.PasswordResetToken || mongoose.model('PasswordResetToken', passwordResetTokenSchema),
  OperationalLog: mongoose.models.OperationalLog || mongoose.model('OperationalLog', operationalLogSchema),
  PushSubscription: mongoose.models.PushSubscription || mongoose.model('PushSubscription', pushSubscriptionSchema),
  Product: mongoose.models.Product || mongoose.model('Product', productSchema),
  Order: mongoose.models.Order || mongoose.model('Order', orderSchema),
  SupportTicket: mongoose.models.SupportTicket || mongoose.model('SupportTicket', supportTicketSchema),
  Feedback: mongoose.models.Feedback || mongoose.model('Feedback', feedbackSchema),
};

// --- Local Persistent MongoDB-Compatible Fallback Store (used only when MONGODB_URI is not running in sandbox) ---
const DATA_DIR = path.resolve(process.cwd(), '.data');
const DATA_FILE = path.join(DATA_DIR, 'smartiaq_db.json');

const localStore = {
  users: [],
  devices: [],
  pairingtokens: [],
  readings: [],
  alerts: [],
  passwordresettokens: [],
  operationallogs: [],
  pushsubscriptions: [],
  products: [],
  orders: [],
  supporttickets: [],
  feedbacks: [],
};

let saveTimer = null;
function loadLocalStore() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      for (const key of Object.keys(localStore)) {
        if (Array.isArray(parsed[key])) {
          localStore[key] = parsed[key];
        }
      }
    }
  } catch (err) {
    console.error('Failed to load local store, starting fresh:', err.message);
  }
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmpFile = `${DATA_FILE}.tmp`;
      fs.writeFileSync(tmpFile, JSON.stringify(localStore), 'utf8');
      fs.renameSync(tmpFile, DATA_FILE);
    } catch (err) {
      console.error('Failed to persist local store:', err.message);
    }
  }, 80);
}

function normalizeValue(v) {
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) {
    const t = Date.parse(v);
    if (!Number.isNaN(t)) return t;
  }
  return v;
}

function matchesQuery(doc, query = {}) {
  for (const [key, cond] of Object.entries(query)) {
    const docVal = doc[key];
    if (cond && typeof cond === 'object' && !Array.isArray(cond) && !(cond instanceof Date)) {
      const normDocVal = normalizeValue(docVal);
      if ('$gte' in cond && !(normDocVal >= normalizeValue(cond.$gte))) return false;
      if ('$gt' in cond && !(normDocVal > normalizeValue(cond.$gt))) return false;
      if ('$lte' in cond && !(normDocVal <= normalizeValue(cond.$lte))) return false;
      if ('$lt' in cond && !(normDocVal < normalizeValue(cond.$lt))) return false;
      if ('$in' in cond && !cond.$in.includes(docVal)) return false;
      if ('$ne' in cond && docVal === cond.$ne) return false;
    } else if (cond instanceof Date) {
      if (normalizeValue(docVal) !== cond.getTime()) return false;
    } else {
      if (docVal !== cond) return false;
    }
  }
  return true;
}

function applySort(arr, sortSpec) {
  if (!sortSpec) return arr;
  const entries = Object.entries(sortSpec);
  return [...arr].sort((a, b) => {
    for (const [k, dir] of entries) {
      const av = normalizeValue(a[k]) ?? 0;
      const bv = normalizeValue(b[k]) ?? 0;
      if (av < bv) return dir < 0 ? 1 : -1;
      if (av > bv) return dir < 0 ? -1 : 1;
    }
    return 0;
  });
}

function cloneDoc(doc) {
  return doc ? JSON.parse(JSON.stringify(doc)) : null;
}

function createLocalCollection(collectionName, uniqueFields = []) {
  class QueryBuilder {
    constructor(items) {
      this._items = items;
      this._sort = null;
      this._limit = null;
    }
    sort(spec) {
      this._sort = spec;
      return this;
    }
    limit(n) {
      this._limit = n;
      return this;
    }
    lean() {
      return this;
    }
    async exec() {
      let res = applySort(this._items, this._sort);
      if (this._limit != null) res = res.slice(0, this._limit);
      return res.map(cloneDoc);
    }
    then(resolve, reject) {
      return this.exec().then(resolve, reject);
    }
  }

  return {
    find(query = {}) {
      const matched = localStore[collectionName].filter((d) => matchesQuery(d, query));
      return new QueryBuilder(matched);
    },
    findOne(query = {}) {
      const found = localStore[collectionName].find((d) => matchesQuery(d, query)) || null;
      const result = cloneDoc(found);
      return {
        sort(spec) {
          const matched = applySort(
            localStore[collectionName].filter((d) => matchesQuery(d, query)),
            spec
          );
          const top = cloneDoc(matched[0] || null);
          return {
            lean: async () => top,
            then: (res, rej) => Promise.resolve(top).then(res, rej),
          };
        },
        lean: async () => result,
        then: (res, rej) => Promise.resolve(result).then(res, rej),
      };
    },
    async findById(id) {
      const found = localStore[collectionName].find((d) => d._id === String(id)) || null;
      return cloneDoc(found);
    },
    async countDocuments(query = {}) {
      return localStore[collectionName].filter((d) => matchesQuery(d, query)).length;
    },
    async create(payload) {
      const docs = Array.isArray(payload) ? payload : [payload];
      const created = [];
      for (const item of docs) {
        const now = new Date().toISOString();
        const doc = {
          _id: item._id || crypto.randomUUID(),
          ...JSON.parse(JSON.stringify(item)),
          createdAt: item.createdAt ? new Date(item.createdAt).toISOString() : now,
          updatedAt: item.updatedAt ? new Date(item.updatedAt).toISOString() : now,
        };
        for (const fields of uniqueFields) {
          const conflict = localStore[collectionName].find((existing) =>
            fields.every((f) => normalizeValue(existing[f]) === normalizeValue(doc[f]))
          );
          if (conflict) {
            const err = new Error(`E11000 duplicate key error on ${collectionName}`);
            err.code = 11000;
            throw err;
          }
        }
        localStore[collectionName].push(doc);
        created.push(cloneDoc(doc));
      }
      scheduleSave();
      return Array.isArray(payload) ? created : created[0];
    },
    async insertMany(docs) {
      return this.create(docs);
    },
    async updateOne(query, update) {
      const idx = localStore[collectionName].findIndex((d) => matchesQuery(d, query));
      if (idx === -1) return { matchedCount: 0, modifiedCount: 0 };
      const target = localStore[collectionName][idx];
      const setObj = update.$set || (Object.keys(update).some((key) => key.startsWith('$')) ? {} : update);
      Object.assign(target, JSON.parse(JSON.stringify(setObj)), { updatedAt: new Date().toISOString() });
      for (const [key, increment] of Object.entries(update.$inc || {})) {
        target[key] = (Number(target[key]) || 0) + Number(increment);
      }
      scheduleSave();
      return { matchedCount: 1, modifiedCount: 1 };
    },
    async findOneAndUpdate(query, update) {
      const idx = localStore[collectionName].findIndex((d) => matchesQuery(d, query));
      if (idx === -1) return null;
      const target = localStore[collectionName][idx];
      const setObj = update.$set || (Object.keys(update).some((key) => key.startsWith('$')) ? {} : update);
      Object.assign(target, JSON.parse(JSON.stringify(setObj)), { updatedAt: new Date().toISOString() });
      for (const [key, increment] of Object.entries(update.$inc || {})) {
        target[key] = (Number(target[key]) || 0) + Number(increment);
      }
      scheduleSave();
      return cloneDoc(target);
    },
    async deleteOne(query) {
      const idx = localStore[collectionName].findIndex((d) => matchesQuery(d, query));
      if (idx === -1) return { deletedCount: 0 };
      localStore[collectionName].splice(idx, 1);
      scheduleSave();
      return { deletedCount: 1 };
    },
    async deleteMany(query = {}) {
      const before = localStore[collectionName].length;
      localStore[collectionName] = localStore[collectionName].filter((d) => !matchesQuery(d, query));
      const deletedCount = before - localStore[collectionName].length;
      if (deletedCount > 0) scheduleSave();
      return { deletedCount };
    },
  };
}

const LocalModels = {
  User: createLocalCollection('users', [['email']]),
  Device: createLocalCollection('devices', [['deviceId']]),
  PairingToken: createLocalCollection('pairingtokens', [['codeHash']]),
  Reading: createLocalCollection('readings', [['deviceId', 'timestamp']]),
  Alert: createLocalCollection('alerts'),
  PasswordResetToken: createLocalCollection('passwordresettokens', [['tokenHash']]),
  OperationalLog: createLocalCollection('operationallogs'),
  PushSubscription: createLocalCollection('pushsubscriptions', [['endpoint']]),
  Product: createLocalCollection('products', [['slug']]),
  Order: createLocalCollection('orders', [['orderNumber']]),
  SupportTicket: createLocalCollection('supporttickets'),
  Feedback: createLocalCollection('feedbacks'),
};

export async function connectDatabase() {
  const uri = process.env.MONGODB_URI?.trim();
  const dbName = getConfiguredDbName();
  const isProduction = isProductionEnv();
  if (uri) {
    try {
      await mongoose.connect(uri, {
        dbName,
        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 5000,
        heartbeatFrequencyMS: 5000,
      });
      usingMongo = true;
      console.log(`Connected to MongoDB via MONGODB_URI (database: ${mongoose.connection.name})`);
      return { engine: 'mongodb' };
    } catch (err) {
      // Some Atlas clusters reject TLS for the SRV hostname aliases (e.g. ac-xxxx-shard-00-00.*)
      // with "tlsv1 alert internal error" while accepting the canonical replica-set hostnames.
      // Resolve the canonical hostnames via an unauthenticated hello and retry with those.
      let detail = err.message;
      if (isTlsAlertError(err) && !err.__sniRetryDone) {
        try {
          const canonicalUri = await resolveCanonicalAtlasUri(uri);
          if (canonicalUri) {
            console.warn('Retrying MongoDB connection with canonical Atlas hostnames.');
            try {
              await mongoose.connect(canonicalUri, {
                dbName,
                serverSelectionTimeoutMS: 8000,
                connectTimeoutMS: 8000,
                heartbeatFrequencyMS: 5000,
              });
            } catch (retryErr) {
              let retryDetail = retryErr.message;
              const servers = retryErr?.reason?.servers;
              if (servers && typeof servers.forEach === 'function') {
                const nodeErrors = [];
                servers.forEach((desc) => {
                  const msg = desc?.error?.message || desc?.type || '';
                  if (msg) nodeErrors.push(`${desc.address || 'node'}: ${String(msg).split('\n')[0]}`);
                });
                if (nodeErrors.length) retryDetail = `${retryDetail} (${nodeErrors.join('; ')})`;
              }
              throw new Error(retryDetail);
            }
            usingMongo = true;
            console.log(`Connected to MongoDB via MONGODB_URI (database: ${mongoose.connection.name})`);
            return { engine: 'mongodb' };
          }
        } catch (retryErr) {
          detail = `${detail} | canonical retry: ${retryErr.message}`;
        }
      }
      if (isProduction) {
        // Never silently serve an ephemeral local store in production
        throw new Error(`Could not connect to MONGODB_URI: ${detail}`);
      }
      console.warn('Could not connect to MONGODB_URI, falling back to local persistent document store:', detail);
    }
  } else {
    try {
      await mongoose.connect('mongodb://127.0.0.1:27017/smart_iaq', { serverSelectionTimeoutMS: 800 });
      usingMongo = true;
      console.log('Connected to local MongoDB at 127.0.0.1:27017');
      return { engine: 'mongodb' };
    } catch {
      // Expected in container preview without mongod daemon
    }
  }

  if (isProduction) {
    // Production requires a real database; never fall back to the ephemeral local store.
    throw new Error('MONGODB_URI is not set. In production the app requires MongoDB (set MONGODB_URI).');
  }
  loadLocalStore();
  usingMongo = false;
  console.log('Using local persistent document store (.data/smartiaq_db.json). Set MONGODB_URI to connect external MongoDB.');
  return { engine: 'local_document_store' };
}

function isTlsAlertError(err) {
  const parts = [err?.message || '', err?.cause?.message || ''];
  const servers = err?.reason?.servers;
  if (servers && typeof servers.forEach === 'function') {
    servers.forEach((desc) => {
      if (desc?.error?.message) parts.push(desc.error.message);
      if (desc?.error?.cause?.message) parts.push(desc.error.cause.message);
    });
  }
  return /TLSV1_ALERT_INTERNAL_ERROR|alert number 80|tlsv1 alert internal/i.test(parts.join(' '));
}

// For an Atlas mongodb+srv:// URI whose SRV hostnames are rejected at the TLS layer,
// discover the canonical shard hostnames (e.g. mtm-aws-aps1-1-m0-19-shard-00-00.uxrhl.mongodb.net)
// by following the recursive DNS answer chain (some alias A records are plain A records, so a
// plain A lookup loses the canonical name; a recursive resolver such as Google DoH returns it).
async function discoverCanonicalHost(aliasHost) {
  const endpoint = `https://dns.google/resolve?name=${encodeURIComponent(aliasHost)}&type=A`;
  const res = await fetch(endpoint, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) return null;
  const data = await res.json();
  const answers = Array.isArray(data.Answer) ? data.Answer : [];
  // The canonical MongoDB hostname is the first answer whose type is A/AAAA/CNAME and name is under mongodb.net
  for (const answer of answers) {
    if (typeof answer.data === 'string' && answer.data.endsWith('.mongodb.net.')) {
      return answer.data.replace(/\.$/, '');
    }
  }
  return null;
}

async function resolveCanonicalAtlasUri(srvUri) {
  const match = /^mongodb\+srv:\/\/([^@]+@)?([^/?]+)(\/?[^?]*)?(\?.*)?$/.exec(srvUri);
  if (!match) return null;
  const credentials = match[1] || '';
  const srvHost = match[2];
  const dbPath = match[3] && match[3] !== '/' ? match[3] : '/';
  const query = match[4] || '';

  const srvRecords = await dns.promises
    .resolveSrv(`_mongodb._tcp.${srvHost}`)
    .catch(() => []);
  if (!srvRecords.length) return null;

  let txtOptions = '';
  try {
    const txt = await dns.promises.resolveTxt(srvHost);
    txtOptions = txt.flat().join('&').replace(/^&+|&+$/g, '');
  } catch {
    // TXT record is optional
  }

  const canonicalHosts = [];
  for (const record of srvRecords) {
    const canonical = await discoverCanonicalHost(record.name).catch(() => null);
    if (canonical) canonicalHosts.push(`${canonical}:${record.port}`);
  }
  if (canonicalHosts.length === 0) return null;

  // Validate that at least one canonical host accepts a TLS/Mongo handshake before using it.
  for (const hostPort of canonicalHosts) {
    const probe = new MongoClient(`mongodb://${hostPort}/?directConnection=true&tls=true`, {
      serverSelectionTimeoutMS: 6000,
      connectTimeoutMS: 6000,
    });
    try {
      await probe.connect();
      const hello = await probe.db('admin').command({ hello: 1 });
      await probe.close().catch(() => {});
      if (Array.isArray(hello.hosts) && hello.hosts.length > 0) {
        // The SRV TXT replicaSet name can be stale after an Atlas maintenance event;
        // trust the set name reported by the live node instead.
        const queryParts = [
          txtOptions.replace(/(^|&)replicaSet=[^&]*/g, '').replace(/^&+|&+$/g, ''),
          query.replace(/^\?/, '').replace(/(^|&)replicaSet=[^&]*/g, '').replace(/^&+|&+$/g, ''),
          hello.setName ? `replicaSet=${hello.setName}` : '',
        ]
          .filter(Boolean)
          .join('&');
        return `mongodb://${credentials}${hello.hosts.join(',')}${dbPath}${queryParts ? `?${queryParts}` : ''}`;
      }
    } catch {
      await probe.close().catch(() => {});
    }
  }
  return null;
}

// Probe a MongoDB URI (e.g. Atlas) and report what is visible in it: the cluster's
// connection status (ok / paused) plus every collection with its document count.
// Returns { ok, nodes, collections } and throws a descriptive Error on failure.
export async function inspectDatabase(uri, options = {}) {
  const timeoutMS = options.serverSelectionTimeoutMS ?? 8000;
  const dbNameHint = options.dbName || getConfiguredDbName();
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: timeoutMS, connectTimeoutMS: timeoutMS });
  const describeNodes = () => {
    const servers = client.topology?.description?.servers;
    if (!servers) return [];
    return Array.from(servers.values()).map(
      (d) => `${d.address} [${d.type}]${d.error ? ` ${String(d.error.message).split('\n')[0]}` : ''}`,
    );
  };

  try {
    await client.connect();
    const nodes = describeNodes();
    const admin = client.db('admin');
    let hello = null;
    try {
      hello = await admin.command({ hello: 1 });
    } catch {
      // hello may be restricted; not fatal for listing databases
    }
    const { databases } = await admin.command({ listDatabases: 1, nameOnly: true });
    const collections = [];
    for (const info of databases.filter((d) => !['admin', 'local', 'config'].includes(d.name))) {
      const names = await client.db(info.name).listCollections({}, { nameOnly: true }).toArray();
      const withCounts = await Promise.all(
        names.map(async (c) => ({
          name: c.name,
          count: await client.db(info.name).collection(c.name).estimatedDocumentCount(),
        })),
      );
      collections.push({ database: info.name, collections: withCounts });
    }
    return { ok: true, dbNameHint, hello: hello ? { isWritablePrimary: hello.isWritablePrimary, setName: hello.setName, localTime: hello.localTime } : null, nodes, collections };
  } catch (err) {
    const nodes = describeNodes();
    const head = String(err.message || err).split('\n')[0];
    const cause = err.cause?.message ? ` | cause: ${String(err.cause.message).split('\n')[0]}` : '';
    const detail = nodes.length ? ` | nodes: ${nodes.join('; ')}` : '';
    throw new Error(`${head}${cause}${detail}`);
  } finally {
    await client.close().catch(() => {});
  }
}

export function getDbEngine() {
  return usingMongo ? 'mongodb' : 'local_document_store';
}

export function getDatabaseName() {
  return usingMongo ? mongoose.connection.name : null;
}

export function getModels() {
  return usingMongo ? MongoModels : LocalModels;
}

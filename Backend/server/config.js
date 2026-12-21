// Configuration data for Smart IAQ units, sensor bounds, freshness intervals, and default alert rules.
// Per PRD Sections 26-30 & 52, thresholds and units are centralized configuration rather than scattered UI assumptions.

export const REPORTING_INTERVAL_SECONDS = 60;

export const FRESHNESS_RULES = {
  onlineMaxAgeMs: 3 * 60 * 1000,   // <= 3 minutes (reporting interval + tolerance)
  staleMaxAgeMs: 15 * 60 * 1000,   // > 3 min and <= 15 min -> stale; > 15 min -> offline
};

export const HARDWARE_MODELS = {
  'IAQ-Mini-v1': {
    label: 'Smart IAQ Mini (v1)',
    supportedMetrics: ['pm25', 'vocIndex', 'co2'],
    vocField: 'vocIndex',
    vocUnit: 'Index',
    vocLabel: 'VOC Index',
    providesBattery: false,
    providesSignal: true,
    providesFirmware: true,
  },
  'IAQ-Pro-v1': {
    label: 'Smart IAQ Pro (v1)',
    supportedMetrics: ['pm25', 'voc', 'co2'],
    vocField: 'voc',
    vocUnit: 'ppb',
    vocLabel: 'TVOC',
    providesBattery: true,
    providesSignal: true,
    providesFirmware: true,
  },
};

export const METRIC_DEFINITIONS = {
  pm25: {
    key: 'pm25',
    label: 'PM2.5',
    fullName: 'Fine Particulate Matter',
    unit: 'µg/m³',
    precision: 1,
    minValid: 0,
    maxValid: 1000,
    normalMax: 15,
    elevatedMax: 35,
    defaultAlertThreshold: 35,
    minConfigurableThreshold: 10,
    maxConfigurableThreshold: 150,
    defaultRecoveryThreshold: 20,
    description: 'Airborne particles 2.5 micrometres or smaller from cooking, smoke, or dust.',
  },
  vocIndex: {
    key: 'vocIndex',
    label: 'VOC Index',
    fullName: 'Volatile Organic Compounds (Index)',
    unit: 'Index',
    precision: 0,
    minValid: 1,
    maxValid: 500,
    normalMax: 150,
    elevatedMax: 250,
    defaultAlertThreshold: 250,
    minConfigurableThreshold: 120,
    maxConfigurableThreshold: 450,
    defaultRecoveryThreshold: 160,
    description: 'Sensor-specific VOC index (1–500 scale) reflecting changes from cleaning products, paints, or cooking.',
  },
  voc: {
    key: 'voc',
    label: 'TVOC',
    fullName: 'Total Volatile Organic Compounds',
    unit: 'ppb',
    precision: 0,
    minValid: 0,
    maxValid: 60000,
    normalMax: 250,
    elevatedMax: 500,
    defaultAlertThreshold: 500,
    minConfigurableThreshold: 150,
    maxConfigurableThreshold: 2000,
    defaultRecoveryThreshold: 300,
    description: 'Total volatile organic compounds concentration measured in parts per billion (ppb).',
  },
  co2: {
    key: 'co2',
    label: 'CO₂',
    fullName: 'Carbon Dioxide',
    unit: 'ppm',
    precision: 0,
    minValid: 350,
    maxValid: 10000,
    normalMax: 1000,
    elevatedMax: 1500,
    defaultAlertThreshold: 1200,
    minConfigurableThreshold: 800,
    maxConfigurableThreshold: 3000,
    defaultRecoveryThreshold: 900,
    description: 'Indoor carbon dioxide concentration in parts per million (ppm); an indicator of room ventilation.',
  },
};

export const DEFAULT_ALERT_RULES = {
  pm25: { enabled: true, threshold: 35, recoveryThreshold: 20, persistenceMinutes: 3, recoveryMinutes: 2 },
  vocIndex: { enabled: true, threshold: 250, recoveryThreshold: 160, persistenceMinutes: 3, recoveryMinutes: 2 },
  voc: { enabled: true, threshold: 500, recoveryThreshold: 300, persistenceMinutes: 3, recoveryMinutes: 2 },
  co2: { enabled: true, threshold: 1200, recoveryThreshold: 900, persistenceMinutes: 5, recoveryMinutes: 3 },
};

export function computeFreshness(device, now = Date.now()) {
  if (device.status === 'disabled') return 'disabled';
  if (!device.lastSeenAt) return 'pending_first_reading';
  const ageMs = now - new Date(device.lastSeenAt).getTime();
  if (ageMs <= FRESHNESS_RULES.onlineMaxAgeMs) return 'online';
  if (ageMs <= FRESHNESS_RULES.staleMaxAgeMs) return 'stale';
  return 'offline';
}

export function evaluateMetricStatus(metricKey, value, isSuspect = false) {
  if (isSuspect) return 'Suspect';
  if (value === null || value === undefined || Number.isNaN(Number(value))) return 'Unavailable';
  const def = METRIC_DEFINITIONS[metricKey];
  if (!def) return 'Unavailable';
  if (value <= def.normalMax) return 'Normal';
  if (value <= def.elevatedMax) return 'Elevated';
  return 'High';
}

export function maskDeviceId(deviceId) {
  if (!deviceId || deviceId.length < 6) return 'IAQ-••••';
  return `${deviceId.slice(0, 4)}••••${deviceId.slice(-4)}`;
}

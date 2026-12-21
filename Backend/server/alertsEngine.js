import { DEFAULT_ALERT_RULES, METRIC_DEFINITIONS, maskDeviceId } from './config.js';
import { getModels } from './db.js';
import { sendPushToUser } from './push.js';
import { sendEmailAlert, sendSmsAlert } from './alertDelivery.js';

// Evaluates alert rules after a valid (non-suspect) reading is accepted.
// Enforces persistence duration, hysteresis recovery boundary, and deduplication per PRD Section 52.
export async function evaluateAlertsForReading(device, reading) {
  if (!device || !device.ownerUserId || !reading || reading.isSuspect) {
    return;
  }

  const { Alert, Reading, User, OperationalLog } = getModels();
  const owner = await User.findById(device.ownerUserId);
  if (!owner || owner.accountStatus === 'deleted') return;

  const rules = {
    ...DEFAULT_ALERT_RULES,
    ...(device.alertRules || {}),
  };

  const metricsToCheck = device.capabilities || ['pm25', device.vocMode || 'vocIndex', 'co2'];

  for (const metric of metricsToCheck) {
    const val = reading[metric];
    if (val === null || val === undefined || typeof val !== 'number') continue;

    const rule = rules[metric] || DEFAULT_ALERT_RULES[metric];
    const def = METRIC_DEFINITIONS[metric];
    if (!rule || !def || !rule.enabled) continue;

    const threshold = Number(rule.threshold ?? def.defaultAlertThreshold);
    const recoveryThreshold = Number(rule.recoveryThreshold ?? def.defaultRecoveryThreshold);
    const persistenceMs = Number(rule.persistenceMinutes ?? 3) * 60 * 1000;
    const recoveryMs = Number(rule.recoveryMinutes ?? 2) * 60 * 1000;

    const existingActive = await Alert.findOne({
      deviceId: device.deviceId,
      metric,
      state: { $in: ['active', 'acknowledged'] },
    }).lean();

    if (val > threshold) {
      if (existingActive) {
        // Deduplicate: update existing active alert with latest observation & peak
        const openedTime = new Date(existingActive.openedAt).getTime();
        const obsTime = new Date(reading.timestamp).getTime();
        const durationMinutes = Math.max(0, Math.round((obsTime - openedTime) / 60000));
        await Alert.updateOne(
          { _id: existingActive._id },
          {
            $set: {
              observedValue: val,
              peakValue: Math.max(existingActive.peakValue || val, val),
              lastObservedAt: new Date(reading.timestamp),
              durationMinutes,
              severity: val > def.elevatedMax ? 'high' : 'elevated',
            },
          }
        );
      } else {
        // Check persistence: verify recent valid readings within the persistence window also exceeded threshold
        const windowStart = new Date(new Date(reading.timestamp).getTime() - persistenceMs);
        const recentReadings = await Reading.find({
          deviceId: device.deviceId,
          isSuspect: false,
          timestamp: { $gte: windowStart, $lte: new Date(reading.timestamp) },
        })
          .sort({ timestamp: 1 })
          .lean();

        const validReadings = recentReadings.filter((r) => typeof r[metric] === 'number');
        const allBreaching = validReadings.length >= 2 && validReadings.every((r) => r[metric] > threshold);
        const spanMs =
          validReadings.length >= 2
            ? new Date(validReadings[validReadings.length - 1].timestamp).getTime() -
              new Date(validReadings[0].timestamp).getTime()
            : 0;

        if (allBreaching && spanMs >= Math.min(persistenceMs * 0.5, 60000)) {
          const deliveryLog = [];
          if (owner.preferences?.inAppAlerts !== false) {
            deliveryLog.push({ channel: 'in_app', status: 'delivered', timestamp: new Date().toISOString() });
          } else {
            deliveryLog.push({ channel: 'in_app', status: 'disabled_by_user', timestamp: new Date().toISOString() });
          }

          if (owner.preferences?.emailAlerts) {
            if (!owner.emailVerified) {
              deliveryLog.push({ channel: 'email', status: 'skipped_unverified_email', timestamp: new Date().toISOString() });
            } else {
              deliveryLog.push({ channel: 'email', status: 'queued', timestamp: new Date().toISOString() });
            }
          } else {
            deliveryLog.push({ channel: 'email', status: 'disabled_by_user', timestamp: new Date().toISOString() });
          }

          if (owner.preferences?.smsAlerts) {
            deliveryLog.push({
              channel: 'sms',
              status: owner.preferences?.phoneNumber ? 'queued' : 'skipped_missing_phone',
              timestamp: new Date().toISOString(),
            });
          } else {
            deliveryLog.push({ channel: 'sms', status: 'disabled_by_user', timestamp: new Date().toISOString() });
          }

          const pushEnabled = Boolean(owner.preferences?.pushAlerts);
          deliveryLog.push({
            channel: 'mobile_push',
            status: pushEnabled ? 'queued' : 'disabled_by_user',
            timestamp: new Date().toISOString(),
          });

          const createdAlert = await Alert.create({
            deviceId: device.deviceId,
            ownerUserId: String(owner._id),
            metric,
            unit: def.unit,
            threshold,
            recoveryThreshold,
            observedValue: val,
            peakValue: val,
            severity: val > def.elevatedMax ? 'high' : 'elevated',
            state: 'active',
            read: false,
            openedAt: new Date(validReadings[0].timestamp),
            lastObservedAt: new Date(reading.timestamp),
            resolvedAt: null,
            durationMinutes: Math.max(1, Math.round(spanMs / 60000)),
            notificationDelivery: deliveryLog,
          });

          await OperationalLog.create({
            category: 'alert',
            outcome: 'opened',
            deviceIdMasked: maskDeviceId(device.deviceId),
            message: `Confirmed ${metric} alert opened (${val} ${def.unit} > ${threshold} ${def.unit}).`,
            metadata: { metric, deliveryLog },
          });

          const metricLabel = def.label || metric;
          const dispatches = [];
          if (owner.preferences?.emailAlerts && owner.emailVerified) {
            dispatches.push({
              channel: 'email',
              send: () => sendEmailAlert({
                email: owner.email,
                deviceName: device.friendlyName || 'Your monitor',
                metricLabel,
                value: val,
                unit: def.unit,
                threshold,
                recoveryThreshold,
              }),
            });
          }
          if (owner.preferences?.smsAlerts && owner.preferences?.phoneNumber) {
            dispatches.push({
              channel: 'sms',
              send: () => sendSmsAlert({
                phoneNumber: owner.preferences.phoneNumber,
                deviceName: device.friendlyName || 'Your monitor',
                metricLabel,
                value: val,
                unit: def.unit,
                threshold,
                recoveryThreshold,
              }),
            });
          }
          if (pushEnabled) {
            dispatches.push({
              channel: 'mobile_push',
              send: () => sendPushToUser(String(owner._id), {
                title: `Smart IAQ Alert: ${metricLabel} ${val > def.elevatedMax ? 'High' : 'Elevated'}`,
                body: `${device.friendlyName || 'Your monitor'}: ${metricLabel} at ${val} ${def.unit} (threshold ${threshold} ${def.unit}). Ventilate to bring levels below ${recoveryThreshold} ${def.unit}.`,
                tag: `smart-iaq-${device.deviceId}-${metric}`,
                url: '/?view=alerts',
                severity: val > def.elevatedMax ? 'high' : 'elevated',
                alertId: String(createdAlert._id),
                deviceId: device.deviceId,
              }),
            });
          }

          if (dispatches.length > 0) {
            setImmediate(() => {
              Promise.all(dispatches.map(async ({ channel, send }) => {
                try {
                  const result = await send();
                  return { channel, status: result.status, timestamp: new Date().toISOString() };
                } catch (err) {
                  console.error(`${channel} alert dispatch error:`, err.message);
                  return { channel, status: 'delivery_failed', timestamp: new Date().toISOString() };
                }
              }))
                .then(async (results) => {
                  const resultMap = new Map(results.map((result) => [result.channel, result]));
                  const nextLog = deliveryLog.map((entry) => resultMap.get(entry.channel) || entry);
                  await Alert.updateOne({ _id: createdAlert._id }, { $set: { notificationDelivery: nextLog } });
                })
                .catch((err) => {
                  console.error('Alert notification dispatch error:', err.message);
                });
            });
          }
        }
      }
    } else if (existingActive && val <= recoveryThreshold) {
      // Check recovery boundary duration before resolving
      const windowStart = new Date(new Date(reading.timestamp).getTime() - recoveryMs);
      const recentReadings = await Reading.find({
        deviceId: device.deviceId,
        isSuspect: false,
        timestamp: { $gte: windowStart, $lte: new Date(reading.timestamp) },
      })
        .sort({ timestamp: 1 })
        .lean();

      const validReadings = recentReadings.filter((r) => typeof r[metric] === 'number');
      const allRecovered = validReadings.length >= 2 && validReadings.every((r) => r[metric] <= recoveryThreshold);

      if (allRecovered) {
        const openedTime = new Date(existingActive.openedAt).getTime();
        const resTime = new Date(reading.timestamp).getTime();
        await Alert.updateOne(
          { _id: existingActive._id },
          {
            $set: {
              state: 'resolved',
              observedValue: val,
              resolvedAt: new Date(reading.timestamp),
              lastObservedAt: new Date(reading.timestamp),
              durationMinutes: Math.max(1, Math.round((resTime - openedTime) / 60000)),
            },
          }
        );

        await OperationalLog.create({
          category: 'alert',
          outcome: 'resolved',
          deviceIdMasked: maskDeviceId(device.deviceId),
          message: `Alert resolved for ${metric} (${val} ${def.unit} <= ${recoveryThreshold} ${def.unit}).`,
          metadata: { metric },
        });
      }
    }
  }
}

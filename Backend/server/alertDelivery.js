function deliveryResult(status) {
  return { status, timestamp: new Date().toISOString() };
}

export async function sendEmailAlert({ email, deviceName, metricLabel, value, unit, threshold, recoveryThreshold }) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.ALERT_FROM_EMAIL?.trim();
  if (!apiKey || !from) return deliveryResult('skipped_provider_unconfigured');

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [email],
        subject: `Smart IAQ alert: ${metricLabel} elevated`,
        text: `${deviceName}: ${metricLabel} is ${value} ${unit}, above your threshold of ${threshold} ${unit}. The alert recovers below ${recoveryThreshold} ${unit}.`,
      }),
    });
    if (!response.ok) console.error('Alert email provider returned status:', response.status);
    return deliveryResult(response.ok ? 'delivered' : 'delivery_failed');
  } catch (err) {
    console.error('Alert email delivery failed:', err.message);
    return deliveryResult('delivery_failed');
  }
}

export async function sendSmsAlert({ phoneNumber, deviceName, metricLabel, value, unit, threshold, recoveryThreshold }) {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const from = process.env.TWILIO_FROM_NUMBER?.trim();
  if (!accountSid || !authToken || !from) return deliveryResult('skipped_provider_unconfigured');

  try {
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        To: phoneNumber,
        From: from,
        Body: `Smart IAQ: ${deviceName} ${metricLabel} is ${value} ${unit}, above ${threshold} ${unit}. Recovery below ${recoveryThreshold} ${unit}.`,
      }),
    });
    if (!response.ok) console.error('Alert SMS provider returned status:', response.status);
    return deliveryResult(response.ok ? 'delivered' : 'delivery_failed');
  } catch (err) {
    console.error('Alert SMS delivery failed:', err.message);
    return deliveryResult('delivery_failed');
  }
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { api } from './api.js';

let swInitialized = false;

export function registerServiceWorker() {
  if (swInitialized || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  swInitialized = true;
  try {
    registerSW({
      immediate: true,
      onRegisteredSW() {
        // Service worker active for offline caching and push events
      },
      onRegisterError(err) {
        console.warn('Service worker registration skipped:', err?.message || err);
      },
    });
  } catch (err) {
    console.warn('Service worker initialization skipped:', err?.message || err);
  }
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function getStandaloneStatus() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches === true ||
    window.navigator?.standalone === true
  );
}

function detectIOS() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(() => getStandaloneStatus());
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [installStatus, setInstallStatus] = useState('');
  const isIOS = detectIOS();

  useEffect(() => {
    const mq = window.matchMedia?.('(display-mode: standalone)');
    const handleDisplayChange = () => setIsInstalled(getStandaloneStatus());
    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setInstallModalOpen(false);
      setInstallStatus('installed');
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    mq?.addEventListener?.('change', handleDisplayChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
      mq?.removeEventListener?.('change', handleDisplayChange);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (isInstalled) {
      setInstallStatus('already_installed');
      return { outcome: 'already_installed' };
    }
    if (deferredPrompt) {
      try {
        deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice?.outcome === 'accepted') {
          setDeferredPrompt(null);
          setIsInstalled(true);
          setInstallStatus('installed');
          return { outcome: 'accepted' };
        }
        return { outcome: choice?.outcome || 'dismissed' };
      } catch {
        setInstallModalOpen(true);
        return { outcome: 'guide' };
      }
    }
    setInstallModalOpen(true);
    return { outcome: 'guide' };
  }, [deferredPrompt, isInstalled]);

  return {
    isInstalled,
    isIOS,
    canPromptNative: Boolean(deferredPrompt),
    installModalOpen,
    installStatus,
    openInstallModal: () => setInstallModalOpen(true),
    closeInstallModal: () => setInstallModalOpen(false),
    promptInstall,
  };
}

async function getReadySWWithTimeout(timeoutMs = 2500) {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]);
  } catch {
    return null;
  }
}

async function showLocalNotification(title, body, data = {}) {
  const options = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: data.tag || 'smart-iaq-alert',
    renotify: true,
    vibrate: [200, 100, 200],
    data: { url: '/?view=alerts', ...data },
  };
  const reg = await getReadySWWithTimeout(1200);
  if (reg && typeof reg.showNotification === 'function') {
    await reg.showNotification(title, options);
    return true;
  }
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    new Notification(title, options);
    return true;
  }
  return false;
}

function requestPermissionCompatible() {
  return new Promise((resolve) => {
    try {
      const maybePromise = Notification.requestPermission((result) => resolve(result));
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(resolve).catch(() => resolve('denied'));
      }
    } catch {
      resolve('denied');
    }
  });
}

export function usePushNotifications({ user, onPreferencesUpdated }) {
  const notificationsSupported = typeof window !== 'undefined' && 'Notification' in window;
  const isIOS = detectIOS();
  const isStandalone = getStandaloneStatus();
  const needsIOSHomeScreenForPush = isIOS && !isStandalone && !notificationsSupported;
  const pushManagerSupported =
    notificationsSupported && 'serviceWorker' in navigator && 'PushManager' in window;

  const [permission, setPermission] = useState(() =>
    notificationsSupported ? Notification.permission : 'unsupported'
  );
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [subscriptionsCount, setSubscriptionsCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const seenAlertIdsRef = useRef(null);
  const vapidKeyRef = useRef(null);

  const syncStatus = useCallback(async () => {
    if (!user) {
      setIsSubscribed(false);
      setSubscriptionsCount(0);
      return;
    }
    if (notificationsSupported) {
      setPermission(Notification.permission);
    }
    try {
      const reg = await getReadySWWithTimeout(1500);
      const sub = reg?.pushManager ? await reg.pushManager.getSubscription() : null;
      const [serverStatus, keyRes] = await Promise.all([
        api.get('/push/status'),
        api.get('/push/public-key').catch(() => null),
      ]);
      if (keyRes?.publicKey) vapidKeyRef.current = keyRes.publicKey;
      setSubscriptionsCount(serverStatus.subscriptionsCount || 0);
      setIsSubscribed(Boolean(sub) || (Boolean(user.preferences?.pushAlerts) && serverStatus.subscriptionsCount > 0));
    } catch {
      setIsSubscribed(Boolean(user.preferences?.pushAlerts));
    }
  }, [user, notificationsSupported]);

  useEffect(() => {
    syncStatus();
  }, [syncStatus]);

  const enableMobileNotifications = useCallback(async () => {
    if (isIOS && !isStandalone && !notificationsSupported) {
      setError('On iPhone/iPad, tap Share → Add to Home Screen, then open Smart IAQ from your Home Screen to allow notifications.');
      return false;
    }
    if (!notificationsSupported) {
      setError('Notifications are not supported in this browser. Try Chrome on Android or Safari (Home Screen) on iOS.');
      return false;
    }

    setError('');
    setStatusMsg('');

    // IMPORTANT: invoke Notification.requestPermission() synchronously inside the tap gesture
    // before any await, otherwise mobile Chrome/Safari can silently suppress the permission popup.
    let perm = Notification.permission;
    const permPromise = perm === 'default' ? requestPermissionCompatible() : Promise.resolve(perm);

    setBusy(true);
    try {
      perm = await permPromise;
      setPermission(perm);
      if (perm === 'denied') {
        setError('Notifications are blocked. Open your browser site settings (lock icon) or phone Settings → Notifications to allow Smart IAQ.');
        return false;
      }
      if (perm !== 'granted') {
        setError('Notification permission prompt was dismissed. Tap Allow notifications to try again.');
        return false;
      }

      const prefRes = await api.patch('/preferences', { pushAlerts: true }).catch(() => null);
      if (prefRes?.preferences && onPreferencesUpdated) {
        onPreferencesUpdated(prefRes.preferences);
      }

      // Immediately confirm on the device so the user sees the popup working right away
      showLocalNotification(
        'Smart IAQ Notifications Enabled',
        'You will now receive indoor air quality threshold alerts on this device.',
        { tag: 'smart-iaq-enabled' }
      ).catch(() => {});

      let registeredPush = false;
      if (pushManagerSupported) {
        const reg = await getReadySWWithTimeout(3000);
        if (reg?.pushManager) {
          let sub = await reg.pushManager.getSubscription();
          if (!sub) {
            let publicKey = vapidKeyRef.current;
            if (!publicKey) {
              const keyRes = await api.get('/push/public-key').catch(() => null);
              publicKey = keyRes?.publicKey || null;
              if (publicKey) vapidKeyRef.current = publicKey;
            }
            if (publicKey) {
              sub = await reg.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8Array(publicKey),
              });
            }
          }
          if (sub) {
            const subRes = await api.post('/push/subscribe', { subscription: sub.toJSON() });
            setSubscriptionsCount(subRes.subscriptionsCount || 1);
            if (subRes?.preferences && onPreferencesUpdated) {
              onPreferencesUpdated(subRes.preferences);
            }
            registeredPush = true;
          }
        }
      }

      setIsSubscribed(true);
      setStatusMsg(
        registeredPush
          ? 'Mobile push notifications are enabled and active on this device!'
          : 'Notifications allowed on this device. Active alerts will pop up automatically.'
      );
      return true;
    } catch (err) {
      setError(err?.message || 'Could not enable mobile notifications on this device.');
      return false;
    } finally {
      setBusy(false);
    }
  }, [isIOS, isStandalone, notificationsSupported, pushManagerSupported, onPreferencesUpdated]);

  const disableMobileNotifications = useCallback(async () => {
    setBusy(true);
    setError('');
    setStatusMsg('');
    try {
      let endpoint = null;
      const reg = await getReadySWWithTimeout(1200);
      if (reg?.pushManager) {
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          endpoint = sub.endpoint;
          await sub.unsubscribe().catch(() => {});
        }
      }
      const res = await api.delete('/push/subscribe', endpoint ? { endpoint } : {});
      setSubscriptionsCount(res.subscriptionsCount || 0);
      if (res?.preferences && onPreferencesUpdated) {
        onPreferencesUpdated(res.preferences);
      }
      setIsSubscribed(false);
      setStatusMsg('Mobile push notifications disabled on this device.');
      return true;
    } catch (err) {
      setError(err?.message || 'Could not disable mobile notifications.');
      return false;
    } finally {
      setBusy(false);
    }
  }, [onPreferencesUpdated]);

  const sendTestNotification = useCallback(async () => {
    setBusy(true);
    setError('');
    setStatusMsg('');
    try {
      const serverRes = await api.post('/push/test', {});
      if (serverRes?.delivered > 0) {
        setStatusMsg('Test mobile notification sent.');
        return true;
      }
      if (notificationsSupported && Notification.permission === 'granted') {
        await showLocalNotification(
          'Smart IAQ Test Alert',
          'Mobile notifications are enabled. Threshold alerts and recovery steps will appear here.',
          { tag: 'smart-iaq-test' }
        );
        setStatusMsg('Test notification displayed on this device.');
        return true;
      }
      setStatusMsg('Enable mobile notifications first to receive a test alert on this device.');
      return false;
    } catch (err) {
      setError(err?.message || 'Could not send test notification.');
      return false;
    } finally {
      setBusy(false);
    }
  }, [notificationsSupported]);

  const notifyNewAlertsIfEnabled = useCallback(
    (alerts) => {
      if (!Array.isArray(alerts)) return;
      if (seenAlertIdsRef.current === null) {
        seenAlertIdsRef.current = new Set(alerts.map((a) => a.id));
        return;
      }
      const newlyOpened = alerts.filter(
        (a) => !seenAlertIdsRef.current.has(a.id) && a.state === 'active' && !a.read
      );
      for (const a of alerts) {
        seenAlertIdsRef.current.add(a.id);
      }
      if (
        newlyOpened.length > 0 &&
        user?.preferences?.pushAlerts &&
        notificationsSupported &&
        Notification.permission === 'granted'
      ) {
        const latest = newlyOpened[0];
        showLocalNotification(
          `Smart IAQ Alert: ${latest.metricLabel}`,
          `${latest.deviceName}: ${latest.observedValue} ${latest.unit} (threshold ${latest.threshold} ${latest.unit}). Open Alerts for recovery steps.`,
          {
            tag: `smart-iaq-${latest.deviceId}-${latest.metric}`,
            alertId: latest.id,
            deviceId: latest.deviceId,
          }
        ).catch(() => {});
      }
    },
    [user?.preferences?.pushAlerts, notificationsSupported]
  );

  return {
    notificationsSupported,
    pushManagerSupported,
    isIOS,
    isStandalone,
    needsIOSHomeScreenForPush,
    permission,
    isEnabled: Boolean(user?.preferences?.pushAlerts) || isSubscribed,
    isSubscribed,
    subscriptionsCount,
    busy,
    error,
    statusMsg,
    enableMobileNotifications,
    disableMobileNotifications,
    sendTestNotification,
    notifyNewAlertsIfEnabled,
  };
}

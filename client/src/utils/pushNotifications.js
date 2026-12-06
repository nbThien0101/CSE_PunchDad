/**
 * Web Push & iOS 16.4+ Home Screen PWA utilities for CSE HitDad.
 *
 * Pure environment/encoding helpers accept explicit window/navigator inputs
 * so they can be unit-tested cleanly in Node without DOM globals.
 */

export const PUSH_OPT_OUT_STORAGE_KEY = 'hitdad_push_opted_out';
export const IOS_BANNER_DISMISSED_KEY = 'hitdad_ios_pwa_banner_dismissed_v1';
export const APP_VERSION = '1.3.0-pwa';

export function isIOSDevice(nav = typeof navigator !== 'undefined' ? navigator : null) {
  if (!nav) return false;
  const ua = String(nav.userAgent || '');
  const platform = String(nav.platform || '');
  const maxTouchPoints = Number(nav.maxTouchPoints || 0);

  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  // iPadOS 13+ reports Macintosh / MacIntel with touch points
  if ((platform === 'MacIntel' || /Macintosh/i.test(ua)) && maxTouchPoints > 1) {
    return true;
  }
  return false;
}

export function isStandalonePWA(
  win = typeof window !== 'undefined' ? window : null,
  nav = typeof navigator !== 'undefined' ? navigator : null
) {
  if (nav && nav.standalone === true) return true;
  if (win && typeof win.matchMedia === 'function') {
    try {
      if (win.matchMedia('(display-mode: standalone)').matches) return true;
      if (win.matchMedia('(display-mode: fullscreen)').matches) return true;
    } catch {
      // Ignore matchMedia errors
    }
  }
  return false;
}

export function isSecurePushContext(win = typeof window !== 'undefined' ? window : null) {
  if (!win) return false;
  if (typeof win.isSecureContext === 'boolean') return win.isSecureContext;
  const hostname = win.location?.hostname || '';
  return win.location?.protocol === 'https:' || hostname === 'localhost' || hostname === '127.0.0.1';
}

export function getNotificationPermission(win = typeof window !== 'undefined' ? window : null) {
  if (!win || typeof win.Notification === 'undefined') return 'unsupported';
  return win.Notification.permission || 'default';
}

/**
 * Classifies whether the current browser / device can register Web Push right now.
 * Returns one of:
 * - 'INSECURE_CONTEXT'
 * - 'IOS_NEEDS_HOME_SCREEN'
 * - 'UNSUPPORTED_IOS_VERSION'
 * - 'UNSUPPORTED_BROWSER'
 * - 'READY'
 */
export function getPushEnvironmentState(
  win = typeof window !== 'undefined' ? window : null,
  nav = typeof navigator !== 'undefined' ? navigator : null
) {
  if (!win || !nav) return 'UNSUPPORTED_BROWSER';

  const ios = isIOSDevice(nav);
  const standalone = isStandalonePWA(win, nav);

  if (!isSecurePushContext(win)) {
    return 'INSECURE_CONTEXT';
  }

  // On iOS, Web Push APIs are ONLY exposed inside a Home Screen Web App (standalone).
  if (ios && !standalone) {
    return 'IOS_NEEDS_HOME_SCREEN';
  }

  const hasServiceWorker = 'serviceWorker' in nav;
  const hasPushManager = 'PushManager' in win;
  const hasNotification = 'Notification' in win;

  if (!hasServiceWorker || !hasPushManager || !hasNotification) {
    return ios ? 'UNSUPPORTED_IOS_VERSION' : 'UNSUPPORTED_BROWSER';
  }

  return 'READY';
}

export function detectPushPlatform(
  win = typeof window !== 'undefined' ? window : null,
  nav = typeof navigator !== 'undefined' ? navigator : null
) {
  if (isIOSDevice(nav)) {
    return 'IOS_PWA';
  }
  return 'WEB';
}

export function detectDeviceName(
  win = typeof window !== 'undefined' ? window : null,
  nav = typeof navigator !== 'undefined' ? navigator : null
) {
  if (!nav) return 'Web Browser';
  const ua = String(nav.userAgent || '');
  const standalone = isStandalonePWA(win, nav);

  if (/iPhone/i.test(ua)) return standalone ? 'iPhone (Web App)' : 'iPhone Safari';
  if (/iPad/i.test(ua) || (isIOSDevice(nav) && !/iPhone|iPod/i.test(ua))) {
    return standalone ? 'iPad (Web App)' : 'iPad Safari';
  }
  if (/Android/i.test(ua)) return standalone ? 'Android (Web App)' : 'Android Browser';
  if (/Mac OS X|Macintosh/i.test(ua)) {
    if (/Edg\//i.test(ua)) return 'Mac Edge';
    if (/Chrome\//i.test(ua)) return 'Mac Chrome';
    if (/Firefox\//i.test(ua)) return 'Mac Firefox';
    if (/Safari\//i.test(ua)) return 'Mac Safari';
    return 'Mac Browser';
  }
  if (/Windows/i.test(ua)) {
    if (/Edg\//i.test(ua)) return 'Windows Edge';
    if (/Chrome\//i.test(ua)) return 'Windows Chrome';
    if (/Firefox\//i.test(ua)) return 'Windows Firefox';
    return 'Windows Browser';
  }
  return standalone ? 'HitDad Web App' : 'Web Browser';
}

/**
 * Convert VAPID public key from Base64URL string to Uint8Array for PushManager.subscribe().
 */
export function urlBase64ToUint8Array(base64String) {
  const clean = String(base64String || '').trim();
  const padding = '='.repeat((4 - (clean.length % 4)) % 4);
  const base64 = (clean + padding).replace(/-/g, '+').replace(/_/g, '/');

  if (typeof atob === 'function') {
    const rawData = atob(base64);
    const output = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; i += 1) {
      output[i] = rawData.charCodeAt(i);
    }
    return output;
  }

  return new Uint8Array(Buffer.from(base64, 'base64'));
}

/**
 * Convert ArrayBuffer / Uint8Array back to Base64URL string (without '=' padding)
 * for comparing existing PushSubscription.options.applicationServerKey against VAPID key.
 */
export function uint8ArrayToBase64Url(bufferLike) {
  if (!bufferLike) return null;
  const bytes = bufferLike instanceof Uint8Array ? bufferLike : new Uint8Array(bufferLike);
  if (bytes.length === 0) return null;

  let base64;
  if (typeof btoa === 'function') {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    base64 = btoa(binary);
  } else {
    base64 = Buffer.from(bytes).toString('base64');
  }

  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function normalizeVapidKeyForCompare(key) {
  return String(key || '').trim().replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function isSubscriptionKeyMatching(subscription, vapidPublicKey) {
  if (!subscription || !vapidPublicKey) return false;
  const existingKeyBuffer = subscription.options?.applicationServerKey;
  if (!existingKeyBuffer) return true; // Browser doesn't expose key; treat as valid
  const existingKey = uint8ArrayToBase64Url(existingKeyBuffer);
  return existingKey === normalizeVapidKeyForCompare(vapidPublicKey);
}

export async function registerPushServiceWorker() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  const registration = await navigator.serviceWorker.register('/sw.js', {
    scope: '/',
    updateViaCache: 'none',
  });
  await navigator.serviceWorker.ready;
  return registration;
}

export async function getExistingBrowserSubscription() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  const registration = await navigator.serviceWorker.getRegistration('/');
  if (!registration || !registration.pushManager) return null;
  return registration.pushManager.getSubscription();
}

export function buildSubscriptionPayload(subscription) {
  const json = typeof subscription.toJSON === 'function' ? subscription.toJSON() : subscription;
  return {
    channel: 'WEB_PUSH',
    platform: detectPushPlatform(),
    deviceName: detectDeviceName(),
    appVersion: APP_VERSION,
    subscription: {
      endpoint: json.endpoint,
      keys: {
        p256dh: json.keys?.p256dh,
        auth: json.keys?.auth,
      },
    },
  };
}

export function setDevicePushOptedOut(optedOut) {
  try {
    if (optedOut) {
      localStorage.setItem(PUSH_OPT_OUT_STORAGE_KEY, '1');
    } else {
      localStorage.removeItem(PUSH_OPT_OUT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage failures in restricted contexts
  }
}

export function isDevicePushOptedOut() {
  try {
    return localStorage.getItem(PUSH_OPT_OUT_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export async function updateAppBadge(unreadCount) {
  if (typeof navigator === 'undefined') return;
  try {
    const count = Number(unreadCount) || 0;
    if (count > 0 && typeof navigator.setAppBadge === 'function') {
      await navigator.setAppBadge(count);
    } else if (count <= 0 && typeof navigator.clearAppBadge === 'function') {
      await navigator.clearAppBadge();
    }
  } catch {
    // App Badging API is optional
  }
}

export async function unregisterCurrentDeviceOnLogout(accessToken, api) {
  if (!accessToken || !api?.unregisterSubscriptionWithToken) return;
  try {
    const subscription = await getExistingBrowserSubscription();
    if (!subscription?.endpoint) return;
    await api.unregisterSubscriptionWithToken(
      { endpoint: subscription.endpoint, channel: 'WEB_PUSH' },
      accessToken
    );
  } catch {
    // Best-effort cleanup on logout
  }
}

/**
 * Resolve the in-app navigation URL for a notification item or push click payload.
 * Payment notifications targeting a session route directly to `#payment` (and auto-open
 * the VietQR modal on `?openPayment=1` for reminders/recalculations).
 */
export function resolveNotificationTargetUrl(item) {
  const rawUrl = typeof item?.url === 'string' && item.url.trim()
    ? item.url.trim()
    : (typeof item?.data?.url === 'string' ? item.data.url.trim() : '');

  const sessionMatch = rawUrl.match(/^\/sessions\/([^/?#]+)/);
  const sessionId = item?.data?.sessionId || item?.sessionId || (sessionMatch ? sessionMatch[1] : null);
  const upperType = String(item?.type || item?.data?.type || '').toUpperCase();
  const isPaymentNotification = upperType.includes('PAYMENT') || upperType.includes('BILL');

  if (isPaymentNotification && sessionId) {
    const shouldAutoOpenQr = upperType === 'PAYMENT_REMINDER' || upperType === 'PAYMENT_RECALCULATED';
    return shouldAutoOpenQr
      ? `/sessions/${sessionId}?openPayment=1#payment`
      : `/sessions/${sessionId}#payment`;
  }

  if (rawUrl.startsWith('/')) {
    return rawUrl;
  }

  if (sessionId) {
    return `/sessions/${sessionId}`;
  }

  return '/';
}

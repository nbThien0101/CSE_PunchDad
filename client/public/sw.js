/* ==========================================
   CSE HitDad - PWA & Web Push Service Worker
   Supports iOS 16.4+ Home Screen Web Apps & Desktop/Android Browsers
   ========================================== */

const DEFAULT_TITLE = 'CSE HitDad';
const DEFAULT_ICON = '/icons/icon-192.png';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

/**
 * Safely resolve notification target URL to the same origin.
 */
function resolveSafeTargetUrl(rawUrl) {
  try {
    const resolved = new URL(typeof rawUrl === 'string' && rawUrl.trim() ? rawUrl.trim() : '/', self.location.origin);
    if (resolved.origin !== self.location.origin) {
      return `${self.location.origin}/`;
    }
    return resolved.href;
  } catch {
    return `${self.location.origin}/`;
  }
}

/**
 * Parse incoming push payload defensively so iOS ALWAYS shows a notification.
 * Note: Apple Web Push revokes permission if a push event completes without showNotification().
 */
function parsePushPayload(event) {
  if (!event.data) {
    return {
      title: DEFAULT_TITLE,
      body: 'Bạn có một thông báo mới từ CSE HitDad.',
      url: '/',
      type: 'GENERAL',
      notificationId: null,
      data: {},
    };
  }

  try {
    const parsed = event.data.json();
    if (parsed && typeof parsed === 'object') {
      const nestedData = parsed.data && typeof parsed.data === 'object' ? parsed.data : {};
      return {
        title: parsed.title || DEFAULT_TITLE,
        body: parsed.body || '',
        url: parsed.url || nestedData.url || '/',
        type: parsed.type || nestedData.type || 'GENERAL',
        notificationId: parsed.notificationId || nestedData.notificationId || null,
        data: nestedData,
      };
    }
  } catch {
    // Fallback to plain text payload
  }

  try {
    const text = event.data.text();
    return {
      title: DEFAULT_TITLE,
      body: text || 'Bạn có một thông báo mới từ CSE HitDad.',
      url: '/',
      type: 'GENERAL',
      notificationId: null,
      data: {},
    };
  } catch {
    return {
      title: DEFAULT_TITLE,
      body: 'Bạn có một thông báo mới từ CSE HitDad.',
      url: '/',
      type: 'GENERAL',
      notificationId: null,
      data: {},
    };
  }
}

self.addEventListener('push', (event) => {
  const payload = parsePushPayload(event);
  const tag = payload.notificationId
    ? `hitdad-${payload.notificationId}`
    : `hitdad-${payload.type}-${Date.now()}`;

  const notificationPromise = self.registration.showNotification(payload.title, {
    body: payload.body,
    icon: DEFAULT_ICON,
    badge: DEFAULT_ICON,
    tag,
    renotify: false,
    data: {
      url: payload.url,
      notificationId: payload.notificationId,
      type: payload.type,
      ...payload.data,
    },
  });

  const badgePromise = (async () => {
    try {
      if (self.navigator && typeof self.navigator.setAppBadge === 'function') {
        await self.navigator.setAppBadge();
      }
    } catch {
      // App Badging API is optional and unsupported on some browsers.
    }
  })();

  const notifyClientsPromise = self.clients
    .matchAll({ type: 'window', includeUncontrolled: true })
    .then((windowClients) => {
      for (const client of windowClients) {
        client.postMessage({
          type: 'HITDAD_PUSH_RECEIVED',
          payload,
        });
      }
    })
    .catch(() => {});

  event.waitUntil(Promise.all([notificationPromise, badgePromise, notifyClientsPromise]));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const notifData = event.notification.data || {};
  let rawPath = typeof notifData.url === 'string' && notifData.url.trim() ? notifData.url.trim() : '/';
  const upperType = String(notifData.type || '').toUpperCase();
  const isPaymentNotification = upperType.includes('PAYMENT') || upperType.includes('BILL');
  const sessionMatch = rawPath.match(/^\/sessions\/([^/?#]+)/);
  const targetSessionId = notifData.sessionId || (sessionMatch ? sessionMatch[1] : null);

  if (isPaymentNotification && targetSessionId && (!rawPath.includes('#') || rawPath === `/sessions/${targetSessionId}`)) {
    const shouldAutoOpenQr = upperType === 'PAYMENT_REMINDER' || upperType === 'PAYMENT_RECALCULATED';
    rawPath = shouldAutoOpenQr
      ? `/sessions/${targetSessionId}?openPayment=1#payment`
      : `/sessions/${targetSessionId}#payment`;
  }

  const targetHref = resolveSafeTargetUrl(rawPath);
  const targetPath = (() => {
    try {
      const parsed = new URL(targetHref);
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    } catch {
      return '/';
    }
  })();

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(async (windowClients) => {
        for (const client of windowClients) {
          if (client.url.startsWith(self.location.origin) && 'focus' in client) {
            await client.focus();
            client.postMessage({
              type: 'HITDAD_NOTIFICATION_CLICK',
              url: targetPath,
              notificationId: notifData.notificationId || null,
              notificationType: notifData.type || null,
              sessionId: targetSessionId || null,
            });
            return;
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetHref);
        }
        return undefined;
      })
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  const applicationServerKey = event.oldSubscription?.options?.applicationServerKey;
  if (!applicationServerKey) return;

  event.waitUntil(
    self.registration.pushManager
      .subscribe({
        userVisibleOnly: true,
        applicationServerKey,
      })
      .then(async (newSubscription) => {
        const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of windowClients) {
          client.postMessage({
            type: 'HITDAD_PUSH_SUBSCRIPTION_CHANGED',
            subscription: newSubscription.toJSON(),
          });
        }
      })
      .catch(() => {})
  );
});

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  detectDeviceName,
  detectPushPlatform,
  getPushEnvironmentState,
  isIOSDevice,
  isStandalonePWA,
  isSubscriptionKeyMatching,
  resolveNotificationTargetUrl,
  uint8ArrayToBase64Url,
  urlBase64ToUint8Array,
} from '../src/utils/pushNotifications.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDir = path.resolve(__dirname, '..');

test('detects iPhone, iPad, iPadOS (MacIntel with touch), and non-iOS devices', () => {
  assert.equal(isIOSDevice({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X)' }), true);
  assert.equal(isIOSDevice({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)' }), true);
  assert.equal(isIOSDevice({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 }), true);
  assert.equal(isIOSDevice({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 0 }), false);
  assert.equal(isIOSDevice({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)' }), false);
});

test('detects standalone PWA mode across iOS navigator.standalone and display-mode media query', () => {
  assert.equal(isStandalonePWA({}, { standalone: true }), true);
  assert.equal(
    isStandalonePWA({ matchMedia: (q) => ({ matches: q === '(display-mode: standalone)' }) }, { standalone: false }),
    true
  );
  assert.equal(
    isStandalonePWA({ matchMedia: () => ({ matches: false }) }, { standalone: false }),
    false
  );
});

test('classifies iOS Safari tab vs iOS Standalone PWA vs older iOS vs Desktop browser', () => {
  const iosSafariNav = {
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
    standalone: false,
    serviceWorker: {},
  };
  const secureWin = {
    isSecureContext: true,
    matchMedia: () => ({ matches: false }),
  };

  assert.equal(getPushEnvironmentState(secureWin, iosSafariNav), 'IOS_NEEDS_HOME_SCREEN');

  // iOS 16.4+ Standalone PWA with full push APIs
  const iosPwaWin = {
    isSecureContext: true,
    matchMedia: (q) => ({ matches: q === '(display-mode: standalone)' }),
    PushManager: function PushManager() {},
    Notification: { permission: 'default' },
  };
  const iosPwaNav = { ...iosSafariNav, standalone: true };
  assert.equal(getPushEnvironmentState(iosPwaWin, iosPwaNav), 'READY');
  assert.equal(detectPushPlatform(iosPwaWin, iosPwaNav), 'IOS_PWA');
  assert.equal(detectDeviceName(iosPwaWin, iosPwaNav), 'iPhone (Web App)');

  // Older iOS (< 16.4) Standalone PWA without PushManager
  const oldIosWin = {
    isSecureContext: true,
    matchMedia: () => ({ matches: true }),
  };
  assert.equal(getPushEnvironmentState(oldIosWin, iosPwaNav), 'UNSUPPORTED_IOS_VERSION');

  // Non-HTTPS context
  assert.equal(
    getPushEnvironmentState({ isSecureContext: false, location: { protocol: 'http:', hostname: 'example.com' } }, iosPwaNav),
    'INSECURE_CONTEXT'
  );

  // Desktop Chrome
  const desktopWin = {
    isSecureContext: true,
    matchMedia: () => ({ matches: false }),
    PushManager: function PushManager() {},
    Notification: { permission: 'granted' },
  };
  const desktopNav = {
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36',
    platform: 'MacIntel',
    maxTouchPoints: 0,
    serviceWorker: {},
  };
  assert.equal(getPushEnvironmentState(desktopWin, desktopNav), 'READY');
  assert.equal(detectPushPlatform(desktopWin, desktopNav), 'WEB');
  assert.equal(detectDeviceName(desktopWin, desktopNav), 'Mac Chrome');
});

test('converts VAPID public keys between Base64URL and Uint8Array and detects key mismatches', () => {
  const sampleVapidKey = 'BK_HYU6aHDsRCGpbhREzIIrYNchnvvfo0EHUa0WtY1tkJZeKpJawVKULk76ZSbz2G9Sudg3_y7cIsXqvo7iZgcQ';
  const bytes = urlBase64ToUint8Array(sampleVapidKey);
  assert.equal(bytes.length, 65);
  assert.equal(uint8ArrayToBase64Url(bytes), sampleVapidKey);

  const matchingSub = { options: { applicationServerKey: bytes.buffer } };
  const differentSub = { options: { applicationServerKey: new Uint8Array(65).fill(7).buffer } };

  assert.equal(isSubscriptionKeyMatching(matchingSub, sampleVapidKey), true);
  assert.equal(isSubscriptionKeyMatching(differentSub, sampleVapidKey), false);
});

test('manifest.webmanifest, icons, sw.js, index.html, and vercel.json satisfy iOS 16.4+ PWA push requirements', () => {
  const manifestPath = path.join(clientDir, 'public/manifest.webmanifest');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2);

  const sizes = new Set(manifest.icons.map((icon) => icon.sizes));
  assert.ok(sizes.has('192x192'));
  assert.ok(sizes.has('512x512'));
  for (const icon of manifest.icons) {
    const iconFile = path.join(clientDir, 'public', icon.src.replace(/^\//, ''));
    assert.ok(fs.existsSync(iconFile), `Missing icon file referenced in manifest: ${icon.src}`);
  }

  const appleIconPath = path.join(clientDir, 'public/icons/apple-touch-icon.png');
  assert.ok(fs.existsSync(appleIconPath), 'Missing apple-touch-icon.png');

  const swContent = fs.readFileSync(path.join(clientDir, 'public/sw.js'), 'utf8');
  assert.match(swContent, /addEventListener\(['"]push['"]/);
  assert.match(swContent, /showNotification/);
  assert.match(swContent, /addEventListener\(['"]notificationclick['"]/);

  const html = fs.readFileSync(path.join(clientDir, 'index.html'), 'utf8');
  assert.match(html, /rel="manifest"\s+href="\/manifest\.webmanifest"/);
  assert.match(html, /name="apple-mobile-web-app-capable"\s+content="yes"/);
  assert.match(html, /rel="apple-touch-icon"/);

  const vercelConfig = JSON.parse(fs.readFileSync(path.join(clientDir, 'vercel.json'), 'utf8'));
  const swHeaderRule = vercelConfig.headers?.find((h) => h.source === '/sw.js');
  assert.ok(swHeaderRule, 'vercel.json should disable caching for /sw.js');
  assert.ok(
    swHeaderRule.headers.some((h) => h.key === 'Cache-Control' && h.value.includes('no-cache')),
    '/sw.js must have Cache-Control: no-cache'
  );
});

test('resolveNotificationTargetUrl deep-links payment notifications straight to #payment', () => {
  assert.equal(
    resolveNotificationTargetUrl({
      type: 'PAYMENT_REMINDER',
      data: { sessionId: 'sess-1', url: '/sessions/sess-1' },
    }),
    '/sessions/sess-1?openPayment=1#payment'
  );
  assert.equal(
    resolveNotificationTargetUrl({
      type: 'PAYMENT_RECALCULATED',
      data: { sessionId: 'sess-2' },
    }),
    '/sessions/sess-2?openPayment=1#payment'
  );
  assert.equal(
    resolveNotificationTargetUrl({
      type: 'PAYMENT_CONFIRMED',
      data: { sessionId: 'sess-3', url: '/sessions/sess-3' },
    }),
    '/sessions/sess-3#payment'
  );
  assert.equal(
    resolveNotificationTargetUrl({
      type: 'PAYMENT_MARKED_PAID',
      url: '/sessions/sess-4',
    }),
    '/sessions/sess-4#payment'
  );
  assert.equal(
    resolveNotificationTargetUrl({
      type: 'SESSION_BOOKED',
      data: { sessionId: 'sess-5', url: '/sessions/sess-5' },
    }),
    '/sessions/sess-5'
  );
  assert.equal(
    resolveNotificationTargetUrl({
      type: 'MEMBERSHIP_REQUEST',
      data: { url: '/members' },
    }),
    '/members'
  );
});

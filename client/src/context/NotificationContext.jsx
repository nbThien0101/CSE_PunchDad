import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { notificationsAPI } from '../services/api';
import {
  buildSubscriptionPayload,
  getExistingBrowserSubscription,
  getNotificationPermission,
  getPushEnvironmentState,
  isDevicePushOptedOut,
  isIOSDevice,
  isStandalonePWA,
  isSubscriptionKeyMatching,
  registerPushServiceWorker,
  resolveNotificationTargetUrl,
  setDevicePushOptedOut,
  updateAppBadge,
  urlBase64ToUint8Array,
} from '../utils/pushNotifications';

const NotificationContext = createContext(null);

export function NotificationProvider({ children }) {
  const { user, isClubMember } = useAuth();
  const memberUserId = isClubMember ? user?.id : null;
  const navigate = useNavigate();

  const [envState, setEnvState] = useState(() => getPushEnvironmentState());
  const [permission, setPermission] = useState(() => getNotificationPermission());
  const [pushConfig, setPushConfig] = useState(null);
  const [configLoaded, setConfigLoaded] = useState(false);

  const [currentEndpoint, setCurrentEndpoint] = useState(null);
  const [isSubscribedOnThisDevice, setIsSubscribedOnThisDevice] = useState(false);
  const [subscriptions, setSubscriptions] = useState([]);
  const [loadingPush, setLoadingPush] = useState(false);
  const [busyAction, setBusyAction] = useState(null);

  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [loadingInbox, setLoadingInbox] = useState(false);

  const hasAutoSyncedForUserRef = useRef(null);
  const inboxLoadedRef = useRef(false);

  const isIOS = useMemo(() => isIOSDevice(), []);
  const isStandalone = useMemo(() => isStandalonePWA(), []);

  // Register Service Worker early on supported environments so iOS PWA is always ready
  useEffect(() => {
    const state = getPushEnvironmentState();
    setEnvState(state);
    setPermission(getNotificationPermission());

    if (state === 'READY' || (typeof navigator !== 'undefined' && 'serviceWorker' in navigator)) {
      registerPushServiceWorker().catch(() => {
        // Non-fatal in unsupported / private browsing contexts
      });
    }
  }, []);

  const fetchPushConfig = useCallback(async () => {
    try {
      const cfg = await notificationsAPI.getConfig();
      if (cfg && !cfg.error) {
        setPushConfig(cfg);
        setConfigLoaded(true);
        return cfg;
      }
    } catch {
      // Network might be temporarily unavailable
    }
    setConfigLoaded(true);
    return null;
  }, []);

  const refreshUnreadCount = useCallback(async () => {
    if (!memberUserId) return 0;
    try {
      const data = await notificationsAPI.getUnreadCount();
      if (data && typeof data.unreadCount === 'number') {
        setUnreadCount(data.unreadCount);
        updateAppBadge(data.unreadCount);
        return data.unreadCount;
      }
    } catch {
      // Ignore transient network errors
    }
    return 0;
  }, [memberUserId]);

  const refreshInbox = useCallback(async ({ page = 1, append = false, limit = 20 } = {}) => {
    if (!memberUserId) return null;
    try {
      setLoadingInbox(true);
      const data = await notificationsAPI.list({ page, limit });
      if (data && !data.error) {
        const items = Array.isArray(data.notifications) ? data.notifications : [];
        setNotifications((prev) => {
          if (!append) return items;
          const existingIds = new Set(prev.map((item) => item.id));
          return [...prev, ...items.filter((item) => !existingIds.has(item.id))];
        });
        if (data.pagination) {
          setPagination(data.pagination);
        }
        if (typeof data.unreadCount === 'number') {
          setUnreadCount(data.unreadCount);
          updateAppBadge(data.unreadCount);
        }
        inboxLoadedRef.current = true;
        return data;
      }
    } catch {
      // Ignore transient errors
    } finally {
      setLoadingInbox(false);
    }
    return null;
  }, [memberUserId]);

  const refreshPushStatus = useCallback(async ({ autoSync = false } = {}) => {
    const nextEnvState = getPushEnvironmentState();
    const nextPermission = getNotificationPermission();
    setEnvState(nextEnvState);
    setPermission(nextPermission);

    if (!memberUserId) {
      setSubscriptions([]);
      setCurrentEndpoint(null);
      setIsSubscribedOnThisDevice(false);
      return;
    }

    setLoadingPush(true);
    try {
      const [cfg, subsData] = await Promise.all([
        fetchPushConfig(),
        notificationsAPI.getSubscriptions().catch(() => null),
      ]);

      const serverSubs = Array.isArray(subsData?.subscriptions) ? subsData.subscriptions : [];
      setSubscriptions(serverSubs);

      if (nextEnvState !== 'READY') {
        setCurrentEndpoint(null);
        setIsSubscribedOnThisDevice(false);
        return;
      }

      let browserSub = await getExistingBrowserSubscription().catch(() => null);

      let latestServerSubs = serverSubs;

      // Silently re-sync an already-granted browser subscription (e.g. after re-login or VAPID key rotation)
      if (
        autoSync
        && nextPermission === 'granted'
        && !isDevicePushOptedOut()
        && cfg?.webPushEnabled
        && cfg?.vapidPublicKey
        && hasAutoSyncedForUserRef.current !== memberUserId
      ) {
        hasAutoSyncedForUserRef.current = memberUserId;
        try {
          if (browserSub && !isSubscriptionKeyMatching(browserSub, cfg.vapidPublicKey)) {
            await browserSub.unsubscribe().catch(() => {});
            const registration = await registerPushServiceWorker();
            if (registration?.pushManager) {
              browserSub = await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8Array(cfg.vapidPublicKey),
              });
            }
          }

          if (browserSub) {
            const payload = buildSubscriptionPayload(browserSub);
            if (payload.subscription.endpoint && payload.subscription.keys.p256dh && payload.subscription.keys.auth) {
              await notificationsAPI.registerSubscription(payload);
              const refreshed = await notificationsAPI.getSubscriptions().catch(() => null);
              if (Array.isArray(refreshed?.subscriptions)) {
                latestServerSubs = refreshed.subscriptions;
                setSubscriptions(latestServerSubs);
              }
            }
          }
        } catch {
          // Non-fatal; user can still enable manually in Profile
        }
      }

      const activeEndpoint = browserSub?.endpoint || null;
      let activeOrigin = null;
      if (activeEndpoint) {
        try {
          activeOrigin = new URL(activeEndpoint).origin;
        } catch {
          activeOrigin = null;
        }
      }
      const hasMatchingServerSub = latestServerSubs.some(
        (sub) => sub.channel === 'WEB_PUSH'
          && sub.isActive
          && (!activeOrigin || !sub.endpointOrigin || sub.endpointOrigin === activeOrigin)
      );

      setCurrentEndpoint(activeEndpoint);
      setIsSubscribedOnThisDevice(
        Boolean(activeEndpoint)
        && nextPermission === 'granted'
        && !isDevicePushOptedOut()
        && hasMatchingServerSub
      );
    } finally {
      setLoadingPush(false);
    }
  }, [memberUserId, fetchPushConfig]);

  // Reset state on logout / non-member, load config/status/unread on club member login
  useEffect(() => {
    if (!memberUserId) {
      hasAutoSyncedForUserRef.current = null;
      inboxLoadedRef.current = false;
      setUnreadCount(0);
      setNotifications([]);
      setSubscriptions([]);
      setIsSubscribedOnThisDevice(false);
      setCurrentEndpoint(null);
      updateAppBadge(0);
      return;
    }

    refreshUnreadCount();
    refreshPushStatus({ autoSync: true });
  }, [memberUserId, refreshUnreadCount, refreshPushStatus]);

  // Poll unread count & refresh when PWA resumes from background on iOS
  useEffect(() => {
    if (!memberUserId) return undefined;

    const handleResume = () => {
      if (document.visibilityState === 'hidden') return;
      setEnvState(getPushEnvironmentState());
      setPermission(getNotificationPermission());
      refreshUnreadCount();
      if (inboxLoadedRef.current) {
        refreshInbox({ page: 1 });
      }
    };

    const intervalId = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') {
        refreshUnreadCount();
      }
    }, 45000);

    window.addEventListener('focus', handleResume);
    document.addEventListener('visibilitychange', handleResume);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleResume);
      document.removeEventListener('visibilitychange', handleResume);
    };
  }, [memberUserId, refreshUnreadCount, refreshInbox]);

  const markAsRead = useCallback(async (notificationId) => {
    if (!notificationId) return;
    setNotifications((prev) => {
      let decremented = false;
      const next = prev.map((item) => {
        if (item.id === notificationId && !item.isRead) {
          decremented = true;
          return { ...item, isRead: true, readAt: new Date().toISOString() };
        }
        return item;
      });
      if (decremented) {
        setUnreadCount((count) => {
          const updated = Math.max(0, count - 1);
          updateAppBadge(updated);
          return updated;
        });
      }
      return next;
    });

    try {
      await notificationsAPI.markAsRead(notificationId);
    } catch {
      refreshUnreadCount();
    }
  }, [refreshUnreadCount]);

  const markAllAsRead = useCallback(async () => {
    setNotifications((prev) => prev.map((item) => ({
      ...item,
      isRead: true,
      readAt: item.readAt || new Date().toISOString(),
    })));
    setUnreadCount(0);
    updateAppBadge(0);

    try {
      await notificationsAPI.markAllAsRead();
    } catch {
      refreshUnreadCount();
    }
  }, [refreshUnreadCount]);

  const deleteNotification = useCallback(async (notificationId) => {
    if (!notificationId) return;
    let wasUnread = false;
    setNotifications((prev) => prev.filter((item) => {
      if (item.id === notificationId) {
        wasUnread = !item.isRead;
        return false;
      }
      return true;
    }));
    if (wasUnread) {
      setUnreadCount((count) => {
        const updated = Math.max(0, count - 1);
        updateAppBadge(updated);
        return updated;
      });
    }

    try {
      await notificationsAPI.deleteNotification(notificationId);
    } catch {
      refreshInbox({ page: 1 });
    }
  }, [refreshInbox]);

  // Listen to Service Worker push/click/subscription-rotation messages
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return undefined;

    const handleSwMessage = (event) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'HITDAD_PUSH_RECEIVED' && memberUserId) {
        refreshUnreadCount();
        if (inboxLoadedRef.current) {
          refreshInbox({ page: 1 });
        }
      } else if (msg.type === 'HITDAD_NOTIFICATION_CLICK') {
        if (msg.notificationId && memberUserId) {
          markAsRead(msg.notificationId);
        }
        const targetUrl = resolveNotificationTargetUrl({
          type: msg.notificationType,
          url: msg.url,
          data: { sessionId: msg.sessionId },
        });
        if (typeof targetUrl === 'string' && targetUrl.startsWith('/')) {
          navigate(targetUrl);
        }
      } else if (
        msg.type === 'HITDAD_PUSH_SUBSCRIPTION_CHANGED'
        && msg.subscription?.endpoint
        && memberUserId
        && !isDevicePushOptedOut()
      ) {
        const payload = buildSubscriptionPayload(msg.subscription);
        notificationsAPI.registerSubscription(payload).then(() => {
          refreshPushStatus({ autoSync: false });
        }).catch(() => {});
      }
    };

    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, [memberUserId, navigate, markAsRead, refreshUnreadCount, refreshInbox, refreshPushStatus]);

  /**
   * Enable Web Push on the current device.
   * IMPORTANT (iOS 16.4+): Must be invoked directly from a button click handler.
   * Notification.requestPermission() is called FIRST before any network await so
   * iOS WebKit preserves the transient user activation gesture.
   */
  const enablePush = useCallback(async () => {
    const currentEnv = getPushEnvironmentState();
    setEnvState(currentEnv);

    if (currentEnv === 'IOS_NEEDS_HOME_SCREEN') {
      return {
        ok: false,
        error: 'Trên iPhone/iPad, bạn cần thêm HitDad vào Màn hình chính rồi mở từ icon ngoài Màn hình chính để bật thông báo.',
      };
    }
    if (currentEnv === 'UNSUPPORTED_IOS_VERSION') {
      return {
        ok: false,
        error: 'Thiết bị cần iOS 16.4 trở lên để hỗ trợ thông báo đẩy cho Web App.',
      };
    }
    if (currentEnv === 'INSECURE_CONTEXT') {
      return {
        ok: false,
        error: 'Thông báo đẩy chỉ hoạt động trên kết nối bảo mật HTTPS.',
      };
    }
    if (currentEnv !== 'READY') {
      return {
        ok: false,
        error: 'Trình duyệt hiện tại không hỗ trợ Web Push Notification.',
      };
    }

    // If config was already fetched and VAPID is definitely disabled, return immediately
    if (configLoaded && pushConfig && (!pushConfig.webPushEnabled || !pushConfig.vapidPublicKey)) {
      return {
        ok: false,
        error: 'Máy chủ chưa cấu hình khóa VAPID. Admin cần thiết lập VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY và VAPID_SUBJECT trên Render.',
      };
    }

    setBusyAction('enable');
    try {
      // Step 1: Request permission IMMEDIATELY inside click gesture (required by iOS Safari)
      let currentPerm = getNotificationPermission();
      if (currentPerm === 'default') {
        currentPerm = await window.Notification.requestPermission();
      }
      setPermission(currentPerm);

      if (currentPerm !== 'granted') {
        return {
          ok: false,
          error: currentPerm === 'denied'
            ? 'Bạn đã chặn quyền thông báo. Vui lòng vào Cài đặt thiết bị/trình duyệt để cho phép lại.'
            : 'Bạn chưa cấp quyền nhận thông báo.',
        };
      }

      // Step 2: Ensure server VAPID config is available
      const cfg = (pushConfig?.webPushEnabled && pushConfig?.vapidPublicKey)
        ? pushConfig
        : await fetchPushConfig();

      if (!cfg?.webPushEnabled || !cfg?.vapidPublicKey) {
        return {
          ok: false,
          error: 'Máy chủ chưa cấu hình khóa VAPID (webPushEnabled = false). Vui lòng cấu hình biến VAPID trên Render.',
        };
      }

      // Step 3: Register / ready Service Worker
      const registration = await registerPushServiceWorker();
      if (!registration?.pushManager) {
        return {
          ok: false,
          error: 'Không thể khởi tạo Service Worker cho thông báo đẩy.',
        };
      }

      // Step 4: Reuse or create PushSubscription (handle VAPID key mismatch safely)
      let subscription = await registration.pushManager.getSubscription();
      if (subscription && !isSubscriptionKeyMatching(subscription, cfg.vapidPublicKey)) {
        await subscription.unsubscribe().catch(() => {});
        subscription = null;
      }

      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(cfg.vapidPublicKey),
        });
      }

      // Step 5: Save subscription on CSE_PunchDad backend
      const payload = buildSubscriptionPayload(subscription);
      const res = await notificationsAPI.registerSubscription(payload);
      if (res?.error) {
        return { ok: false, error: res.error };
      }

      setDevicePushOptedOut(false);
      setCurrentEndpoint(subscription.endpoint);
      setIsSubscribedOnThisDevice(true);
      await refreshPushStatus({ autoSync: false });

      return {
        ok: true,
        message: 'Đã bật thông báo đẩy thành công trên thiết bị này!',
      };
    } catch (error) {
      return {
        ok: false,
        error: error?.message || 'Không thể đăng ký thông báo đẩy. Vui lòng thử lại.',
      };
    } finally {
      setBusyAction(null);
    }
  }, [configLoaded, pushConfig, fetchPushConfig, refreshPushStatus]);

  const disablePush = useCallback(async () => {
    setBusyAction('disable');
    try {
      const existing = await getExistingBrowserSubscription().catch(() => null);
      if (existing?.endpoint) {
        await notificationsAPI.unregisterSubscription({
          endpoint: existing.endpoint,
          channel: 'WEB_PUSH',
        }).catch(() => {});
        await existing.unsubscribe().catch(() => {});
      }

      setDevicePushOptedOut(true);
      setCurrentEndpoint(null);
      setIsSubscribedOnThisDevice(false);
      await refreshPushStatus({ autoSync: false });

      return {
        ok: true,
        message: 'Đã tắt thông báo đẩy trên thiết bị này.',
      };
    } catch (error) {
      return {
        ok: false,
        error: error?.message || 'Không thể tắt thông báo đẩy lúc này.',
      };
    } finally {
      setBusyAction(null);
    }
  }, [refreshPushStatus]);

  const removeSubscription = useCallback(async (subscriptionId) => {
    if (!subscriptionId) return { ok: false, error: 'Thiếu ID thiết bị' };
    try {
      const res = await notificationsAPI.deleteSubscriptionById(subscriptionId);
      if (res?.error) return { ok: false, error: res.error };
      await refreshPushStatus({ autoSync: false });
      return { ok: true, message: res?.message || 'Đã gỡ thiết bị nhận thông báo.' };
    } catch (error) {
      return { ok: false, error: error?.message || 'Gỡ thiết bị thất bại.' };
    }
  }, [refreshPushStatus]);

  const sendTestPush = useCallback(async () => {
    setBusyAction('test');
    try {
      const res = await notificationsAPI.sendTest({
        title: '⚽ Kiểm tra thông báo CSE HitDad',
        body: 'Thông báo đẩy trên thiết bị của bạn đang hoạt động ổn định!',
        url: '/profile',
      });
      if (res?.error) {
        return { ok: false, error: res.error };
      }

      refreshUnreadCount();
      if (inboxLoadedRef.current) {
        refreshInbox({ page: 1 });
      }

      const sent = res?.summary?.sent || 0;
      const attempted = res?.summary?.attempted || 0;
      return {
        ok: sent > 0,
        message: res?.message || (sent > 0 ? `Đã gửi thành công tới ${sent}/${attempted} thiết bị.` : 'Chưa gửi được push tới thiết bị nào.'),
        summary: res?.summary,
        results: res?.results || [],
      };
    } catch (error) {
      return { ok: false, error: error?.message || 'Gửi thông báo thử nghiệm thất bại.' };
    } finally {
      setBusyAction(null);
    }
  }, [refreshUnreadCount, refreshInbox]);

  const value = useMemo(() => ({
    envState,
    permission,
    pushConfig,
    configLoaded,
    isIOS,
    isStandalone,
    currentEndpoint,
    isSubscribedOnThisDevice,
    subscriptions,
    loadingPush,
    busyAction,
    unreadCount,
    notifications,
    pagination,
    loadingInbox,
    enablePush,
    disablePush,
    removeSubscription,
    sendTestPush,
    refreshPushStatus,
    refreshUnreadCount,
    refreshInbox,
    markAsRead,
    markAllAsRead,
    deleteNotification,
  }), [
    envState,
    permission,
    pushConfig,
    configLoaded,
    isIOS,
    isStandalone,
    currentEndpoint,
    isSubscribedOnThisDevice,
    subscriptions,
    loadingPush,
    busyAction,
    unreadCount,
    notifications,
    pagination,
    loadingInbox,
    enablePush,
    disablePush,
    removeSubscription,
    sendTestPush,
    refreshPushStatus,
    refreshUnreadCount,
    refreshInbox,
    markAsRead,
    markAllAsRead,
    deleteNotification,
  ]);

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return ctx;
}

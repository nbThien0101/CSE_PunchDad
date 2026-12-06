import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Alert, Badge, Button, Card } from '../ui/index.jsx';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import IosInstallGuideModal from './IosInstallGuideModal';
import './Notifications.css';

const PLATFORM_LABELS = {
  IOS_PWA: 'iOS Web App',
  ANDROID_APK: 'Android APK',
  WEB: 'Trình duyệt Web',
  OTHER: 'Thiết bị khác',
};

function formatDateTime(value) {
  if (!value) return 'Chưa có';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Chưa có';
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function PushNotificationCard() {
  const { isClubMember } = useAuth();
  const location = useLocation();
  const {
    envState,
    permission,
    pushConfig,
    configLoaded,
    isIOS,
    isStandalone,
    isSubscribedOnThisDevice,
    subscriptions,
    loadingPush,
    busyAction,
    enablePush,
    disablePush,
    removeSubscription,
    sendTestPush,
    refreshPushStatus,
  } = useNotifications();

  const [feedback, setFeedback] = useState(null);
  const [removingId, setRemovingId] = useState(null);
  const [iosGuideOpen, setIosGuideOpen] = useState(false);

  // Scroll smoothly when opened via /profile#push-notifications
  useEffect(() => {
    if (location.hash === '#push-notifications') {
      const el = document.getElementById('push-notifications');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, [location.hash]);

  const serverVapidMissing = configLoaded && pushConfig && !pushConfig.webPushEnabled;

  const getStatusBadge = () => {
    if (serverVapidMissing) {
      return { text: 'Server chưa bật VAPID', className: 'badge badge-warning' };
    }
    if (envState === 'IOS_NEEDS_HOME_SCREEN') {
      return { text: 'Cần thêm vào MH chính (iOS)', className: 'badge badge-info' };
    }
    if (envState === 'UNSUPPORTED_IOS_VERSION' || envState === 'UNSUPPORTED_BROWSER' || envState === 'INSECURE_CONTEXT') {
      return { text: 'Chưa hỗ trợ', className: 'badge badge-neutral' };
    }
    if (permission === 'denied') {
      return { text: 'Đã chặn trên máy này', className: 'badge badge-danger' };
    }
    if (isSubscribedOnThisDevice) {
      return { text: 'Đang bật trên máy này', className: 'badge badge-success' };
    }
    return { text: 'Chưa bật trên máy này', className: 'badge badge-neutral' };
  };

  const badge = getStatusBadge();

  const handleEnable = async () => {
    setFeedback(null);
    const res = await enablePush();
    setFeedback({
      type: res.ok ? 'success' : 'error',
      text: res.ok ? res.message : res.error,
    });
  };

  const handleDisable = async () => {
    setFeedback(null);
    const res = await disablePush();
    setFeedback({
      type: res.ok ? 'success' : 'error',
      text: res.ok ? res.message : res.error,
    });
  };

  const handleTest = async () => {
    setFeedback(null);
    const res = await sendTestPush();
    if (res.ok) {
      setFeedback({ type: 'success', text: res.message });
    } else {
      const firstError = res.results?.find((item) => item.error)?.error;
      setFeedback({
        type: 'error',
        text: firstError ? `${res.message || res.error} (${firstError})` : (res.error || res.message),
      });
    }
  };

  const handleRemoveDevice = async (subId) => {
    setFeedback(null);
    setRemovingId(subId);
    const res = await removeSubscription(subId);
    setRemovingId(null);
    setFeedback({
      type: res.ok ? 'success' : 'error',
      text: res.ok ? res.message : res.error,
    });
  };

  if (!isClubMember) {
    return null;
  }

  const activeDeviceCount = subscriptions.filter((s) => s.isActive).length;

  return (
    <>
      <Card className="push-card card" id="push-notifications">
        <div className="push-card-header">
          <div className="push-card-title-group">
            <div className="push-card-title-row">
              <h3>Thông báo đẩy (Push Notification)</h3>
              <Badge className={badge.className}>{badge.text}</Badge>
            </div>
            <p className="text-muted">
              Nhận thông báo tức thì khi có trận mới, đủ người, chốt sân, chia đội hoặc xác nhận tiền sân (hỗ trợ iOS 16.4+ Web App &amp; trình duyệt).
            </p>
          </div>
        </div>

        {feedback && (
          <Alert className={`alert ${feedback.type === 'success' ? 'alert-success' : 'alert-error'} push-card-alert`}>
            <span>{feedback.text}</span>
          </Alert>
        )}

        {serverVapidMissing && (
          <div className="push-callout push-callout-warning">
            <strong>Backend chưa cấu hình khóa VAPID:</strong> Hiện tại <code>webPushEnabled = false</code>. Admin cần chạy <code>npm run vapid:generate</code> trong <code>server/</code> và cài <code>VAPID_PUBLIC_KEY</code>, <code>VAPID_PRIVATE_KEY</code>, <code>VAPID_SUBJECT</code> trên Render.
          </div>
        )}

        {envState === 'IOS_NEEDS_HOME_SCREEN' && (
          <div className="push-callout push-callout-info">
            <strong>Đang mở trên trình duyệt iOS:</strong> Để iPhone/iPad nhận thông báo đẩy, hãy dùng <strong>Safari → Chia sẻ → Thêm vào MH chính</strong>, sau đó mở ứng dụng <strong>HitDad</strong> từ icon trên Màn hình chính và bấm bật thông báo tại đây.
          </div>
        )}

        {envState === 'UNSUPPORTED_IOS_VERSION' && (
          <div className="push-callout push-callout-neutral">
            Thiết bị iOS hiện tại chưa hỗ trợ Web Push. Hãy cập nhật lên <strong>iOS 16.4 trở lên</strong> và mở HitDad từ Màn hình chính.
          </div>
        )}

        {envState === 'INSECURE_CONTEXT' && (
          <div className="push-callout push-callout-neutral">
            Thông báo đẩy yêu cầu chạy trên giao thức bảo mật <strong>HTTPS</strong>.
          </div>
        )}

        {envState === 'UNSUPPORTED_BROWSER' && (
          <div className="push-callout push-callout-neutral">
            Trình duyệt hiện tại không hỗ trợ Web Push API (Notification / PushManager / Service Worker).
          </div>
        )}

        {envState === 'READY' && permission === 'denied' && (
          <div className="push-callout push-callout-danger">
            <strong>Quyền thông báo đang bị chặn.</strong>{' '}
            {isIOS && isStandalone
              ? 'Trên iPhone, hãy vào Cài đặt → Thông báo → HitDad và bật Cho phép thông báo, sau đó quay lại đây tải lại trạng thái.'
              : 'Hãy bấm biểu tượng ổ khóa trên thanh địa chỉ trình duyệt, đặt Thông báo thành Cho phép rồi tải lại trang.'}
          </div>
        )}

        <div className="push-card-actions">
          {envState === 'IOS_NEEDS_HOME_SCREEN' && (
            <Button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setIosGuideOpen(true)}
              id="btn-profile-ios-guide"
            >
              Xem hướng dẫn cài lên MH chính
            </Button>
          )}

          {envState === 'READY' && permission !== 'denied' && !isSubscribedOnThisDevice && (
            <Button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleEnable}
              disabled={busyAction === 'enable' || serverVapidMissing}
              id="btn-enable-push"
            >
              {busyAction === 'enable' ? 'Đang đăng ký...' : 'Bật thông báo trên thiết bị này'}
            </Button>
          )}

          {envState === 'READY' && isSubscribedOnThisDevice && (
            <Button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleDisable}
              disabled={busyAction === 'disable'}
              id="btn-disable-push"
            >
              {busyAction === 'disable' ? 'Đang tắt...' : 'Tắt trên thiết bị này'}
            </Button>
          )}

          {activeDeviceCount > 0 && (
            <Button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleTest}
              disabled={busyAction === 'test'}
              id="btn-test-push"
            >
              {busyAction === 'test' ? 'Đang gửi thử...' : 'Gửi thông báo thử nghiệm'}
            </Button>
          )}

          <Button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => refreshPushStatus({ autoSync: false })}
            disabled={loadingPush}
            id="btn-refresh-push"
          >
            {loadingPush ? 'Đang kiểm tra...' : 'Làm mới trạng thái'}
          </Button>
        </div>

        <div className="push-devices-section">
          <div className="push-devices-heading">
            <span>Thiết bị đã đăng ký ({activeDeviceCount} đang hoạt động)</span>
          </div>

          {loadingPush && subscriptions.length === 0 ? (
            <p className="push-devices-empty">Đang tải danh sách thiết bị...</p>
          ) : subscriptions.length === 0 ? (
            <p className="push-devices-empty">
              Chưa có thiết bị nào đăng ký nhận push cho tài khoản của bạn.
            </p>
          ) : (
            <ul className="push-devices-list">
              {subscriptions.map((sub) => (
                <li key={sub.id} className="push-device-row">
                  <div className="push-device-info">
                    <div className="push-device-name-row">
                      <strong>{sub.deviceName || PLATFORM_LABELS[sub.platform] || 'Thiết bị'}</strong>
                      <Badge className="badge badge-neutral badge-xs">
                        {PLATFORM_LABELS[sub.platform] || sub.platform}
                      </Badge>
                      <Badge className={`badge badge-xs ${sub.isActive ? 'badge-success' : 'badge-danger'}`}>
                        {sub.isActive ? 'Hoạt động' : 'Tạm ngưng'}
                      </Badge>
                    </div>
                    <span className="push-device-meta">
                      Kênh: {sub.channel}
                      {sub.lastSuccessAt ? ` · Gửi thành công gần nhất: ${formatDateTime(sub.lastSuccessAt)}` : ` · Đăng ký: ${formatDateTime(sub.createdAt)}`}
                    </span>
                    {sub.lastError && (
                      <span className="push-device-error">Lỗi gần nhất: {sub.lastError}</span>
                    )}
                  </div>
                  <Button
                    type="button"
                    className="btn btn-ghost btn-sm push-device-remove-btn"
                    onClick={() => handleRemoveDevice(sub.id)}
                    disabled={removingId === sub.id}
                  >
                    {removingId === sub.id ? '...' : 'Gỡ'}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      <IosInstallGuideModal isOpen={iosGuideOpen} onClose={() => setIosGuideOpen(false)} />
    </>
  );
}

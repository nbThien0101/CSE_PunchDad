import { useState } from 'react';
import { Button } from '../ui/index.jsx';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { IOS_BANNER_DISMISSED_KEY } from '../../utils/pushNotifications';
import IosInstallGuideModal from './IosInstallGuideModal';
import './Notifications.css';

function readDismissed() {
  try {
    return localStorage.getItem(IOS_BANNER_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export default function IosInstallBanner() {
  const { isClubMember } = useAuth();
  const {
    envState,
    permission,
    pushConfig,
    isIOS,
    isStandalone,
    isSubscribedOnThisDevice,
    busyAction,
    enablePush,
  } = useNotifications();

  const [dismissed, setDismissed] = useState(() => readDismissed());
  const [guideOpen, setGuideOpen] = useState(false);
  const [inlineFeedback, setInlineFeedback] = useState(null);

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(IOS_BANNER_DISMISSED_KEY, '1');
    } catch {
      // Ignore storage error
    }
  };

  if (!isClubMember || dismissed) return null;

  // Case 1: iOS opened inside Safari / browser tab (needs Add to Home Screen)
  if (envState === 'IOS_NEEDS_HOME_SCREEN') {
    return (
      <>
        <div className="ios-pwa-banner" role="region" aria-label="Hướng dẫn cài ứng dụng HitDad trên iOS">
          <div className="ios-pwa-banner-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
          </div>
          <div className="ios-pwa-banner-text">
            <strong>Nhận thông báo đẩy trên iPhone</strong>
            <span>Thêm HitDad vào Màn hình chính bằng Safari để nhận thông báo lịch đá &amp; tiền sân.</span>
          </div>
          <div className="ios-pwa-banner-actions">
            <Button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setGuideOpen(true)}
              id="btn-ios-pwa-guide"
            >
              Hướng dẫn
            </Button>
            <Button
              type="button"
              className="ios-pwa-banner-close"
              onClick={handleDismiss}
              aria-label="Ẩn thông báo hướng dẫn"
              title="Ẩn"
            >
              ✕
            </Button>
          </div>
        </div>
        <IosInstallGuideModal isOpen={guideOpen} onClose={() => setGuideOpen(false)} />
      </>
    );
  }

  // Case 2: Opened from iOS Home Screen, VAPID enabled, not yet enabled push
  if (
    isIOS
    && isStandalone
    && envState === 'READY'
    && permission === 'default'
    && !isSubscribedOnThisDevice
    && pushConfig?.webPushEnabled
  ) {
    const handleQuickEnable = async () => {
      setInlineFeedback(null);
      const res = await enablePush();
      if (!res.ok) {
        setInlineFeedback({ type: 'error', text: res.error });
      }
    };

    return (
      <div className="ios-pwa-banner ios-pwa-banner-ready" role="region" aria-label="Bật thông báo đẩy trên iPhone">
        <div className="ios-pwa-banner-icon" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
            <path d="M13.73 21a2 2 0 0 1-3.46 0" />
          </svg>
        </div>
        <div className="ios-pwa-banner-text">
          <strong>Bật thông báo trên iPhone</strong>
          <span>
            {inlineFeedback?.text || 'Nhận báo ngay khi có kèo mới, chốt sân, chia đội hoặc xác nhận tiền sân.'}
          </span>
        </div>
        <div className="ios-pwa-banner-actions">
          <Button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleQuickEnable}
            disabled={busyAction === 'enable'}
            id="btn-ios-quick-enable-push"
          >
            {busyAction === 'enable' ? 'Đang bật...' : 'Bật ngay'}
          </Button>
          <Button
            type="button"
            className="ios-pwa-banner-close"
            onClick={handleDismiss}
            aria-label="Ẩn lời nhắc bật thông báo"
            title="Ẩn"
          >
            ✕
          </Button>
        </div>
      </div>
    );
  }

  return null;
}

import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Badge, Button } from '../ui/index.jsx';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { resolveNotificationTargetUrl } from '../../utils/pushNotifications';
import AdminBroadcastModal from './AdminBroadcastModal';
import IosInstallGuideModal from './IosInstallGuideModal';
import './Notifications.css';

function formatRelativeTime(dateInput) {
  if (!dateInput) return '';
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '';

  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Vừa xong';
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} giờ trước`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Hôm qua';
  if (diffDays < 7) return `${diffDays} ngày trước`;

  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}`;
}

function getTypeAccentClass(type) {
  switch (String(type || '').toUpperCase()) {
    case 'SESSION_CREATED':
    case 'SESSION_CONFIRMED':
    case 'SESSION_BOOKED':
      return 'notif-dot-primary';
    case 'PAYMENT_CONFIRMED':
    case 'PAYMENT_MARKED_PAID':
    case 'PAYMENT_RECALCULATED':
    case 'PAYMENT_REMINDER':
      return 'notif-dot-success';
    case 'SESSION_CANCELLED':
      return 'notif-dot-danger';
    case 'MEMBERSHIP_REQUEST':
      return 'notif-dot-warning';
    default:
      return 'notif-dot-neutral';
  }
}

export default function NotificationBell({ onOpenMenuClose }) {
  const { isClubMember, isAdmin } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const {
    envState,
    permission,
    pushConfig,
    isSubscribedOnThisDevice,
    busyAction,
    unreadCount,
    notifications,
    pagination,
    loadingInbox,
    enablePush,
    refreshInbox,
    markAsRead,
    markAllAsRead,
    deleteNotification,
  } = useNotifications();

  const [isOpen, setIsOpen] = useState(false);
  const [isBroadcastOpen, setIsBroadcastOpen] = useState(false);
  const [isIosGuideOpen, setIsIosGuideOpen] = useState(false);
  const [quickMessage, setQuickMessage] = useState(null);

  const wrapperRef = useRef(null);

  // Close popover on route change
  useEffect(() => {
    setIsOpen(false);
  }, [location.pathname]);

  // Close popover on click outside or Escape
  useEffect(() => {
    if (!isOpen) return undefined;

    const handleClickOutside = (event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleToggle = () => {
    const nextOpen = !isOpen;
    setIsOpen(nextOpen);
    setQuickMessage(null);
    if (nextOpen) {
      onOpenMenuClose?.();
      refreshInbox({ page: 1 });
    }
  };

  const handleItemClick = (item) => {
    if (!item.isRead) {
      markAsRead(item.id);
    }
    setIsOpen(false);
    const targetUrl = resolveNotificationTargetUrl(item);
    navigate(targetUrl);
  };

  const handleQuickEnablePush = async () => {
    setQuickMessage(null);
    const res = await enablePush();
    setQuickMessage({
      type: res.ok ? 'success' : 'error',
      text: res.ok ? res.message : res.error,
    });
  };

  const unreadLabel = unreadCount > 99 ? '99+' : String(unreadCount);

  if (!isClubMember) {
    return null;
  }

  return (
    <div className="notif-bell-wrapper" ref={wrapperRef}>
      <Button
        type="button"
        className={`notif-bell-trigger ${isOpen ? 'active' : ''}`}
        onClick={handleToggle}
        aria-expanded={isOpen}
        aria-label={unreadCount > 0 ? `Thông báo (${unreadCount} chưa đọc)` : 'Thông báo'}
        title="Thông báo"
        id="btn-notifications-bell"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="notif-bell-badge" aria-hidden="true">{unreadLabel}</span>
        )}
      </Button>

      {isOpen && (
        <div className="notif-popover animate-pop-in" role="dialog" aria-label="Hộp thư thông báo" id="notifications-popover">
          <div className="notif-popover-header">
            <div className="notif-popover-title-row">
              <h4>Thông báo</h4>
              {unreadCount > 0 && (
                <Badge className="badge badge-primary badge-xs">{unreadCount} mới</Badge>
              )}
            </div>
            <div className="notif-popover-header-actions">
              {isAdmin && (
                <button
                  type="button"
                  className="notif-text-action notif-text-action-primary"
                  onClick={() => {
                    setIsOpen(false);
                    setIsBroadcastOpen(true);
                  }}
                  id="btn-open-admin-broadcast"
                >
                  Gửi TB
                </button>
              )}
              {unreadCount > 0 && (
                <button
                  type="button"
                  className="notif-text-action"
                  onClick={markAllAsRead}
                  id="btn-mark-all-read"
                >
                  Đọc tất cả
                </button>
              )}
            </div>
          </div>

          {!isSubscribedOnThisDevice && (
            <div className="notif-push-strip">
              {envState === 'IOS_NEEDS_HOME_SCREEN' ? (
                <>
                  <span>Thêm vào MH chính iPhone để nhận push</span>
                  <button
                    type="button"
                    className="notif-strip-btn"
                    onClick={() => {
                      setIsOpen(false);
                      setIsIosGuideOpen(true);
                    }}
                  >
                    Hướng dẫn
                  </button>
                </>
              ) : envState === 'READY' && permission !== 'denied' && pushConfig?.webPushEnabled ? (
                <>
                  <span>Bật thông báo đẩy cho máy này</span>
                  <button
                    type="button"
                    className="notif-strip-btn"
                    onClick={handleQuickEnablePush}
                    disabled={busyAction === 'enable'}
                  >
                    {busyAction === 'enable' ? 'Đang bật...' : 'Bật ngay'}
                  </button>
                </>
              ) : pushConfig && !pushConfig.webPushEnabled ? (
                <span>Máy chủ chưa bật khóa VAPID cho Web Push</span>
              ) : permission === 'denied' ? (
                <span>Thông báo đẩy đang bị chặn trên trình duyệt này</span>
              ) : null}
            </div>
          )}

          {quickMessage && (
            <div className={`notif-inline-msg notif-inline-msg-${quickMessage.type}`}>
              {quickMessage.text}
            </div>
          )}

          <div className="notif-popover-list">
            {loadingInbox && notifications.length === 0 ? (
              <div className="notif-empty-state">
                <div className="spinner spinner-sm" />
                <span>Đang tải thông báo...</span>
              </div>
            ) : notifications.length === 0 ? (
              <div className="notif-empty-state">
                <p>Chưa có thông báo nào.</p>
                <span>Thông báo lịch đá, chia đội &amp; thanh toán sẽ hiển thị tại đây.</span>
              </div>
            ) : (
              <>
                {notifications.map((item) => (
                  <div
                    key={item.id}
                    className={`notif-item ${item.isRead ? 'is-read' : 'is-unread'}`}
                  >
                    <button
                      type="button"
                      className="notif-item-main"
                      onClick={() => handleItemClick(item)}
                    >
                      <span className={`notif-type-dot ${getTypeAccentClass(item.type)}`} aria-hidden="true" />
                      <div className="notif-item-content">
                        <div className="notif-item-top">
                          <span className="notif-item-title">{item.title}</span>
                          <span className="notif-item-time">{formatRelativeTime(item.createdAt)}</span>
                        </div>
                        <p className="notif-item-body">{item.body}</p>
                      </div>
                    </button>
                    <button
                      type="button"
                      className="notif-item-delete"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteNotification(item.id);
                      }}
                      aria-label="Xóa thông báo"
                      title="Xóa"
                    >
                      ✕
                    </button>
                  </div>
                ))}

                {pagination.page < pagination.totalPages && (
                  <div className="notif-load-more-wrap">
                    <button
                      type="button"
                      className="notif-load-more-btn"
                      onClick={() => refreshInbox({ page: pagination.page + 1, append: true })}
                      disabled={loadingInbox}
                    >
                      {loadingInbox ? 'Đang tải...' : 'Xem thêm thông báo'}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="notif-popover-footer">
            <NavLink
              to="/profile#push-notifications"
              className="notif-footer-link"
              onClick={() => setIsOpen(false)}
            >
              Cài đặt thông báo đẩy &amp; thiết bị →
            </NavLink>
          </div>
        </div>
      )}

      {isAdmin && (
        <AdminBroadcastModal
          isOpen={isBroadcastOpen}
          onClose={() => setIsBroadcastOpen(false)}
          onSent={() => refreshInbox({ page: 1 })}
        />
      )}

      <IosInstallGuideModal
        isOpen={isIosGuideOpen}
        onClose={() => setIsIosGuideOpen(false)}
      />
    </div>
  );
}

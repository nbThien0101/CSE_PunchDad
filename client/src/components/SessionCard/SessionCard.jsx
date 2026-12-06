import { Badge, Button, Card, HitDadDateBlock, HitDadMeter } from '../ui/index.jsx';
import { Link } from 'react-router-dom';
import './SessionCard.css';

const STATUS_CONFIG = {
  VOTING: { label: 'Đang mở vote', className: 'badge-voting' },
  CONFIRMED: { label: 'Đủ người', className: 'badge-confirmed' },
  BOOKED: { label: 'Đã đặt sân', className: 'badge-booked' },
  COMPLETED: { label: 'Đã đá', className: 'badge-completed' },
  CANCELLED: { label: 'Đã hủy', className: 'badge-cancelled' },
};

const WEEKDAY_NAMES = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

export default function SessionCard({ session, currentUser, onVote, featured = false }) {
  const joinedVotes = session.votes?.filter(v => v.status === 'JOIN') || [];
  const userVote = session.votes?.find(v => v.user?.id === currentUser?.id);
  const config = STATUS_CONFIG[session.status] || STATUS_CONFIG.VOTING;
  const timeSlots = session.timeSlots || [];
  const hasMultipleSlots = timeSlots.length > 1;
  const maxPlayers = session.maxPlayers || 14;
  const minPlayers = session.minPlayers || 10;
  const playerCount = joinedVotes.length;
  const fillPercentage = Math.min(100, (playerCount / maxPlayers) * 100);
  const isMinReached = playerCount >= minPlayers;
  const isFull = playerCount >= maxPlayers;
  const isCompleted = session.status === 'COMPLETED';
  const isCancelled = session.status === 'CANCELLED';

  const dateObj = new Date(session.playDate);
  const dayStr = String(dateObj.getDate()).padStart(2, '0');
  const monthStr = `THG ${dateObj.getMonth() + 1}`;
  const weekdayStr = WEEKDAY_NAMES[dateObj.getDay()] || '';
  const fullDateStr = dateObj.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  const timeRangeText = ['BOOKED', 'COMPLETED'].includes(session.status)
    ? `${session.startTime} – ${session.endTime}`
    : hasMultipleSlots
      ? `Chọn trong ${timeSlots.length} khung giờ`
      : timeSlots[0]
        ? `${timeSlots[0].startTime} – ${timeSlots[0].endTime}`
        : `${session.startTime} – ${session.endTime}`;

  return (
    <Card
      className={`session-card ${featured ? 'is-featured hd-card-elevated' : 'is-row'} ${isCompleted ? 'is-completed' : ''} ${isCancelled ? 'cancelled' : ''}`}
    >
      <div className="session-card-main-row">
        <HitDadDateBlock day={dayStr} month={monthStr} compact={!featured} />

        <div className="session-card-head-content">
          <div className="session-card-top">
            <Badge className={`badge ${config.className}`}>
              {config.label}
            </Badge>
            <span className="session-date">
              {weekdayStr} · {fullDateStr}
            </span>
          </div>

          <Link to={`/sessions/${session.id}`} className="session-card-title">
            {session.title}
          </Link>

          <div className="session-card-meta-inline">
            <span className="info-item">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="10"></circle>
                <polyline points="12 6 12 12 16 14"></polyline>
              </svg>
              <span>{timeRangeText}</span>
            </span>
            <span className="info-item">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
                <circle cx="12" cy="10" r="3"></circle>
              </svg>
              <span>{session.location}</span>
            </span>
          </div>
        </div>
      </div>

      {isCancelled && session.cancellationNote && (
        <div className="session-cancellation-note">
          <span className="session-cancellation-note-label">Lý do hủy</span>
          <p>{session.cancellationNote}</p>
        </div>
      )}

      {!isCancelled && (
        <div className="progress-section">
          <div className="progress-header-line">
            <span className="progress-text">
              <strong>{playerCount}/{maxPlayers} người</strong>
              <span> · tối thiểu {minPlayers}</span>
              {session.isVoteLocked && <span className="session-locked-tag"> · Đã chốt</span>}
            </span>
            {userVote && (
              <span className={`session-user-vote-pill ${userVote.status === 'JOIN' ? 'is-join' : 'is-decline'}`}>
                {userVote.status === 'JOIN' ? 'Bạn: Tham gia' : 'Bạn: Báo vắng'}
              </span>
            )}
          </div>
          <HitDadMeter value={playerCount} max={maxPlayers} isFull={isFull} />
          {isMinReached && (
            <span className="session-min-reached">
              Đã đủ quân số tối thiểu để đặt sân
            </span>
          )}
        </div>
      )}

      {/* Action Footer */}
      {['VOTING', 'CONFIRMED'].includes(session.status) && onVote && currentUser ? (
        <div className="session-card-actions">
          {hasMultipleSlots ? (
            <Link to={`/sessions/${session.id}`} className="btn btn-primary session-action-primary">
              {userVote?.status === 'JOIN' ? 'Cập nhật khung giờ đã chọn →' : 'Chọn khung giờ & Vote →'}
            </Link>
          ) : (
            <Button
              type="button"
              className={`vote-btn vote-join ${userVote?.status === 'JOIN' ? 'active' : ''}`}
              onClick={() => onVote(session.id, 'JOIN')}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12"></polyline>
              </svg>
              {userVote?.status === 'JOIN' ? 'Đã tham gia' : 'Tham gia ngay'}
            </Button>
          )}
          <Button
            type="button"
            className={`vote-btn vote-decline ${userVote?.status === 'DECLINE' ? 'active' : ''}`}
            onClick={() => onVote(session.id, 'DECLINE')}
          >
            Báo vắng
          </Button>
          <Link to={`/sessions/${session.id}`} className="session-detail-chevron-link" aria-label={`Xem chi tiết ${session.title}`}>
            Chi tiết
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="9 18 15 12 9 6"></polyline>
            </svg>
          </Link>
        </div>
      ) : (
        <div className="session-card-actions">
          <Link to={`/sessions/${session.id}`} className="session-card-link">
            <span>{isCompleted ? 'Xem chi tiết & thanh toán' : 'Xem chi tiết trận đấu'}</span>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="9 18 15 12 9 6"></polyline>
            </svg>
          </Link>
        </div>
      )}
    </Card>
  );
}

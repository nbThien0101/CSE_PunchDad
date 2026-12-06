import { useEffect, useState } from 'react';
import { Alert, Button, HitDadModalHeader, Input, Select, Textarea } from '../ui/index.jsx';
import Modal from '../Modal/Modal';
import { notificationsAPI, sessionsAPI } from '../../services/api';
import './Notifications.css';

const PRESETS = [
  {
    label: 'Nhắc vote trận',
    target: 'ALL',
    type: 'SESSION_REMINDER',
    title: '⚽ Nhắc bình chọn trận tuần này',
    body: 'Anh em vào HitDad bình chọn tham gia trận sắp tới để ban tổ chức chốt sân nhé!',
  },
  {
    label: 'Nhắc đóng tiền sân',
    target: 'SESSION_UNPAID',
    type: 'PAYMENT_REMINDER',
    title: '💸 Nhắc thanh toán tiền sân',
    body: 'Bạn còn khoản tiền sân chưa hoàn tất. Vào chi tiết trận đấu để quét mã chuyển khoản nhé!',
  },
  {
    label: 'Thông báo chung',
    target: 'ALL',
    type: 'ANNOUNCEMENT',
    title: '📢 Thông báo từ CLB CSE HitDad',
    body: '',
  },
];

export default function AdminBroadcastModal({ isOpen, onClose, onSent }) {
  const [target, setTarget] = useState('ALL');
  const [sessionId, setSessionId] = useState('');
  const [type, setType] = useState('ANNOUNCEMENT');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [excludeSelf, setExcludeSelf] = useState(false);

  const [sessions, setSessions] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const needsSession = target === 'SESSION_JOINED' || target === 'SESSION_UNPAID';

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setResult(null);

    let active = true;
    const loadSessions = async () => {
      try {
        setLoadingSessions(true);
        const data = await sessionsAPI.getAll();
        if (!active) return;
        const list = Array.isArray(data?.sessions) ? data.sessions : [];
        const sorted = [...list]
          .filter((s) => s.status !== 'CANCELLED')
          .sort((a, b) => new Date(b.playDate) - new Date(a.playDate))
          .slice(0, 15);
        setSessions(sorted);
        if (sorted.length > 0 && !sessionId) {
          setSessionId(sorted[0].id);
        }
      } catch {
        // Ignore session fetch failure; user will see empty dropdown
      } finally {
        if (active) setLoadingSessions(false);
      }
    };

    loadSessions();
    return () => { active = false; };
  }, [isOpen]);

  const applyPreset = (preset) => {
    setTarget(preset.target);
    setType(preset.type);
    setTitle(preset.title);
    setBody(preset.body);
    setError('');
    setResult(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setResult(null);

    const cleanTitle = title.trim();
    const cleanBody = body.trim();
    if (cleanTitle.length < 2) {
      setError('Tiêu đề cần tối thiểu 2 ký tự.');
      return;
    }
    if (cleanBody.length < 2) {
      setError('Nội dung thông báo cần tối thiểu 2 ký tự.');
      return;
    }
    if (needsSession && !sessionId) {
      setError('Vui lòng chọn trận đấu tương ứng.');
      return;
    }

    try {
      setSending(true);
      const isPaymentRedirect = type === 'PAYMENT_REMINDER' || target === 'SESSION_UNPAID';
      const sessionTargetUrl = isPaymentRedirect
        ? `/sessions/${sessionId}?openPayment=1#payment`
        : `/sessions/${sessionId}`;

      const payload = {
        target,
        type,
        title: cleanTitle,
        body: cleanBody,
        excludeSelf,
        ...(needsSession ? { sessionId, url: sessionTargetUrl } : { url: '/' }),
      };

      const data = await notificationsAPI.sendAdminBroadcast(payload);
      if (data?.error) {
        setError(data.error);
        return;
      }

      setResult(data);
      onSent?.(data);
    } catch (err) {
      setError(err?.message || 'Gửi thông báo thất bại. Vui lòng thử lại.');
    } finally {
      setSending(false);
    }
  };

  const formatSessionLabel = (session) => {
    const d = session.playDate ? new Date(session.playDate) : null;
    const dateStr = d && !Number.isNaN(d.getTime())
      ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`
      : '';
    return `${session.title}${dateStr ? ` (${dateStr})` : ''}`;
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} className="notif-modal-shell">
      <div className="notif-modal-card animate-scale-up">
        <HitDadModalHeader
          badge="Thông báo CLB · Admin"
          title="Gửi thông báo tới thành viên"
          subtitle="Lưu vào hộp thư in-app và đẩy thông báo tới các thiết bị đã đăng ký (iOS PWA / Web / Android)."
          titleAs="h3"
          onClose={onClose}
          closeDisabled={sending}
        />

        <form onSubmit={handleSubmit}>
          <div className="notif-modal-body">
            <div className="broadcast-presets">
              <span className="broadcast-presets-label">Mẫu nhanh:</span>
              {PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className="broadcast-preset-chip"
                  onClick={() => applyPreset(preset)}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {error && <Alert className="alert alert-error">{error}</Alert>}

            {result && (
              <Alert className="alert alert-success">
                <div>
                  <strong>{result.message}</strong>
                  {result.deliverySummary && (
                    <div className="broadcast-result-detail">
                      Thiết bị đẩy: {result.deliverySummary.sent}/{result.deliverySummary.attempted} thành công
                      {result.deliverySummary.skipped > 0 ? ` · ${result.deliverySummary.skipped} bỏ qua (chưa bật VAPID/FCM)` : ''}
                      {result.deliverySummary.failed > 0 ? ` · ${result.deliverySummary.failed} lỗi` : ''}
                    </div>
                  )}
                </div>
              </Alert>
            )}

            <div className="form-group">
              <label htmlFor="broadcast-target" className="form-label">Đối tượng nhận</label>
              <Select
                id="broadcast-target"
                className="form-input form-select"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              >
                <option value="ALL">Tất cả thành viên đã duyệt</option>
                <option value="SESSION_JOINED">Thành viên đã vote tham gia trận</option>
                <option value="SESSION_UNPAID">Thành viên chưa đóng tiền của trận</option>
              </Select>
            </div>

            {needsSession && (
              <div className="form-group">
                <label htmlFor="broadcast-session" className="form-label">Chọn trận đấu</label>
                <Select
                  id="broadcast-session"
                  className="form-input form-select"
                  value={sessionId}
                  onChange={(e) => setSessionId(e.target.value)}
                  disabled={loadingSessions || sessions.length === 0}
                >
                  {loadingSessions ? (
                    <option value="">Đang tải danh sách trận...</option>
                  ) : sessions.length === 0 ? (
                    <option value="">Chưa có trận đấu khả dụng</option>
                  ) : (
                    sessions.map((s) => (
                      <option key={s.id} value={s.id}>{formatSessionLabel(s)}</option>
                    ))
                  )}
                </Select>
              </div>
            )}

            <div className="form-group">
              <div className="notif-field-label-row">
                <label htmlFor="broadcast-title" className="form-label">Tiêu đề</label>
                <span className="notif-char-count">{title.length}/120</span>
              </div>
              <Input
                id="broadcast-title"
                type="text"
                className="form-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={120}
                placeholder="VD: ⚽ Nhắc lịch đá bóng tối thứ 6"
                required
              />
            </div>

            <div className="form-group">
              <div className="notif-field-label-row">
                <label htmlFor="broadcast-body" className="form-label">Nội dung</label>
                <span className="notif-char-count">{body.length}/1000</span>
              </div>
              <Textarea
                id="broadcast-body"
                className="form-input form-textarea"
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                maxLength={1000}
                placeholder="Nhập nội dung thông báo muốn gửi tới thành viên..."
                required
              />
            </div>

            <label className="broadcast-checkbox-row">
              <input
                type="checkbox"
                checked={excludeSelf}
                onChange={(e) => setExcludeSelf(e.target.checked)}
              />
              <span>Không gửi bản sao cho chính tài khoản của tôi</span>
            </label>
          </div>

          <div className="notif-modal-footer">
            <Button type="button" className="btn btn-ghost" onClick={onClose} disabled={sending}>
              Đóng
            </Button>
            <Button type="submit" className="btn btn-primary" disabled={sending} id="btn-submit-broadcast">
              {sending ? 'Đang gửi...' : 'Gửi thông báo'}
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}

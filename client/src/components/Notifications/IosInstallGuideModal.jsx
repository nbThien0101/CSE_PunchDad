import { Button } from '../ui/index.jsx';
import Modal from '../Modal/Modal';
import './Notifications.css';

export default function IosInstallGuideModal({ isOpen, onClose }) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} className="notif-modal-shell">
      <div className="notif-modal-card">
        <div className="notif-modal-header">
          <div>
            <h3 className="notif-modal-title">Cài HitDad lên Màn hình chính iPhone</h3>
            <p className="notif-modal-subtitle">
              Apple chỉ hỗ trợ thông báo đẩy Web App (iOS 16.4+) khi bạn mở HitDad từ icon trên Màn hình chính.
            </p>
          </div>
          <Button
            type="button"
            className="notif-modal-close"
            onClick={onClose}
            aria-label="Đóng hướng dẫn"
          >
            ✕
          </Button>
        </div>

        <div className="notif-modal-body">
          <ol className="ios-guide-steps">
            <li className="ios-guide-step">
              <span className="ios-step-num">1</span>
              <div className="ios-step-content">
                <strong>Mở trang này bằng trình duyệt Safari</strong>
                <p>Nếu bạn đang mở từ Zalo, Messenger hoặc Chrome, hãy sao chép đường link và mở trong Safari.</p>
              </div>
            </li>

            <li className="ios-guide-step">
              <span className="ios-step-num">2</span>
              <div className="ios-step-content">
                <strong>
                  Bấm nút Chia sẻ{' '}
                  <span className="ios-inline-icon" aria-hidden="true">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                      <polyline points="16 6 12 2 8 6" />
                      <line x1="12" y1="2" x2="12" y2="15" />
                    </svg>
                  </span>{' '}
                  ở thanh dưới cùng
                </strong>
                <p>Cuộn xuống và chọn mục <strong>Thêm vào MH chính (Add to Home Screen)</strong>, sau đó bấm <strong>Thêm</strong>.</p>
              </div>
            </li>

            <li className="ios-guide-step">
              <span className="ios-step-num">3</span>
              <div className="ios-step-content">
                <strong>Mở icon HitDad ngoài Màn hình chính & bật thông báo</strong>
                <p>Đăng nhập lại (nếu cần), vào mục <strong>Tài khoản</strong> hoặc bấm nút <strong>Bật thông báo</strong> rồi chọn <strong>Cho phép (Allow)</strong>.</p>
              </div>
            </li>
          </ol>

          <div className="ios-guide-note">
            <strong>Lưu ý:</strong> Nếu trước đó bạn đã từng thêm HitDad lên Màn hình chính, hãy xóa shortcut cũ rồi thêm lại để iPhone cập nhật cấu hình Web App mới nhất.
          </div>
        </div>

        <div className="notif-modal-footer">
          <Button type="button" className="btn btn-primary" onClick={onClose}>
            Đã hiểu
          </Button>
        </div>
      </div>
    </Modal>
  );
}

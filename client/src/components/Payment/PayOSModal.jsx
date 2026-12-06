import { Alert, Button, Card, HitDadModalHeader } from '../ui/index.jsx';
import { useState, useEffect, useRef } from 'react';
import Modal from '../Modal/Modal';
import { paymentsAPI, usersAPI } from '../../services/api';
import { hasMatchingQrAmount } from '../../utils/vietqr';
import './PayOSModal.css';

export default function PayOSModal({ payment, session, onClose, onSuccess }) {
  const [loading, setLoading] = useState(true);
  const [payData, setPayData] = useState(null);
  const [fallbackQrImage, setFallbackQrImage] = useState(null);
  const [staleQrNotice, setStaleQrNotice] = useState('');
  const [error, setError] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');
  const [checkingManual, setCheckingManual] = useState(false);

  const pollIntervalRef = useRef(null);
  const mountedRef = useRef(true);
  const requestEpochRef = useRef(0);

  const clearPoll = () => {
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestEpochRef.current += 1;
      clearPoll();
    };
  }, []);

  useEffect(() => {
    if (!payment?.id) return undefined;
    initPaymentLink();

    return () => {
      requestEpochRef.current += 1;
      clearPoll();
    };
  }, [payment?.id, payment?.amount]);

  // Khởi tạo link thanh toán PayOS (kèm kiểm tra QR cũ lệch số tiền & race guard)
  const initPaymentLink = async () => {
    const epoch = ++requestEpochRef.current;
    const expectedAmount = Math.round(Number(payment?.amount || 0));
    const payerId = session?.payer?.id || session?.payerId;

    clearPoll();
    setLoading(true);
    setError('');
    setPayData(null);
    setFallbackQrImage(null);
    setStaleQrNotice('');

    try {
      const res = await paymentsAPI.createPayOSLink(payment.id);
      if (!mountedRef.current || requestEpochRef.current !== epoch) return;

      if (res?.error) {
        throw new Error(res.error);
      }

      if (res.status === 'CONFIRMED' || res.payment?.status === 'CONFIRMED') {
        handlePaidSuccess();
        return;
      }

      const amountMismatch =
        (res?.amount != null && expectedAmount > 0 && Math.round(Number(res.amount)) !== expectedAmount) ||
        (res?.qrCode && !hasMatchingQrAmount(res.qrCode, expectedAmount));

      if (amountMismatch) {
        let staticQr = null;
        if (payerId) {
          try {
            const qrRes = await usersAPI.getQRCode(payerId);
            if (!mountedRef.current || requestEpochRef.current !== epoch) return;
            staticQr = qrRes?.qrCodeImage || null;
          } catch {
            staticQr = null;
          }
        }
        if (!mountedRef.current || requestEpochRef.current !== epoch) return;

        setFallbackQrImage(staticQr);
        setStaleQrNotice(
          staticQr
            ? `Cổng PayOS trả về mã theo số tiền cũ. Đang hiển thị QR cá nhân của người ứng tiền để bạn chuyển đúng ${expectedAmount.toLocaleString('vi-VN')}đ.`
            : `Cổng PayOS trả về mã theo số tiền cũ. Vui lòng chuyển khoản thủ công đúng ${expectedAmount.toLocaleString('vi-VN')}đ cho người ứng tiền và bấm "Báo đã chuyển".`,
        );
        return;
      }

      if (!res?.accountNumber) {
        throw new Error('Chưa nhận được thông tin tài khoản ngân hàng từ PayOS. Vui lòng kiểm tra lại cấu hình PayOS API Keys trên Render.');
      }

      setPayData(res);

      // Bắt đầu polling kiểm tra trạng thái mỗi 2.5 giây
      startPolling(payment.id, epoch);
    } catch (err) {
      if (!mountedRef.current || requestEpochRef.current !== epoch) return;
      console.error('Init PayOS Error:', err);
      setError(err?.message || 'Không thể tạo link thanh toán PayOS. Vui lòng kiểm tra cấu hình PayOS trên server.');
    } finally {
      if (mountedRef.current && requestEpochRef.current === epoch) {
        setLoading(false);
      }
    }
  };

  // Polling kiểm tra trạng thái giao dịch
  const startPolling = (paymentId, epoch) => {
    clearPoll();

    pollIntervalRef.current = setInterval(async () => {
      try {
        const res = await paymentsAPI.getPayOSStatus(paymentId);
        if (!mountedRef.current || requestEpochRef.current !== epoch) return;
        if (res.status === 'CONFIRMED' || res.isPaid) {
          handlePaidSuccess();
        }
      } catch {
        // Silent poll error
      }
    }, 2500);
  };

  const handlePaidSuccess = () => {
    clearPoll();
    if (!mountedRef.current) return;
    setIsSuccess(true);
    setTimeout(() => {
      if (!mountedRef.current) return;
      if (onSuccess) onSuccess();
      if (onClose) onClose();
    }, 2500);
  };

  // Nút kiểm tra thủ công
  const handleCheckManual = async () => {
    const epoch = requestEpochRef.current;
    setCheckingManual(true);
    try {
      const res = await paymentsAPI.getPayOSStatus(payment.id);
      if (!mountedRef.current || requestEpochRef.current !== epoch) return;
      if (res.status === 'CONFIRMED' || res.isPaid) {
        handlePaidSuccess();
      } else {
        alert('Hệ thống chưa nhận được tiền từ ngân hàng. Nếu bạn vừa chuyển, vui lòng đợi 5-10 giây để ngân hàng xử lý nhé!');
      }
    } catch (err) {
      if (!mountedRef.current || requestEpochRef.current !== epoch) return;
      alert('Lỗi kiểm tra: ' + (err.message || 'Không thể kết nối'));
    } finally {
      if (mountedRef.current && requestEpochRef.current === epoch) {
        setCheckingManual(false);
      }
    }
  };

  const handleCopy = (text, key) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => {
      if (mountedRef.current) setCopiedKey('');
    }, 2000);
  };

  // Tạo URL ảnh VietQR chuẩn
  const getVietQRImageUrl = () => {
    if (fallbackQrImage) return fallbackQrImage;
    if (!payData) return '';
    if (payData.qrCode && (payData.qrCode.startsWith('data:image') || payData.qrCode.startsWith('http'))) {
      return payData.qrCode;
    }
    const bin = payData.bin || '970422'; // Default MBBank
    const acc = payData.accountNumber || '';
    const amt = Math.round(Number(payData.amount || payment.amount));
    const desc = payData.description || `CSE ${payment.id.slice(0, 6)}`;
    const name = payData.accountName || '';

    if (!acc) return '';

    return `https://api.vietqr.io/image/${bin}-${acc}-compact2.png?amount=${amt}&addInfo=${encodeURIComponent(desc)}&accountName=${encodeURIComponent(name)}`;
  };

  const displayAmount = Math.round(Number(staleQrNotice ? payment.amount : (payData?.amount || payment.amount)));
  const payeeDisplayName = payData?.accountName || session?.payer?.displayName || 'Người ứng tiền';
  const qrImageUrl = getVietQRImageUrl();

  return (
    <Modal isOpen={true} onClose={onClose} closeOnBackdrop={!isSuccess}>
      <Card className="payos-modal-card animate-scale-up" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <HitDadModalHeader
          className="payos-modal-header"
          badge="⚡ VietQR · PayOS Tự Động"
          badgeClassName="payos-badge"
          title="Thanh toán tiền sân bóng"
          titleClassName="payos-modal-title"
          subtitle={session?.title || 'Trận đấu CSE HitDad'}
          subtitleClassName="payos-modal-subtitle"
          onClose={!isSuccess ? onClose : undefined}
          closeClassName="payos-close-btn"
        />

        {/* Body */}
        <div className="payos-modal-body">
          {loading ? (
            <div style={{ textAlign: 'center', padding: '40px 0', color: '#64748b' }}>
              <span className="spinner"></span> Đang tạo mã VietQR thanh toán...
            </div>
          ) : error ? (
            <div style={{ textAlign: 'center', padding: '24px 0' }}>
              <Alert className="alert alert-error" style={{ marginBottom: 16 }}>
                <span>{error}</span>
              </Alert>
              <Button className="btn btn-primary btn-sm" onClick={initPaymentLink}>
                Thử lại
              </Button>
            </div>
          ) : isSuccess ? (
            /* Celebration Success State */
            <div className="payos-success-view">
              <div className="payos-success-icon">✓</div>
              <h3 className="payos-success-title">Thanh toán thành công!</h3>
              <p className="payos-success-desc">
                Hệ thống PayOS đã tự động gạch nợ cho bạn. Trận đấu đã được cập nhật.
              </p>
            </div>
          ) : (
            <>
              {staleQrNotice && (
                <Alert className="alert alert-warning" style={{ marginBottom: 4 }}>
                  <span>{staleQrNotice}</span>
                </Alert>
              )}

              {/* Amount Highlight */}
              <Card className="payos-amount-card">
                <span className="payos-amount-label">Số tiền cần chuyển:</span>
                <span className="payos-amount-value">
                  {displayAmount.toLocaleString('vi-VN')}đ
                </span>
              </Card>

              {/* QR Code Container */}
              {qrImageUrl && (
                <div className="payos-qr-container">
                  <div className="payos-qr-image-wrapper">
                    <img
                      src={qrImageUrl}
                      alt={fallbackQrImage ? 'QR cá nhân người ứng tiền' : 'VietQR PayOS'}
                      className="payos-qr-image"
                    />
                  </div>

                  {!staleQrNotice && (
                    <div className="payos-live-status">
                      <span className="payos-pulse-dot"></span>
                      <span>Đang chờ chuyển khoản... (Tự động nhận diện)</span>
                    </div>
                  )}
                </div>
              )}

              {/* Transfer Details */}
              <div className="payos-details-list">
                <div className="payos-detail-row">
                  <span className="payos-detail-key">Người nhận:</span>
                  <span className="payos-detail-val">{payeeDisplayName}</span>
                </div>

                {payData?.accountNumber && (
                  <div className="payos-detail-row">
                    <span className="payos-detail-key">Số tài khoản:</span>
                    <span className="payos-detail-val">
                      <strong>{payData.accountNumber}</strong>
                      <Button
                        className="btn-copy-chip"
                        onClick={() => handleCopy(payData.accountNumber, 'acc')}
                        title="Sao chép số tài khoản"
                      >
                        {copiedKey === 'acc' ? '✓ Đã chép' : 'Sao chép'}
                      </Button>
                    </span>
                  </div>
                )}

                {payData?.description && (
                  <div className="payos-detail-row">
                    <span className="payos-detail-key">Nội dung chuyển khoản:</span>
                    <span className="payos-detail-val">
                      <span className="payos-memo-highlight">{payData.description}</span>
                      <Button
                        className="btn-copy-chip"
                        onClick={() => handleCopy(payData.description, 'desc')}
                        title="Sao chép nội dung"
                      >
                        {copiedKey === 'desc' ? '✓ Đã chép' : 'Sao chép'}
                      </Button>
                    </span>
                  </div>
                )}
              </div>

              {!staleQrNotice && (
                <p className="payos-notice-text">
                  ⚠️ Vui lòng giữ <strong>đúng nội dung chuyển khoản</strong> trên để hệ thống ngân hàng tự động nhận diện và gạch nợ tức thì.
                </p>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        {!loading && !error && !isSuccess && (
          <div className="payos-modal-footer">
            {payData?.checkoutUrl && !staleQrNotice ? (
              <a
                href={payData.checkoutUrl}
                target="_blank"
                rel="noreferrer"
                className="btn-open-payos-web"
              >
                🔗 Mở trang PayOS
              </a>
            ) : (
              <div></div>
            )}

            <Button
              className="btn-check-payos-manual"
              onClick={handleCheckManual}
              disabled={checkingManual}
            >
              {checkingManual ? 'Đang kiểm tra...' : '⚡ Đã chuyển (Kiểm tra)'}
            </Button>
          </div>
        )}
      </Card>
    </Modal>
  );
}

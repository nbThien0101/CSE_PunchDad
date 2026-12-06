import { Alert, Badge, Button, Card, HitDadAvatar, HitDadModalHeader, Input, PitchLinesOverlay } from '../components/ui/index.jsx';
import { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { usersAPI } from '../services/api';
import Modal from '../components/Modal/Modal';
import PushNotificationCard from '../components/Notifications/PushNotificationCard';
import './Profile.css';

export default function Profile() {
  const { user, isClubMember, isPendingApproval, logout, updateUser, refreshUser } = useAuth();
  const [checkingApproval, setCheckingApproval] = useState(false);
  const [approvalNotice, setApprovalNotice] = useState(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({
    displayName: user?.displayName || '',
    phone: user?.phone || '',
    bankInfo: user?.bankInfo || '',
    isGoalkeeper: user?.isGoalkeeper || false,
  });
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

  // Change Password state
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [copiedUsername, setCopiedUsername] = useState(false);

  // QR Code state
  const [qrImage, setQrImage] = useState(null);
  const [qrLoading, setQrLoading] = useState(true);
  const [qrUploading, setQrUploading] = useState(false);
  const [qrPreview, setQrPreview] = useState(null);
  const fileInputRef = useRef(null);

  // Avatar state
  const [avatarPreview, setAvatarPreview] = useState(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const avatarInputRef = useRef(null);

  // Load QR code on mount for club members
  useEffect(() => {
    if (user?.id && isClubMember) {
      loadQRCode();
    } else {
      setQrLoading(false);
    }
  }, [user?.id, isClubMember]);

  // Sync form when user changes and not currently editing
  useEffect(() => {
    if (user && !editing) {
      setForm({
        displayName: user.displayName || '',
        phone: user.phone || '',
        bankInfo: user.bankInfo || '',
        isGoalkeeper: user.isGoalkeeper || false,
      });
    }
  }, [user, editing]);

  const loadQRCode = async () => {
    try {
      setQrLoading(true);
      const data = await usersAPI.getQRCode(user.id);
      setQrImage(data.qrCodeImage || null);
    } catch {
      // No QR code yet — that's fine
    } finally {
      setQrLoading(false);
    }
  };

  const handleCopyUsername = () => {
    if (user?.username) {
      navigator.clipboard.writeText(user.username);
      setCopiedUsername(true);
      setTimeout(() => setCopiedUsername(false), 2000);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPasswordError('');

    if (!passwordForm.currentPassword) {
      setPasswordError('Vui lòng nhập mật khẩu hiện tại');
      return;
    }
    if (!passwordForm.newPassword || passwordForm.newPassword.length < 6) {
      setPasswordError('Mật khẩu mới phải có tối thiểu 6 ký tự');
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setPasswordError('Mật khẩu xác nhận không trùng khớp');
      return;
    }
    if (passwordForm.currentPassword === passwordForm.newPassword) {
      setPasswordError('Mật khẩu mới không được trùng với mật khẩu hiện tại');
      return;
    }

    try {
      setChangingPassword(true);
      const res = await usersAPI.changePassword({
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });

      if (res.error) {
        setPasswordError(res.error);
        return;
      }

      // Password changes revoke every existing session, including this one.
      logout();
      setShowPasswordModal(false);
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setTimeout(() => setSuccess(''), 5000);
    } catch (err) {
      setPasswordError(err.message || 'Đổi mật khẩu thất bại. Vui lòng thử lại.');
    } finally {
      setChangingPassword(false);
    }
  };

  // ====== Avatar Handlers ======
  const handleAvatarSelect = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const validTypes = ['image/png', 'image/jpeg', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      setError('Chỉ chấp nhận ảnh đại diện định dạng PNG, JPEG hoặc WebP');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError('Ảnh gốc tối đa 5MB');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDim = 400;
        let width = img.width;
        let height = img.height;

        // Center crop square
        const minSide = Math.min(width, height);
        const startX = (width - minSide) / 2;
        const startY = (height - minSide) / 2;

        const outDim = Math.min(minSide, maxDim);
        canvas.width = outDim;
        canvas.height = outDim;

        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, startX, startY, minSide, minSide, 0, 0, outDim, outDim);
        const compressedBase64 = canvas.toDataURL('image/jpeg', 0.85);
        setAvatarPreview(compressedBase64);
        setError('');
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  };

  const handleUploadAvatar = async () => {
    if (!avatarPreview) return;

    setAvatarUploading(true);
    setError('');

    try {
      const data = await usersAPI.uploadAvatar(avatarPreview);
      if (data.error) {
        setError(data.error);
      } else {
        updateUser({ avatar: data.avatar });
        setAvatarPreview(null);
        setSuccess('Cập nhật ảnh đại diện thành công!');
        setTimeout(() => setSuccess(''), 3000);
      }
    } catch {
      setError('Upload ảnh đại diện thất bại, vui lòng thử lại');
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleDeleteAvatar = async () => {
    if (!confirm('Bạn có chắc muốn xóa ảnh đại diện?')) return;

    setError('');
    try {
      const data = await usersAPI.deleteAvatar();
      if (data.error) {
        setError(data.error);
      } else {
        updateUser({ avatar: null });
        setAvatarPreview(null);
        setSuccess('Đã xóa ảnh đại diện');
        setTimeout(() => setSuccess(''), 3000);
      }
    } catch {
      setError('Xóa ảnh đại diện thất bại, vui lòng thử lại');
    }
  };

  const handleCancelAvatar = () => {
    setAvatarPreview(null);
    if (avatarInputRef.current) avatarInputRef.current.value = '';
  };

  const handleChange = (e) => {
    setForm(prev => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleStartEdit = () => {
    setForm({
      displayName: user?.displayName || '',
      phone: user?.phone || '',
      bankInfo: user?.bankInfo || '',
      isGoalkeeper: user?.isGoalkeeper || false,
    });
    setEditing(true);
    setError('');
  };

  const handleCancel = () => {
    setForm({
      displayName: user?.displayName || '',
      phone: user?.phone || '',
      bankInfo: user?.bankInfo || '',
      isGoalkeeper: user?.isGoalkeeper || false,
    });
    setEditing(false);
    setError('');
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    // Validate phone if provided
    if (form.phone && form.phone.trim()) {
      const cleanPhone = form.phone.trim().replace(/[\s.-]/g, '');
      const phoneRegex = /^(0|\+84)(3|5|7|8|9)\d{8}$/;
      if (!phoneRegex.test(cleanPhone)) {
        setError('Số điện thoại không hợp lệ. Vui lòng nhập số điện thoại Việt Nam gồm 10 chữ số (VD: 0901234567)');
        return;
      }
    }

    setSaving(true);

    try {
      const data = await usersAPI.updateProfile({
        ...form,
        phone: form.phone ? form.phone.trim().replace(/[\s.-]/g, '') : '',
      });
      if (data.error) {
        setError(data.error);
      } else {
        updateUser(data.user);
        setForm({
          displayName: data.user.displayName || '',
          phone: data.user.phone || '',
          bankInfo: data.user.bankInfo || '',
          isGoalkeeper: data.user.isGoalkeeper || false,
        });
        setSuccess('Cập nhật thông tin thành công!');
        setEditing(false);
        setTimeout(() => setSuccess(''), 3000);
      }
    } catch {
      setError('Có lỗi xảy ra, vui lòng thử lại');
    } finally {
      setSaving(false);
    }
  };

  // QR Code handlers
  const handleFileSelect = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    // Validate type
    const validTypes = ['image/png', 'image/jpeg', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      setError('Chỉ chấp nhận ảnh PNG, JPEG hoặc WebP');
      return;
    }

    // Validate size (2MB)
    if (file.size > 2 * 1024 * 1024) {
      setError('Ảnh QR code tối đa 2MB');
      return;
    }

    // Read as Base64 and show preview
    const reader = new FileReader();
    reader.onload = (event) => {
      setQrPreview(event.target.result);
      setError('');
    };
    reader.readAsDataURL(file);
  };

  const handleUploadQR = async () => {
    if (!qrPreview) return;

    setQrUploading(true);
    setError('');

    try {
      const data = await usersAPI.uploadQRCode(qrPreview);
      if (data.error) {
        setError(data.error);
      } else {
        setQrImage(qrPreview);
        setQrPreview(null);
        setSuccess('Upload QR code thành công!');
        setTimeout(() => setSuccess(''), 3000);
      }
    } catch {
      setError('Upload thất bại, vui lòng thử lại');
    } finally {
      setQrUploading(false);
    }
  };

  const handleDeleteQR = async () => {
    if (!confirm('Bạn có chắc muốn xóa ảnh QR code?')) return;

    try {
      const data = await usersAPI.deleteQRCode();
      if (data.error) {
        setError(data.error);
      } else {
        setQrImage(null);
        setQrPreview(null);
        setSuccess('Đã xóa QR code');
        setTimeout(() => setSuccess(''), 3000);
      }
    } catch {
      setError('Xóa thất bại, vui lòng thử lại');
    }
  };

  const handleCancelPreview = () => {
    setQrPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleCheckApprovalStatus = async () => {
    if (checkingApproval) return;
    setCheckingApproval(true);
    setApprovalNotice(null);
    try {
      const nextUser = await refreshUser();
      if (nextUser && nextUser.role !== 'GUEST' && nextUser.membershipStatus === 'APPROVED') {
        setApprovalNotice({
          type: 'success',
          text: 'Đã được duyệt vào CLB! Tài khoản của bạn đã trở thành thành viên chính thức.',
        });
      } else {
        setApprovalNotice({
          type: 'info',
          text: 'Tài khoản của bạn vẫn đang ở vai trò Khách chờ Admin duyệt.',
        });
      }
    } catch (err) {
      setApprovalNotice({
        type: 'error',
        text: err?.message || 'Không thể kiểm tra trạng thái duyệt lúc này.',
      });
    } finally {
      setCheckingApproval(false);
    }
  };

  // Anonymous Guest View
  if (!user) {
    return (
      <div className="profile-page animate-fade-in">
        <h1 className="page-title">Tài khoản</h1>
        <p className="page-subtitle">Chế độ Khách (Chỉ xem)</p>

        <Card className="profile-card profile-guest-card card">
          <div className="profile-header">
            <PitchLinesOverlay />
            <div className="profile-avatar-wrapper">
              <HitDadAvatar name="Khách" fallback="K" className="profile-avatar" />
            </div>
            <div className="profile-header-info">
              <h2 className="profile-name">Khách tham quan</h2>
              <span className="profile-username">Chưa đăng nhập · Quyền chỉ xem</span>
            </div>
          </div>

          <div className="profile-guest-body">
            <p className="profile-guest-lead">
              Đăng nhập hoặc đăng ký tài khoản thành viên CLB <strong>CSE HitDad</strong> để mở khóa đầy đủ tính năng:
            </p>
            <ul className="profile-guest-perks">
              <li>Bình chọn tham gia &amp; đề xuất khung giờ đá</li>
              <li>Theo dõi điểm danh, đội hình chia cân bằng theo Tier</li>
              <li>Thanh toán VietQR tự động &amp; nhận thông báo đẩy</li>
            </ul>
            <div className="profile-guest-actions">
              <Link to="/login" className="btn btn-primary" id="btn-guest-login">
                Đăng nhập
              </Link>
              <Link to="/register" className="btn btn-outline" id="btn-guest-register">
                Đăng ký thành viên CLB
              </Link>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  // Pending Approval Guest View
  if (isPendingApproval) {
    return (
      <div className="profile-page animate-fade-in">
        <h1 className="page-title">Tài khoản</h1>
        <p className="page-subtitle">Vai trò Khách · Đang chờ Admin duyệt</p>

        <Card className="profile-card profile-pending-card card">
          <div className="profile-header">
            <PitchLinesOverlay />
            <div className="profile-avatar-wrapper">
              <HitDadAvatar name={user?.displayName} fallback="K" className="profile-avatar" />
            </div>
            <div className="profile-header-info">
              <h2 className="profile-name">{user?.displayName}</h2>
              <span className="profile-username">@{user?.username}</span>
              <Badge className="badge badge-pending" style={{ marginTop: 6 }}>
                Khách · Đang chờ Admin duyệt
              </Badge>
            </div>
          </div>

          <div className="profile-guest-body">
            {approvalNotice && (
              <Alert
                className={`alert ${
                  approvalNotice.type === 'success'
                    ? 'alert-success'
                    : approvalNotice.type === 'error'
                      ? 'alert-error'
                      : 'alert-info'
                }`}
                style={{ marginBottom: 16 }}
              >
                <span>{approvalNotice.text}</span>
              </Alert>
            )}

            <div className="profile-fields" style={{ padding: 0, marginBottom: 18 }}>
              <div className="profile-field">
                <span className="profile-field-label">Email đăng ký</span>
                <span className="profile-field-value">{user?.email || 'Chưa cập nhật'}</span>
              </div>
              <div className="profile-field">
                <span className="profile-field-label">Trạng thái</span>
                <span className="profile-field-value">Chờ Admin duyệt vào CLB</span>
              </div>
            </div>

            <p className="profile-guest-lead">
              Trong thời gian chờ duyệt, bạn có thể xem lịch thi đấu và danh sách thành viên. Sau khi Admin phê duyệt, hãy bấm nút bên dưới để cập nhật quyền.
            </p>

            <div className="profile-guest-actions">
              <Button
                type="button"
                className="btn btn-primary"
                onClick={handleCheckApprovalStatus}
                disabled={checkingApproval}
                id="btn-check-approval"
              >
                {checkingApproval ? 'Đang kiểm tra...' : 'Kiểm tra trạng thái duyệt'}
              </Button>
              <Button
                type="button"
                className="btn btn-danger"
                onClick={logout}
                id="btn-logout-pending"
              >
                Đăng xuất
              </Button>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="profile-page animate-fade-in">
      <h1 className="page-title">Hồ sơ cá nhân</h1>
      <p className="page-subtitle">Quản lý thông tin tài khoản và phương thức nhận tiền</p>

      {success && (
        <Alert className="alert alert-success">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
          <span>{success}</span>
        </Alert>
      )}
      {error && (
        <Alert className="alert alert-error">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="8" x2="12" y2="12"></line>
            <line x1="12" y1="16" x2="12.01" y2="16"></line>
          </svg>
          <span>{error}</span>
        </Alert>
      )}

      {/* ====== Profile Info Card ====== */}
      <Card className="profile-card card">
        <div className="profile-header">
          <PitchLinesOverlay />
          <div className="profile-avatar-wrapper">
            <HitDadAvatar
              src={avatarPreview || user?.avatar}
              name={user?.displayName}
              fallback="?"
              className={`profile-avatar ${avatarPreview ? 'has-preview' : ''}`}
              imgClassName="profile-avatar-img"
              onClick={() => avatarInputRef.current?.click()}
              title="Nhấn để đổi ảnh đại diện"
            >
              <div className="profile-avatar-badge" title="Đổi ảnh đại diện">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
                  <circle cx="12" cy="13" r="4"></circle>
                </svg>
              </div>
            </HitDadAvatar>

            <Input
              ref={avatarInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleAvatarSelect}
              style={{ display: 'none' }}
              id="input-avatar-upload"
            />
          </div>

          <div className="profile-header-info">
            <h2 className="profile-name">{user?.displayName}</h2>
            <span className="profile-username">@{user?.username}</span>
            {user?.role === 'ADMIN' && <Badge className="badge badge-admin" style={{ marginLeft: 8 }}>Admin</Badge>}

            {avatarPreview && (
              <div className="avatar-preview-actions animate-fade-in">
                <Button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleUploadAvatar}
                  disabled={avatarUploading}
                  id="btn-save-avatar"
                >
                  {avatarUploading ? (
                    <><span className="spinner spinner-sm"></span> Lưu...</>
                  ) : (
                    'Lưu ảnh'
                  )}
                </Button>
                <Button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={handleCancelAvatar}
                  disabled={avatarUploading}
                  id="btn-cancel-avatar"
                >
                  Hủy
                </Button>
              </div>
            )}

            {!avatarPreview && user?.avatar && editing && (
              <div className="avatar-delete-link">
                <Button
                  type="button"
                  className="btn-text-danger"
                  onClick={handleDeleteAvatar}
                  id="btn-delete-avatar"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '4px' }}>
                    <polyline points="3 6 5 6 21 6"></polyline>
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                  </svg>
                  Xóa ảnh đại diện
                </Button>
              </div>
            )}
          </div>

          {!editing && (
            <Button
              className="btn btn-outline btn-sm profile-edit-btn"
              onClick={handleStartEdit}
              id="btn-edit-profile"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '4px' }}>
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
              </svg>
              Chỉnh sửa
            </Button>
          )}
        </div>

        {editing ? (
          <form onSubmit={handleSaveProfile} className="profile-edit-form animate-fade-in">
            <div className="form-group">
              <label className="form-label">Tên hiển thị <span className="required">*</span></label>
              <Input
                type="text"
                name="displayName"
                value={form.displayName}
                onChange={handleChange}
                className="form-input"
                placeholder="Nhập tên hiển thị"
                maxLength={50}
                required
                id="input-display-name"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Số điện thoại</label>
              <Input
                type="tel"
                name="phone"
                value={form.phone}
                onChange={handleChange}
                className="form-input"
                placeholder="VD: 0901234567"
                id="input-phone"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Thông tin ngân hàng</label>
              <Input
                type="text"
                name="bankInfo"
                value={form.bankInfo}
                onChange={handleChange}
                className="form-input"
                placeholder="VD: Vietcombank - 1234567890 - Nguyen Van A"
                id="input-bank-info"
              />
              <span className="form-hint">Số tài khoản, ngân hàng, tên chủ TK</span>
            </div>

            <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '14px', padding: '10px 14px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
              <Input
                type="checkbox"
                id="input-is-goalkeeper"
                name="isGoalkeeper"
                checked={form.isGoalkeeper}
                onChange={(e) => setForm(prev => ({ ...prev, isGoalkeeper: e.target.checked }))}
                style={{ width: 18, height: 18, accentColor: 'var(--primary-600)', cursor: 'pointer' }}
              />
              <label htmlFor="input-is-goalkeeper" className="form-label" style={{ margin: 0, cursor: 'pointer', fontWeight: 600, color: '#1e293b' }}>
                Tôi có thể bắt gôn (Thủ môn / GK)
              </label>
            </div>

            <div className="profile-edit-actions">
              <Button
                type="submit"
                className="btn btn-primary"
                disabled={saving}
                id="btn-save-profile"
              >
                {saving ? (
                  <><span className="spinner spinner-sm"></span> Đang lưu...</>
                ) : (
                  'Lưu thay đổi'
                )}
              </Button>
              <Button
                type="button"
                className="btn btn-ghost"
                onClick={handleCancel}
                disabled={saving}
                id="btn-cancel-edit"
              >
                Hủy
              </Button>
            </div>
          </form>
        ) : (
          <div className="profile-fields">
            <div className="profile-field">
              <span className="profile-field-label">Số điện thoại</span>
              <span className="profile-field-value">{user?.phone || 'Chưa cập nhật'}</span>
            </div>
            <div className="profile-field">
              <span className="profile-field-label">Thông tin ngân hàng</span>
              <span className="profile-field-value">{user?.bankInfo || 'Chưa cập nhật'}</span>
            </div>
            <div className="profile-field">
              <span className="profile-field-label">Vị trí thi đấu</span>
              <span className="profile-field-value">
                {user?.isGoalkeeper ? (
                  <span className="badge-gk">Thủ môn (GK)</span>
                ) : (
                  'Cầu thủ sân'
                )}
              </span>
            </div>
          </div>
        )}
      </Card>

      {/* ====== Push Notification Card ====== */}
      <PushNotificationCard />

      {/* ====== Account & Security Card ====== */}
      <Card className="profile-security-card card">
        <div className="profile-card-header">
          <div className="profile-card-title-group">
            <h3>Tài khoản & Bảo mật</h3>
            <p className="text-muted">Thông tin đăng nhập và quản lý mật khẩu tài khoản</p>
          </div>
        </div>

        <div className="security-credentials-list">
          {/* Tên đăng nhập */}
          <div className="credential-row">
            <div className="credential-icon-box">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                <circle cx="12" cy="7" r="4"></circle>
              </svg>
            </div>
            <div className="credential-info">
              <span className="credential-label">Tên đăng nhập (Username)</span>
              <div className="credential-val-box">
                <span className="credential-val-text font-mono">@{user?.username}</span>
                <Button
                  type="button"
                  className="btn-copy-tag"
                  onClick={handleCopyUsername}
                  title="Sao chép tên đăng nhập"
                >
                  {copiedUsername ? 'Đã chép ✓' : 'Sao chép'}
                </Button>
              </div>
            </div>
          </div>

          {/* Email đăng nhập */}
          <div className="credential-row">
            <div className="credential-icon-box">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                <polyline points="22,6 12,13 2,6"></polyline>
              </svg>
            </div>
            <div className="credential-info">
              <span className="credential-label">Email đăng nhập</span>
              <div className="credential-val-box">
                <span className="credential-val-text">{user?.email || 'Chưa cập nhật email'}</span>
                {user?.email && <Badge className="badge badge-success badge-sm">Đã xác thực</Badge>}
              </div>
              <span className="credential-note">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'inline', verticalAlign: '-1px', marginRight: '4px' }}>
                  <circle cx="12" cy="12" r="10"></circle>
                  <line x1="12" y1="16" x2="12" y2="12"></line>
                  <line x1="12" y1="8" x2="12.01" y2="8"></line>
                </svg>
                Có thể sử dụng email này làm tên đăng nhập vào hệ thống
              </span>
            </div>
          </div>

          {/* Mật khẩu */}
          <div className="credential-row">
            <div className="credential-icon-box">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
              </svg>
            </div>
            <div className="credential-info">
              <span className="credential-label">Mật khẩu</span>
              <div className="credential-val-box">
                <span className="credential-val-text credential-pwd-mask">••••••••••••</span>
                <Badge className="badge badge-neutral badge-sm">Bảo mật Bcrypt</Badge>
              </div>
              <span className="credential-note">Mật khẩu được mã hóa an toàn 1 chiều và bảo vệ tuyệt đối</span>
            </div>
            <Button
              type="button"
              className="btn btn-outline btn-sm credential-change-btn"
              onClick={() => {
                setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
                setPasswordError('');
                setShowPasswordModal(true);
              }}
              id="btn-open-change-password"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '6px' }}>
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
              </svg>
              Đổi mật khẩu
            </Button>
          </div>
        </div>
      </Card>

      {/* ====== QR Code Card ====== */}
      <Card className="profile-qr-card card">
        <div className="profile-qr-header">
          <h3>Mã QR thanh toán</h3>
          <p className="text-muted">Hình ảnh mã QR ngân hàng để các thành viên quét chuyển tiền</p>
        </div>

        {qrLoading ? (
          <div className="qr-loading">
            <div className="spinner"></div>
            <span>Đang tải...</span>
          </div>
        ) : (
          <div className="qr-content">
            {/* Current QR or Preview */}
            {(qrPreview || qrImage) && (
              <div className="qr-image-container animate-fade-in">
                <img
                  src={qrPreview || qrImage}
                  alt="QR Code"
                  className={`qr-image ${qrPreview ? 'qr-preview-border' : ''}`}
                />
                {qrPreview && (
                  <span className="qr-preview-badge">Xem trước</span>
                )}
              </div>
            )}

            {/* Upload area when no image and no preview */}
            {!qrImage && !qrPreview && (
              <div
                className="qr-upload-area"
                onClick={() => fileInputRef.current?.click()}
              >
                <div className="qr-upload-icon">
                  <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                    <circle cx="8.5" cy="8.5" r="1.5"></circle>
                    <polyline points="21 15 16 10 5 21"></polyline>
                  </svg>
                </div>
                <p className="qr-upload-text">Nhấn để tải lên ảnh mã QR</p>
                <p className="qr-upload-hint">PNG, JPEG, WebP • Tối đa 2MB</p>
              </div>
            )}

            <Input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileSelect}
              className="qr-file-input"
              id="input-qr-upload"
            />

            {/* Action buttons */}
            <div className="qr-actions">
              {qrPreview ? (
                <>
                  <Button
                    className="btn btn-primary"
                    onClick={handleUploadQR}
                    disabled={qrUploading}
                    id="btn-confirm-qr"
                  >
                    {qrUploading ? (
                      <><span className="spinner spinner-sm"></span> Đang tải lên...</>
                    ) : (
                      'Xác nhận lưu QR'
                    )}
                  </Button>
                  <Button
                    className="btn btn-ghost"
                    onClick={handleCancelPreview}
                    disabled={qrUploading}
                    id="btn-cancel-qr"
                  >
                    Hủy
                  </Button>
                </>
              ) : qrImage ? (
                <>
                  <Button
                    className="btn btn-outline btn-sm"
                    onClick={() => fileInputRef.current?.click()}
                    id="btn-change-qr"
                  >
                    Đổi ảnh khác
                  </Button>
                  <Button
                    className="btn btn-danger btn-sm"
                    onClick={handleDeleteQR}
                    id="btn-delete-qr"
                  >
                    Xóa mã QR
                  </Button>
                </>
              ) : null}
            </div>
          </div>
        )}
      </Card>

      {/* ====== Danger Zone ====== */}
      <Card className="profile-danger card">
        <h3>Phiên làm việc</h3>
        <p className="text-muted" style={{ marginBottom: 'var(--space-4)', fontSize: '0.85rem' }}>
          Đăng xuất khỏi tài khoản trên thiết bị này
        </p>
        <Button className="btn btn-danger btn-sm" onClick={logout} id="btn-logout-profile">
          Đăng xuất
        </Button>
      </Card>

      {/* ====== Change Password Modal ====== */}
      <Modal
        isOpen={showPasswordModal}
        onClose={() => !changingPassword && setShowPasswordModal(false)}
        className="modal-change-password"
      >
        <Card className="modal-card cpw-card">
          <HitDadModalHeader
            className="modal-header"
            titleAs="h3"
            title="Đổi mật khẩu tài khoản"
            titleClassName="modal-title"
            subtitle="Cập nhật mật khẩu mới để bảo mật tài khoản"
            subtitleClassName="modal-subtitle"
            icon={(
              <div className="modal-header-icon-box">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                  <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                </svg>
              </div>
            )}
            onClose={() => !changingPassword && setShowPasswordModal(false)}
          />

          <form onSubmit={handleChangePassword}>
            <div className="cpw-body">
              {passwordError && (
                <Alert className="alert alert-error" style={{ marginBottom: 'var(--space-4)' }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="12" y1="8" x2="12" y2="12"></line>
                    <line x1="12" y1="16" x2="12.01" y2="16"></line>
                  </svg>
                  <span>{passwordError}</span>
                </Alert>
              )}

              <div className="form-group">
                <label className="form-label" htmlFor="input-current-password">
                  Mật khẩu hiện tại <span className="required">*</span>
                </label>
                <div className="password-input-wrapper">
                  <Input
                    id="input-current-password"
                    type={showCurrentPw ? 'text' : 'password'}
                    className="form-input password-input"
                    placeholder="Nhập mật khẩu hiện tại..."
                    value={passwordForm.currentPassword}
                    onChange={(e) => setPasswordForm(prev => ({ ...prev, currentPassword: e.target.value }))}
                    required
                    autoFocus
                  />
                  <Button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => setShowCurrentPw(!showCurrentPw)}
                    title={showCurrentPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    tabIndex={-1}
                  >
                    {showCurrentPw ? (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
                        <line x1="1" y1="1" x2="23" y2="23"></line>
                      </svg>
                    ) : (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                        <circle cx="12" cy="12" r="3"></circle>
                      </svg>
                    )}
                  </Button>
                </div>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="input-new-password">
                  Mật khẩu mới <span className="required">*</span>
                </label>
                <div className="password-input-wrapper">
                  <Input
                    id="input-new-password"
                    type={showNewPw ? 'text' : 'password'}
                    className="form-input password-input"
                    placeholder="Tối thiểu 6 ký tự..."
                    value={passwordForm.newPassword}
                    onChange={(e) => setPasswordForm(prev => ({ ...prev, newPassword: e.target.value }))}
                    required
                    minLength={6}
                  />
                  <Button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => setShowNewPw(!showNewPw)}
                    title={showNewPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    tabIndex={-1}
                  >
                    {showNewPw ? (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
                        <line x1="1" y1="1" x2="23" y2="23"></line>
                      </svg>
                    ) : (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                        <circle cx="12" cy="12" r="3"></circle>
                      </svg>
                    )}
                  </Button>
                </div>
                <span className="form-hint">Mật khẩu mới phải có tối thiểu 6 ký tự</span>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="input-confirm-password">
                  Xác nhận mật khẩu mới <span className="required">*</span>
                </label>
                <div className="password-input-wrapper">
                  <Input
                    id="input-confirm-password"
                    type={showConfirmPw ? 'text' : 'password'}
                    className="form-input password-input"
                    placeholder="Nhập lại mật khẩu mới..."
                    value={passwordForm.confirmPassword}
                    onChange={(e) => setPasswordForm(prev => ({ ...prev, confirmPassword: e.target.value }))}
                    required
                    minLength={6}
                  />
                  <Button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => setShowConfirmPw(!showConfirmPw)}
                    title={showConfirmPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    tabIndex={-1}
                  >
                    {showConfirmPw ? (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
                        <line x1="1" y1="1" x2="23" y2="23"></line>
                      </svg>
                    ) : (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                        <circle cx="12" cy="12" r="3"></circle>
                      </svg>
                    )}
                  </Button>
                </div>
              </div>
            </div>

            <div className="cpw-footer">
              <Button
                type="button"
                className="btn btn-ghost"
                onClick={() => setShowPasswordModal(false)}
                disabled={changingPassword}
                id="btn-cancel-change-password"
              >
                Hủy
              </Button>
              <Button
                type="submit"
                className="btn btn-primary"
                disabled={changingPassword}
                id="btn-submit-change-password"
              >
                {changingPassword ? (
                  <><span className="spinner spinner-sm"></span> Đang cập nhật...</>
                ) : (
                  'Lưu mật khẩu mới'
                )}
              </Button>
            </div>
          </form>
        </Card>
      </Modal>
    </div>
  );
}

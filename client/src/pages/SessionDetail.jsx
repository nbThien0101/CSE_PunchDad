import {
  Alert,
  Badge,
  Button,
  Card,
  HitDadAvatar,
  HitDadGuestBanner,
  HitDadModalHeader,
  HitDadTierBadge,
  Input,
  PitchLinesOverlay,
  Select,
  Textarea,
} from '../components/ui/index.jsx';
import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { sessionsAPI, votesAPI, paymentsAPI, usersAPI, attendanceAPI } from '../services/api';
import TeamGeneratorModal from '../components/TeamGenerator/TeamGeneratorModal';
import AttendanceDashboardModal from '../components/Attendance/AttendanceDashboardModal';
import AdminAdjustVoteModal from '../components/Vote/AdminAdjustVoteModal';
import PayOSModal from '../components/Payment/PayOSModal';
import Modal from '../components/Modal/Modal';
import Toast from '../components/Toast/Toast';
import { getGoogleMapsLinks } from '../utils/googleMaps';
import { rankTimeSlots, getSlotRegistrations } from '../utils/timeSlots';
import './SessionDetail.css';

const STATUS_CONFIG = {
  VOTING: { label: 'Đang bình chọn', className: 'badge-voting' },
  CONFIRMED: { label: 'Đủ người chơi', className: 'badge-confirmed' },
  BOOKED: { label: 'Đã đặt sân', className: 'badge-booked' },
  COMPLETED: { label: 'Đã hoàn thành', className: 'badge-completed' },
  CANCELLED: { label: 'Đã hủy', className: 'badge-cancelled' },
};

export default function SessionDetail() {
  const { id } = useParams();
  const location = useLocation();
  const { user, isAdmin, isClubMember, isGuest, isPendingApproval } = useAuth();
  const navigate = useNavigate();
  const handledPaymentLinkRef = useRef('');
  const [session, setSession] = useState(null);
  const [payments, setPayments] = useState([]);
  const [paymentSummary, setPaymentSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState('');
  const [error, setErrorState] = useState('');
  const [payerQR, setPayerQR] = useState(null);
  const [qrExpanded, setQrExpanded] = useState(false);
  const [success, setSuccessState] = useState('');
  const [selectedTimeSlotIds, setSelectedTimeSlotIds] = useState([]);
  const [registrationSlotId, setRegistrationSlotId] = useState(null);
  const [showAddTimeSlot, setShowAddTimeSlot] = useState(false);
  const [newTimeSlot, setNewTimeSlot] = useState({ startTime: '', endTime: '' });
  const [timeSlotError, setTimeSlotError] = useState('');
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancellationNote, setCancellationNote] = useState('');

  const setError = (message) => {
    setErrorState(message);
    if (message) setSuccessState('');
  };

  const setSuccess = (message) => {
    setSuccessState(message);
    if (message) setErrorState('');
  };

  // Attendance & Matchday states
  const [showAttendanceModal, setShowAttendanceModal] = useState(false);
  const [showAdminVoteModal, setShowAdminVoteModal] = useState(false);
  const [adminVoteTargetUserId, setAdminVoteTargetUserId] = useState('');
  const [useAttendedOnlyForGen, setUseAttendedOnlyForGen] = useState(false);
  const [declineModal, setDeclineModal] = useState({
    isOpen: false,
    isLate: false,
    minutesBefore: null,
    reason: '',
  });

  // Admin booking form
  const [bookForm, setBookForm] = useState({
    totalCost: '',
    payerId: '',
    splitCount: '',
    selectedTimeSlotId: '',
  });

  // Admin edit session state
  const [showEditModal, setShowEditModal] = useState(false);
  const [showTeamGenModal, setShowTeamGenModal] = useState(false);
  const [payOSPayment, setPayOSPayment] = useState(null);
  const [autoRebalance, setAutoRebalance] = useState(false);
  const [editForm, setEditForm] = useState({
    title: '',
    playDate: '',
    location: '',
    googleMapsUrl: '',
    minPlayers: 6,
    maxPlayers: 14,
    status: 'VOTING',
    cancellationNote: '',
    totalCost: '',
    voteDeadline: '',
    timeSlots: [{ startTime: '17:00', endTime: '19:00' }],
  });
  const [editLoading, setEditLoading] = useState(false);

  useEffect(() => {
    setRegistrationSlotId(null);
    setShowAddTimeSlot(false);
    fetchData();

    // Kiểm tra redirect từ PayOS (payment_status=success)
    const params = new URLSearchParams(window.location.search);
    if (params.get('payment_status') === 'success') {
      window.history.replaceState({}, '', window.location.pathname);
      fetchData();
    }
  }, [id, isClubMember]);

  const myPayment = isClubMember ? payments.find(p => p.user?.id === user?.id) : null;

  useEffect(() => {
    if (loading || !session) return;
    const params = new URLSearchParams(location.search);
    const wantsOpenPayment = params.get('openPayment') === '1';
    const wantsPaymentSection = location.hash === '#payment' || wantsOpenPayment;
    if (!wantsPaymentSection) return;

    const rafId = window.requestAnimationFrame(() => {
      document.getElementById('payment')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    if (wantsOpenPayment && isClubMember && myPayment?.status === 'PENDING') {
      const linkKey = `${session.id}:${location.search}`;
      if (handledPaymentLinkRef.current !== linkKey) {
        handledPaymentLinkRef.current = linkKey;
        setPayOSPayment(myPayment);
        window.history.replaceState({}, '', `${window.location.pathname}#payment`);
      }
    }

    return () => window.cancelAnimationFrame(rafId);
  }, [loading, session?.id, location.hash, location.search, isClubMember, myPayment?.id, myPayment?.status]);

  const fetchData = async (preserveSlotSelection = false) => {
    try {
      const sessionData = await sessionsAPI.getById(id);
      setSession(sessionData.session);
      const currentVote = isClubMember
        ? sessionData.session?.votes?.find(v => v.user?.id === user?.id)
        : null;
      const currentTimeSlotIds = currentVote?.timeSlotVotes?.map(item => item.timeSlotId) || [];
      if (!preserveSlotSelection) setSelectedTimeSlotIds(
        currentTimeSlotIds.length === 0 && sessionData.session?.timeSlots?.length === 1
          ? [sessionData.session.timeSlots[0].id]
          : currentTimeSlotIds,
      );

      const rankedSlots = rankTimeSlots(sessionData.session?.timeSlots || []);
      setBookForm(prev => ({
        ...prev,
        selectedTimeSlotId: rankedSlots.some(slot => slot.id === prev.selectedTimeSlotId)
          ? prev.selectedTimeSlotId
          : rankedSlots[0]?.id || '',
      }));

      if (isClubMember && ['BOOKED', 'COMPLETED'].includes(sessionData.session?.status)) {
        const paymentData = await paymentsAPI.getBySession(id);
        setPayments(paymentData.payments || []);
        setPaymentSummary(paymentData.summary);

        // Fetch payer's QR code
        const payerId = sessionData.session?.payer?.id;
        if (payerId) {
          try {
            const qrData = await usersAPI.getQRCode(payerId);
            setPayerQR(qrData.qrCodeImage || null);
          } catch {
            // No QR code available — that's ok
          }
        }
      } else {
        setPayments([]);
        setPaymentSummary(null);
        setPayerQR(null);
      }
    } catch {
      setError('Không thể tải session');
    } finally {
      setLoading(false);
    }
  };

  const handleAddTimeSlot = async (e) => {
    e.preventDefault();
    setTimeSlotError('');
    if (!newTimeSlot.startTime || !newTimeSlot.endTime || newTimeSlot.startTime >= newTimeSlot.endTime) {
      setTimeSlotError('Giờ kết thúc phải sau giờ bắt đầu.');
      return;
    }
    setActionLoading('addTimeSlot');
    try {
      const result = await sessionsAPI.addTimeSlot(id, newTimeSlot);
      if (result.error) {
        setTimeSlotError(result.error);
        return;
      }
      await fetchData(true);
      setSelectedTimeSlotIds(prev => [...new Set([...prev, result.timeSlot.id])]);
      setNewTimeSlot({ startTime: '', endTime: '' });
      setShowAddTimeSlot(false);
      setError('');
      setSuccess(result.message);
    } catch {
      setTimeSlotError('Không thể thêm khung giờ. Vui lòng thử lại.');
    } finally {
      setActionLoading('');
    }
  };

  const handleVote = async (status) => {
    if (status === 'JOIN' && session?.unpaidPreviousPayment) {
      setError(session.unpaidPreviousPayment.errorMessage || 'Bạn chưa thanh toán tiền sân ở trận đấu trước. Vui lòng hoàn tất thanh toán trước khi bình chọn tham gia.');
      return;
    }

    if (status === 'DECLINE') {
      const matchDate = new Date(session.playDate);
      const [h, m] = (session.startTime || '00:00').split(':').map(Number);
      matchDate.setHours(h || 0, m || 0, 0, 0);
      const minutesBefore = Math.round((matchDate.getTime() - Date.now()) / 60000);
      const isLate = minutesBefore < 120 || Boolean(session.isVoteLocked);

      // Nếu báo vắng sát giờ hoặc trước đó đã vote JOIN: mở popup hỏi lý do & cảnh báo
      if (isLate || userVote?.status === 'JOIN') {
        setDeclineModal({
          isOpen: true,
          isLate,
          minutesBefore,
          reason: '',
        });
        return;
      }
    }

    await submitVote(status);
  };

  const submitVote = async (status, reason = '') => {
    if (status === 'JOIN' && session?.timeSlots?.length && selectedTimeSlotIds.length === 0) {
      setError('Vui lòng chọn ít nhất một khung giờ bạn có thể tham gia');
      return;
    }
    setActionLoading('vote');
    try {
      const result = await votesAPI.cast({
        sessionId: id,
        status,
        reason,
        timeSlotIds: status === 'JOIN' ? selectedTimeSlotIds : [],
      });
      if (result.error) {
        setError(result.error);
      } else {
        setSuccess(result.message);
        await fetchData();
      }
    } catch (err) {
      setError(err?.message || 'Vote thất bại');
    } finally {
      setActionLoading('');
      setDeclineModal({ isOpen: false, isLate: false, minutesBefore: null, reason: '' });
    }
  };

  const handleToggleLockVote = async () => {
    setActionLoading('toggleLock');
    try {
      const isLocked = Boolean(session.isVoteLocked);
      const res = await attendanceAPI.toggleLockVote(session.id, !isLocked);
      setSuccess(res.message);
      await fetchData();
    } catch {
      setError('Lỗi khi cập nhật trạng thái chốt bình chọn');
    } finally {
      setActionLoading('');
    }
  };

  const handleBook = async (e) => {
    e.preventDefault();
    if (!bookForm.totalCost || !bookForm.payerId || (session.timeSlots?.length && !bookForm.selectedTimeSlotId)) {
      setError('Vui lòng điền đầy đủ thông tin');
      return;
    }
    setActionLoading('book');
    try {
      const payload = {
        status: 'BOOKED',
        totalCost: parseFloat(bookForm.totalCost),
        payerId: bookForm.payerId,
        selectedTimeSlotId: bookForm.selectedTimeSlotId,
      };
      if (bookForm.splitCount) {
        payload.splitCount = parseInt(bookForm.splitCount);
      }
      const result = await sessionsAPI.update(id, payload);
      if (result.error) {
        setError(result.error);
        return;
      }
      setSuccess('Đặt sân thành công!');
      await fetchData();
    } catch {
      setError('Đặt sân thất bại');
    } finally {
      setActionLoading('');
    }
  };

  const handleMarkPaid = async (paymentId) => {
    setActionLoading(paymentId);
    try {
      await paymentsAPI.markAsPaid(paymentId);
      setSuccess('Đã đánh dấu chuyển tiền');
      window.dispatchEvent(new Event('payments-changed'));
      await fetchData();
    } catch {
      setError('Thao tác thất bại');
    } finally {
      setActionLoading('');
    }
  };

  const handleConfirmPayment = async (paymentId) => {
    setActionLoading(paymentId);
    try {
      const result = await paymentsAPI.confirm(paymentId);
      setSuccess(result.message);
      window.dispatchEvent(new Event('payments-changed'));
      await fetchData();
    } catch {
      setError('Xác nhận thất bại');
    } finally {
      setActionLoading('');
    }
  };

  const handleGuestPaymentToggle = async (guestId, isPaid) => {
    setActionLoading(`guest-${guestId}`);
    try {
      await attendanceAPI.updateGuest(id, guestId, { isPaid });
      setSuccess(isPaid ? 'Đã đánh dấu khách mời đã thanh toán' : 'Đã bỏ đánh dấu thanh toán khách mời');
      window.dispatchEvent(new Event('payments-changed'));
      await fetchData();
    } catch {
      setError('Cập nhật trạng thái thanh toán khách mời thất bại');
    } finally {
      setActionLoading('');
    }
  };

  const handleCancel = () => {
    setCancellationNote('');
    setShowCancelModal(true);
  };

  const handleConfirmCancel = async (e) => {
    e.preventDefault();
    const note = cancellationNote.trim();
    if (!note) {
      setError('Vui lòng nhập lý do hủy trận đấu');
      return;
    }

    setActionLoading('cancel');
    setError('');
    try {
      const result = await sessionsAPI.delete(id, note);
      if (result?.error) {
        setError(result.error);
        return;
      }
      setShowCancelModal(false);
      setSuccess('Trận đấu đã được hủy và lưu ghi chú');
      await fetchData();
    } catch {
      setError('Hủy thất bại');
    } finally {
      setActionLoading('');
    }
  };

  const handleForceDelete = async () => {
    if (!window.confirm('Bạn chắc chắn muốn XÓA VĨNH VIỄN session này?\n\nTất cả dữ liệu (votes, payments) sẽ bị xóa và KHÔNG THỂ khôi phục!')) return;
    if (!window.confirm('Xác nhận lần cuối: Xóa vĩnh viễn session này?')) return;
    setActionLoading('forceDelete');
    try {
      await sessionsAPI.forceDelete(id);
      navigate('/');
    } catch {
      setError('Xóa thất bại');
    } finally {
      setActionLoading('');
    }
  };

  const handleDeleteTeams = async () => {
    if (!window.confirm('Bạn có chắc chắn muốn hủy danh sách đội đã chia?')) return;
    setActionLoading('deleteTeams');
    try {
      const res = await sessionsAPI.deleteTeams(id);
      setSession(res.session);
      setSuccess('Đã hủy danh sách đội thi đấu');
      setTimeout(() => setSuccess(''), 2500);
    } catch {
      setError('Hủy chia đội thất bại');
    } finally {
      setActionLoading('');
    }
  };

  // ====== Admin Edit Session Handlers ======
  const handleOpenEdit = () => {
    const playDateStr = session.playDate ? new Date(session.playDate).toISOString().split('T')[0] : '';
    let voteDeadlineStr = '';
    if (session.voteDeadline) {
      const d = new Date(session.voteDeadline);
      const tzOffset = d.getTimezoneOffset() * 60000;
      voteDeadlineStr = new Date(d.getTime() - tzOffset).toISOString().slice(0, 16);
    }

    setEditForm({
      title: session.title || '',
      playDate: playDateStr,
      location: session.location || '',
      googleMapsUrl: session.googleMapsUrl || '',
      minPlayers: session.minPlayers ?? 6,
      maxPlayers: session.maxPlayers ?? 14,
      status: session.status || 'VOTING',
      cancellationNote: session.cancellationNote || '',
      totalCost: session.totalCost ? String(session.totalCost) : '',
      voteDeadline: voteDeadlineStr,
      timeSlots: session.timeSlots?.length
        ? session.timeSlots.map(slot => ({ id: slot.id, startTime: slot.startTime, endTime: slot.endTime }))
        : [{ startTime: session.startTime || '17:00', endTime: session.endTime || '19:00' }],
    });
    setShowEditModal(true);
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    setEditLoading(true);
    setError('');

    try {
      const payload = {
        title: editForm.title.trim(),
        playDate: editForm.playDate,
        startTime: editForm.timeSlots[0].startTime,
        endTime: editForm.timeSlots[0].endTime,
        timeSlots: editForm.timeSlots,
        location: editForm.location.trim(),
        googleMapsUrl: editForm.googleMapsUrl.trim() || null,
        minPlayers: parseInt(editForm.minPlayers, 10),
        maxPlayers: parseInt(editForm.maxPlayers, 10),
        status: editForm.status,
        cancellationNote: editForm.status === 'CANCELLED' ? editForm.cancellationNote.trim() : null,
        voteDeadline: editForm.voteDeadline ? new Date(editForm.voteDeadline).toISOString() : null,
      };

      if (editForm.totalCost !== '') {
        payload.totalCost = parseFloat(editForm.totalCost);
      }

      const res = await sessionsAPI.update(id, payload);
      if (res.error) {
        setError(res.error);
      } else {
        setSuccess('Cập nhật thông tin session thành công!');
        setShowEditModal(false);
        await fetchData();
        setTimeout(() => setSuccess(''), 3000);
      }
    } catch {
      setError('Cập nhật session thất bại, vui lòng thử lại');
    } finally {
      setEditLoading(false);
    }
  };

  const toggleTimeSlot = (timeSlotId) => {
    setSelectedTimeSlotIds(prev => (
      prev.includes(timeSlotId)
        ? prev.filter(idValue => idValue !== timeSlotId)
        : [...prev, timeSlotId]
    ));
  };

  const toggleAllTimeSlots = () => {
    const allIds = session?.timeSlots?.map(slot => slot.id) || [];
    setSelectedTimeSlotIds(prev => prev.length === allIds.length ? [] : allIds);
  };

  const updateEditTimeSlot = (index, field, value) => {
    setEditForm(prev => ({
      ...prev,
      timeSlots: prev.timeSlots.map((slot, slotIndex) => (
        slotIndex === index ? { ...slot, [field]: value } : slot
      )),
    }));
  };

  const addEditTimeSlot = () => {
    setEditForm(prev => ({
      ...prev,
      timeSlots: [
        ...prev.timeSlots,
        { startTime: prev.timeSlots[prev.timeSlots.length - 1]?.endTime || '', endTime: '' },
      ],
    }));
  };

  const removeEditTimeSlot = (index) => {
    setEditForm(prev => ({
      ...prev,
      timeSlots: prev.timeSlots.length === 1
        ? prev.timeSlots
        : prev.timeSlots.filter((_, slotIndex) => slotIndex !== index),
    }));
  };

  const mapLinks = getGoogleMapsLinks(session?.location, session?.googleMapsUrl);

  if (loading) {
    return <div className="loading-screen"><div className="spinner"></div><p>Đang tải...</p></div>;
  }

  if (!session) {
    return <div className="empty-state"><p>Session không tồn tại</p></div>;
  }

  const config = STATUS_CONFIG[session.status] || STATUS_CONFIG.VOTING;
  const joinedVotes = session.votes?.filter(v => v.status === 'JOIN') || [];
  const declinedVotes = session.votes?.filter(v => v.status === 'DECLINE') || [];
  const userVote = isClubMember ? session.votes?.find(v => v.user?.id === user?.id) : null;
  const isPayer = isClubMember && session.payer?.id === user?.id;
  const timeSlots = session.timeSlots || [];
  const maxTimeSlotVotes = Math.max(0, ...timeSlots.map(slot => slot.votes?.length || slot._count?.votes || 0));
  const topTimeSlotIds = new Set(timeSlots
    .filter(slot => (slot.votes?.length || slot._count?.votes || 0) === maxTimeSlotVotes)
    .map(slot => slot.id));
  const rankedRegistrationSlots = rankTimeSlots(timeSlots);
  const activeRegistrationSlot = timeSlots.find(slot => slot.id === registrationSlotId)
    || rankedRegistrationSlots[0];
  const unassignedVotes = getSlotRegistrations(joinedVotes, 'unassigned');
  const visibleJoinedVotes = registrationSlotId === 'unassigned'
    ? unassignedVotes
    : activeRegistrationSlot
      ? getSlotRegistrations(joinedVotes, activeRegistrationSlot.id)
      : joinedVotes;
  const canAddTimeSlot = isClubMember && ['VOTING', 'CONFIRMED'].includes(session.status)
    && !session.isVoteLocked && (!session.voteDeadline || new Date() <= new Date(session.voteDeadline));

  const formatDate = (dateStr) => {
    const d = new Date(dateStr);
    return d.toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  };

  const playDateObj = new Date(session.playDate);
  const heroDateShort = `${String(playDateObj.getDate()).padStart(2, '0')}.${String(playDateObj.getMonth() + 1).padStart(2, '0')}`;
  const heroWeekday = playDateObj.toLocaleDateString('vi-VN', { weekday: 'long' });
  const heroTimeRange = ['BOOKED', 'COMPLETED'].includes(session.status)
    ? `${session.startTime} – ${session.endTime}`
    : timeSlots.length > 1
      ? `${timeSlots.length} khung giờ đang bình chọn`
      : timeSlots[0]
        ? `${timeSlots[0].startTime} – ${timeSlots[0].endTime}`
        : `${session.startTime} – ${session.endTime}`;

  return (
    <div className="session-detail animate-fade-in">
      {/* HitDad Royal Cobalt Hero Header (Figma 02 / 02f / 02g) */}
      <div className="detail-hero-banner">
        <PitchLinesOverlay />
        <div className="detail-hero-inner">
          <div className="detail-hero-top">
            <Button className="detail-hero-back" onClick={() => navigate('/')} id="btn-back">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <line x1="19" y1="12" x2="5" y2="12"></line>
                <polyline points="12 19 5 12 12 5"></polyline>
              </svg>
              <span>Quay lại</span>
            </Button>

            <div className="detail-hero-badges">
              <Badge className={`badge ${config.className}`} style={{ whiteSpace: 'nowrap' }}>
                {config.label}
              </Badge>
              {session.isVoteLocked && (
                <Badge className="badge detail-locked-chip" style={{ whiteSpace: 'nowrap' }}>
                  🔒 Đã chốt danh sách
                </Badge>
              )}
            </div>
          </div>

          <div className="detail-hero-fixture">
            <span className="detail-hero-date-big">{heroDateShort}</span>
            <div className="detail-hero-fixture-meta">
              <span className="detail-hero-weekday">{heroWeekday}</span>
              <span className="detail-hero-time">{heroTimeRange}</span>
            </div>
          </div>

          <h1 className="detail-title">{session.title}</h1>
          <p className="detail-creator">Tạo bởi {session.createdBy?.displayName}</p>
        </div>
      </div>

      {isGuest && <HitDadGuestBanner isPendingApproval={isPendingApproval} />}

      {session.status === 'CANCELLED' && session.cancellationNote && (
        <div className="cancellation-note-banner" role="note">
          <div className="cancellation-note-icon" aria-hidden="true">!</div>
          <div>
            <span className="cancellation-note-title">Lý do hủy trận</span>
            <p>{session.cancellationNote}</p>
          </div>
        </div>
      )}

      {/* Admin Actions */}
      {isAdmin && (
        <div className="detail-header-actions" style={{ marginBottom: 'var(--space-6)' }}>
          <Button
            className="btn btn-primary btn-sm"
            onClick={() => setShowAttendanceModal(true)}
            id="btn-open-attendance-modal"
            style={{ background: 'linear-gradient(135deg, #059669, #10b981)', borderColor: '#059669', color: '#ffffff' }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '5px' }}>
              <path d="M9 11l3 3L22 4"></path>
              <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
            </svg>
            Điểm danh sân
          </Button>
          <Button
            className={`btn btn-outline btn-sm ${session.isVoteLocked ? 'btn-danger' : ''}`}
            onClick={handleToggleLockVote}
            disabled={actionLoading === 'toggleLock'}
            id="btn-header-toggle-lock"
            title={session.isVoteLocked ? 'Mở lại bình chọn cho mọi người' : 'Chốt danh sách, không cho vote thêm'}
          >
            {session.isVoteLocked ? '🔓 Mở lại vote' : '🔒 Chốt danh sách'}
          </Button>
          <Button
            className="btn btn-outline btn-sm"
            onClick={() => {
              setAutoRebalance(Boolean(session.teams));
              setShowTeamGenModal(true);
            }}
            id="btn-open-team-gen-header"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '5px' }}>
              <polyline points="16 3 21 3 21 8"></polyline>
              <line x1="4" y1="20" x2="21" y2="3"></line>
              <polyline points="21 16 21 21 16 21"></polyline>
              <line x1="15" y1="15" x2="21" y2="21"></line>
              <line x1="4" y1="4" x2="9" y2="9"></line>
            </svg>
            {session.teams ? 'Chia lại đội' : 'Chia đội'}
          </Button>
          <Button
            className="btn btn-outline btn-sm"
            onClick={handleOpenEdit}
            id="btn-edit-session"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '5px' }}>
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
            </svg>
            Chỉnh sửa
          </Button>
          {!['COMPLETED', 'CANCELLED'].includes(session.status) && (
            <Button className="btn btn-danger btn-sm" onClick={handleCancel} disabled={actionLoading === 'cancel'} id="btn-cancel-session">
              {actionLoading === 'cancel' ? 'Đang hủy...' : 'Hủy trận đấu'}
            </Button>
          )}
          <Button
            className="btn btn-danger-solid btn-sm"
            onClick={handleForceDelete}
            disabled={actionLoading === 'forceDelete'}
            id="btn-force-delete-session"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '5px' }}>
              <polyline points="3 6 5 6 21 6"></polyline>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
            </svg>
            {actionLoading === 'forceDelete' ? 'Đang xóa...' : 'Xóa trận đấu'}
          </Button>
        </div>
      )}

      <Toast message={error} type="error" onClose={() => setError('')} duration={6000} />
      {!error && <Toast message={success} type="success" onClose={() => setSuccess('')} />}

      {/* Info Grid */}
      <div className="detail-info-grid">
        <div className="info-block">
          <span className="info-block-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
              <line x1="16" y1="2" x2="16" y2="6"></line>
              <line x1="8" y1="2" x2="8" y2="6"></line>
              <line x1="3" y1="10" x2="21" y2="10"></line>
            </svg>
          </span>
          <div>
            <span className="info-block-label">Ngày thi đấu</span>
            <span className="info-block-value">{formatDate(session.playDate)}</span>
          </div>
        </div>
        <div className="info-block">
          <span className="info-block-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <polyline points="12 6 12 12 16 14"></polyline>
            </svg>
          </span>
          <div>
            <span className="info-block-label">Khung giờ</span>
            <span className="info-block-value">
              {['BOOKED', 'COMPLETED'].includes(session.status)
                ? `${session.startTime} - ${session.endTime}`
                : `${timeSlots.length || 1} khung giờ đang bình chọn`}
            </span>
          </div>
        </div>
        <div className="info-block">
          <span className="info-block-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
              <circle cx="12" cy="10" r="3"></circle>
            </svg>
          </span>
          <div>
            <span className="info-block-label">Địa điểm sân</span>
            <span className="info-block-value">{session.location}</span>
          </div>
        </div>
        <div className="info-block">
          <span className="info-block-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
              <circle cx="9" cy="7" r="4"></circle>
              <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
              <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
            </svg>
          </span>
          <div>
            <span className="info-block-label">Số người tham gia</span>
            <span className="info-block-value">{joinedVotes.length} / {session.minPlayers} (tối đa {session.maxPlayers})</span>
          </div>
        </div>
      </div>

      {mapLinks.embedUrl && (
        <section className="venue-map" aria-labelledby="venue-map-title">
          <div className="venue-map-header">
            <div>
              <span className="venue-map-eyebrow">Địa điểm thi đấu</span>
              <h2 id="venue-map-title" className="venue-map-title">{session.location}</h2>
            </div>
            <a
              className="btn btn-outline btn-sm venue-map-link"
              href={mapLinks.directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Mở trên Google Maps
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M14 3h7v7"></path>
                <path d="M10 14 21 3"></path>
                <path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"></path>
              </svg>
            </a>
          </div>
          <div className="venue-map-frame">
            <iframe
              title={`Bản đồ ${session.location}`}
              src={mapLinks.embedUrl}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
            ></iframe>
          </div>
        </section>
      )}

      {/* Vote Section */}
      {['VOTING', 'CONFIRMED'].includes(session.status) && (
        <div className="detail-section">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <h2 className="section-title" style={{ margin: 0 }}>Bình chọn tham gia</h2>
            {isAdmin && (
              <Button
                className="btn btn-ghost btn-sm"
                onClick={() => setShowAttendanceModal(true)}
                style={{ color: '#059669', fontWeight: 600 }}
              >
                📋 Mở điểm danh trên sân
              </Button>
            )}
          </div>

          {session.unpaidPreviousPayment && (
            <Alert
              className="alert alert-danger"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '12px',
                marginBottom: '16px',
                borderLeft: '4px solid #ef4444',
              }}
            >
              <div>
                <strong>⚠️ Bạn chưa thanh toán tiền sân ở trận đấu trước!</strong>
                <p style={{ margin: '4px 0 0', fontSize: '0.85rem' }}>
                  {session.unpaidPreviousPayment.errorMessage || 'Vui lòng hoàn tất thanh toán trước khi bình chọn tham gia.'}
                </p>
              </div>
              {session.unpaidPreviousPayment.sessionId && (
                <Link
                  to={`/sessions/${session.unpaidPreviousPayment.sessionId}`}
                  className="btn btn-warning btn-sm"
                  style={{ textDecoration: 'none', fontWeight: 600 }}
                >
                  💳 Xem & Thanh toán ngay ↗
                </Link>
              )}
            </Alert>
          )}

          {timeSlots.length > 0 && (
            <div className="time-slot-voting">
              <div className="time-slot-voting-header">
                <div>
                  <h3>{isGuest ? 'Các khung giờ đang bình chọn' : 'Chọn khung giờ bạn có thể tham gia'}</h3>
                  <p>
                    {isGuest
                      ? 'Số lượt chọn của các thành viên theo từng khung giờ.'
                      : 'Có thể chọn nhiều khung giờ. Số vote được cập nhật sau khi bấm “Tham gia”.'}
                  </p>
                </div>
                {isClubMember && !session.isVoteLocked && (
                  <Button type="button" className="btn btn-outline btn-sm" onClick={toggleAllTimeSlots}>
                    {selectedTimeSlotIds.length === timeSlots.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả khung giờ'}
                  </Button>
                )}
              </div>
              <div className="time-slot-options">
                {timeSlots.map(slot => {
                  const voteCount = slot.votes?.length || slot._count?.votes || 0;
                  const isTop = maxTimeSlotVotes > 0 && topTimeSlotIds.has(slot.id);
                  return (
                    <label
                      key={slot.id}
                      className={`time-slot-option ${isClubMember && selectedTimeSlotIds.includes(slot.id) ? 'is-selected' : ''} ${isTop ? 'is-top' : ''}`}
                    >
                      <Input
                        type="checkbox"
                        checked={isClubMember && selectedTimeSlotIds.includes(slot.id)}
                        onChange={() => isClubMember && toggleTimeSlot(slot.id)}
                        disabled={isGuest || session.isVoteLocked}
                      />
                      <span className="time-slot-option-time">{slot.startTime} - {slot.endTime}</span>
                      <span className="time-slot-option-count">{voteCount} vote</span>
                      {isTop && <span className="time-slot-top-badge">Nhiều nhất</span>}
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {canAddTimeSlot && (
            <div className="add-time-slot">
              {!showAddTimeSlot ? (
                <Button type="button" className="btn btn-outline btn-sm" disabled={timeSlots.length >= 20 || Boolean(actionLoading)} onClick={() => { setTimeSlotError(''); setShowAddTimeSlot(true); }}>
                  + Thêm khung giờ
                </Button>
              ) : (
                <form className="add-time-slot-form" onSubmit={handleAddTimeSlot}>
                  <label>Giờ bắt đầu<Input type="time" required value={newTimeSlot.startTime} onChange={e => setNewTimeSlot(prev => ({ ...prev, startTime: e.target.value }))} disabled={Boolean(actionLoading)} /></label>
                  <label>Giờ kết thúc<Input type="time" required value={newTimeSlot.endTime} onChange={e => setNewTimeSlot(prev => ({ ...prev, endTime: e.target.value }))} disabled={Boolean(actionLoading)} /></label>
                  <Button type="submit" className="btn btn-primary btn-sm" disabled={Boolean(actionLoading)}>{actionLoading === 'addTimeSlot' ? 'Đang thêm...' : 'Thêm khung giờ'}</Button>
                  <Button type="button" className="btn btn-ghost btn-sm" disabled={Boolean(actionLoading)} onClick={() => setShowAddTimeSlot(false)}>Hủy</Button>
                  {timeSlotError && <p className="alert alert-error" role="alert">{timeSlotError}</p>}
                  <p className="text-muted">Khung giờ mới sẽ xuất hiện cho mọi người. Bấm “Tham gia” để lưu các giờ bạn đã chọn.</p>
                </form>
              )}
            </div>
          )}

          {isGuest ? (
            <div className="hd-readonly-notice">
              <span>
                Bạn đang xem ở chế độ Khách · {isPendingApproval ? 'Chờ Admin duyệt để tham gia bình chọn, đề xuất khung giờ và điểm danh.' : 'Đăng nhập bằng tài khoản thành viên CLB để tham gia bình chọn.'}
              </span>
              <Link to={isPendingApproval ? '/profile' : '/login'} className="hd-guest-banner-btn">
                {isPendingApproval ? 'Xem trạng thái duyệt' : 'Đăng nhập ngay'}
              </Link>
            </div>
          ) : session.isVoteLocked ? (
            <Alert className="alert alert-warning" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <strong>🔒 Danh sách bình chọn đã được Admin chốt.</strong>
                <p style={{ margin: '2px 0 0', fontSize: '0.82rem' }}>
                  Không nhận thêm lượt tham gia mới. Nếu có việc bận đột xuất, bạn có thể gửi Báo vắng kèm lý do.
                </p>
              </div>
              <Button
                className="btn btn-danger btn-sm"
                onClick={() => handleVote('DECLINE')}
                disabled={actionLoading === 'vote'}
              >
                Báo vắng
              </Button>
            </Alert>
          ) : (
            <div className="vote-actions">
              {[
                { id: 'JOIN', label: 'Tham gia', btnClass: 'btn-success' },
                { id: 'DECLINE', label: 'Báo vắng', btnClass: 'btn-danger' },
              ].map(item => {
                const isJoinBlockedByUnpaid = item.id === 'JOIN' && Boolean(session.unpaidPreviousPayment);
                return (
                  <Button
                    key={item.id}
                    className={`btn ${item.btnClass} ${userVote?.status === item.id ? '' : 'btn-outline'}`}
                    onClick={() => handleVote(item.id)}
                    disabled={actionLoading === 'vote'}
                    title={isJoinBlockedByUnpaid ? session.unpaidPreviousPayment.errorMessage : ''}
                    style={isJoinBlockedByUnpaid ? { opacity: 0.65 } : {}}
                  >
                    {item.id === 'JOIN' && (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '6px' }}>
                        <polyline points="20 6 9 17 4 12"></polyline>
                      </svg>
                    )}
                    {item.id === 'DECLINE' && (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '6px' }}>
                        <line x1="18" y1="6" x2="6" y2="18"></line>
                        <line x1="6" y1="6" x2="18" y2="18"></line>
                      </svg>
                    )}
                    {item.label}
                    {isJoinBlockedByUnpaid && ' (Chưa nộp tiền)'}
                    {userVote?.status === item.id && !isJoinBlockedByUnpaid && ' (Đã chọn)'}
                  </Button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Match Teams Section */}
      {session.teams && session.teams.teams && (
        <div className="detail-section match-teams-section">
          <div className="match-teams-header">
            <div>
              <h2 className="section-title" style={{ marginBottom: 4 }}>
                Đội hình thi đấu ({session.teams.teamCount} đội)
              </h2>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: 0 }}>
                Đã cân bằng theo Tier · 5 người/đội · Cập nhật lúc {new Date(session.teams.generatedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>
            {isAdmin && (
              <div style={{ display: 'flex', gap: 8 }}>
                <Button
                  className="btn btn-outline btn-sm"
                  onClick={() => {
                    setAutoRebalance(true);
                    setShowTeamGenModal(true);
                  }}
                  id="btn-rebalance-teams"
                >
                  Chia lại
                </Button>
                <Button
                  className="btn btn-ghost btn-sm"
                  style={{ color: '#ef4444' }}
                  onClick={handleDeleteTeams}
                  disabled={actionLoading === 'deleteTeams'}
                  id="btn-delete-teams"
                >
                  Hủy chia đội
                </Button>
              </div>
            )}
          </div>

          <div className="match-teams-grid">
            {session.teams.teams.map((t) => {
              const isMyTeam = Boolean(user?.id) && (
                t.goalkeeper?.userId === user.id ||
                t.players?.some(p => p.userId === user.id)
              );
              const playerTotal = (t.goalkeeper ? 1 : 0) + (t.players?.length || 0);
              return (
                <Card key={t.id} className={`match-team-card ${isMyTeam ? 'is-mine' : ''}`}>
                  <div className="match-team-header">
                    <span className="match-team-name">
                      <span className="match-team-dot" style={{ background: t.color || 'var(--hd-blue)' }}></span>
                      <span>{t.name}</span>
                      {isMyTeam && <span className="match-team-mine-pill">Đội của bạn</span>}
                    </span>
                    <span className="match-team-badge">
                      {playerTotal} người · {t.totalTierScore} điểm (TB {t.averageTierScore})
                    </span>
                  </div>

                  <div className="match-team-roster">
                    {/* Goalkeeper */}
                    {t.goalkeeper && (
                      <div className={`match-player-row is-gk ${user?.id && t.goalkeeper.userId === user.id ? 'is-me' : ''}`}>
                        <div className="match-player-info">
                          <span className="match-player-avatar">
                            {t.goalkeeper.avatar ? <img src={t.goalkeeper.avatar} alt="" /> : t.goalkeeper.displayName?.[0]}
                          </span>
                          <span className="match-player-name">
                            {t.goalkeeper.displayName}
                            {user?.id && t.goalkeeper.userId === user.id && <span className="match-player-me-label">Bạn</span>}
                          </span>
                        </div>
                        <div className="match-player-tags">
                          {t.goalkeeper.isShared ? (
                            <span className="badge-shared-gk" title={`Luân phiên từ ${t.goalkeeper.sharedFrom || ''}`}>
                              GK Luân phiên
                            </span>
                          ) : (
                            <span className="badge-gk">Thủ môn</span>
                          )}
                          <HitDadTierBadge tier={t.goalkeeper.tier} />
                        </div>
                      </div>
                    )}

                    {/* Outfield Players */}
                    {t.players?.map((p) => {
                      const isMe = Boolean(user?.id) && p.userId === user.id;
                      return (
                        <div key={p.userId} className={`match-player-row ${isMe ? 'is-me' : ''}`}>
                          <div className="match-player-info">
                            <span className="match-player-avatar">
                              {p.avatar ? <img src={p.avatar} alt="" /> : p.displayName?.[0]}
                            </span>
                            <span className="match-player-name">
                              {p.displayName}
                              {isMe && <span className="match-player-me-label">Bạn</span>}
                            </span>
                          </div>
                          <div className="match-player-tags">
                            <HitDadTierBadge tier={p.tier} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Reserves if any */}
          {session.teams.reserves?.length > 0 && (
            <div className="match-reserves-container">
              <span className="match-reserves-label">
                Dự bị ({session.teams.reserves.length} người):
              </span>
              <div className="match-reserves-chips">
                {session.teams.reserves.map(r => (
                  <span key={r.userId} className="match-reserve-chip">
                    #{r.reserveOrder} {r.displayName} {r.tier ? `(${r.tier})` : ''}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Invite box when no teams yet */}
      {!session.teams && isAdmin && (
        <Card className="detail-section team-gen-invite card">
          <div>
            <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>
              Chia đội hình thi đấu (5 người/đội)
            </h3>
            <p style={{ fontSize: '0.85rem', color: '#64748b', margin: '4px 0 0' }}>
              {joinedVotes.length >= 4
                ? `Đã có ${joinedVotes.length} thành viên tham gia. Bạn có thể tự động cân bằng đội hình theo Tier và vị trí Thủ môn ngay bây giờ.`
                : `Hiện có ${joinedVotes.length} người tham gia. Bạn có thể mở công cụ để xem danh sách hoặc chia đội.`}
            </p>
          </div>
          <Button
            className="btn btn-primary btn-sm"
            onClick={() => {
              setAutoRebalance(false);
              setShowTeamGenModal(true);
            }}
            id="btn-open-team-gen-banner"
          >
            Chia đội hình
          </Button>
        </Card>
      )}

      {/* Votes List */}
      <div className="detail-section">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
          <h2 className="section-title" style={{ margin: 0 }}>
            Danh sách đăng ký theo khung giờ
          </h2>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {isAdmin && (
              <Button
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setAdminVoteTargetUserId('');
                  setShowAdminVoteModal(true);
                }}
                id="btn-admin-adjust-vote-header"
                title="Admin điều chỉnh hoặc đăng ký vote cho bất kỳ thành viên nào"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '5px' }}>
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                </svg>
                Điều chỉnh vote
              </Button>
            )}
            {isAdmin && (
              <Button
                className="btn btn-outline btn-sm"
                onClick={() => setShowAttendanceModal(true)}
              >
                📋 Quản lý điểm danh
              </Button>
            )}
          </div>
        </div>
        {timeSlots.length > 0 && (
          <div className="registration-dashboard">
            <p className="text-muted">{joinedVotes.length} thành viên đăng ký · Mỗi người có thể chọn nhiều giờ. Mặc định hiển thị giờ có nhiều người đăng ký nhất.</p>
            <div className="registration-slot-grid" aria-label="Danh sách khung giờ">
              {rankedRegistrationSlots.map(slot => {
                const count = slot.votes?.length ?? slot._count?.votes ?? 0;
                const active = registrationSlotId !== 'unassigned' && activeRegistrationSlot?.id === slot.id;
                return (
                  <Button key={slot.id} type="button" className={`registration-slot ${active ? 'is-active' : ''}`} aria-pressed={active} onClick={() => setRegistrationSlotId(slot.id)}>
                    <strong>{slot.startTime} – {slot.endTime}</strong>
                    <span>{count} người đăng ký</span>
                    <span className="registration-slot-bar"><span style={{ width: `${maxTimeSlotVotes ? count / maxTimeSlotVotes * 100 : 0}%` }} /></span>
                    {maxTimeSlotVotes > 0 && topTimeSlotIds.has(slot.id) && <small>Nhiều đăng ký nhất</small>}
                  </Button>
                );
              })}
              {unassignedVotes.length > 0 && (
                <Button type="button" className={`registration-slot ${registrationSlotId === 'unassigned' ? 'is-active' : ''}`} aria-pressed={registrationSlotId === 'unassigned'} onClick={() => setRegistrationSlotId('unassigned')}>
                  <strong>Chưa chọn khung giờ</strong><span>{unassignedVotes.length} người</span>
                </Button>
              )}
            </div>
          </div>
        )}
        <div className="votes-table">
          {visibleJoinedVotes.length === 0 && <p className="text-muted">{timeSlots.length ? 'Chưa có ai đăng ký khung giờ này.' : 'Chưa có ai đăng ký.'}</p>}
          {visibleJoinedVotes.length > 0 && (
            <div className="vote-group">
              <h3 className="vote-group-title">
                {registrationSlotId === 'unassigned' ? 'Chưa chọn khung giờ' : activeRegistrationSlot ? `${activeRegistrationSlot.startTime} – ${activeRegistrationSlot.endTime}` : 'Tham gia'} ({visibleJoinedVotes.length})
                {visibleJoinedVotes.filter(v => v.isCheckedIn).length > 0 && (
                  <span style={{ fontSize: '0.78rem', color: '#16a34a', fontWeight: 600, marginLeft: '6px' }}>
                    · {visibleJoinedVotes.filter(v => v.isCheckedIn).length} đã đến sân
                  </span>
                )}
              </h3>
              <div className="vote-list">
                {visibleJoinedVotes.map(v => (
                  <span
                    key={v.id}
                    className={`vote-chip vote-chip-join ${isAdmin ? 'vote-chip-admin-editable' : ''}`}
                    style={v.isCheckedIn ? { borderLeft: '3px solid #16a34a', background: '#f0fdf4' } : {}}
                    title={isAdmin ? `Admin: Bấm để điều chỉnh vote của ${v.user?.displayName}` : (v.isCheckedIn ? 'Đã điểm danh có mặt tại sân' : 'Chưa điểm danh')}
                    onClick={isAdmin ? () => {
                      setAdminVoteTargetUserId(v.user?.id || v.userId);
                      setShowAdminVoteModal(true);
                    } : undefined}
                  >
                    {v.user?.displayName}
                    {v.isCheckedIn && <span style={{ color: '#16a34a', marginLeft: '4px', fontWeight: 700 }}>✓</span>}
                    {isAdmin && <span className="chip-admin-edit-icon" title="Điều chỉnh vote">✎</span>}
                  </span>
                ))}
              </div>
            </div>
          )}
          {session.guests?.length > 0 && (
            <div className="vote-group">
              <h3 className="vote-group-title" style={{ color: '#ea580c' }}>
                Khách mời của trận đấu ({session.guests.length})
              </h3>
              <div className="vote-list">
                {session.guests.map(g => (
                  <span
                    key={g.id}
                    className="vote-chip"
                    style={{
                      background: g.isCheckedIn ? '#f0fdf4' : '#fff7ed',
                      borderColor: g.isCheckedIn ? '#bbf7d0' : '#fdba74',
                      color: g.isCheckedIn ? '#166534' : '#9a3412',
                      borderLeft: g.status === 'PLAYING' ? '3px solid #2563eb' : '3px solid #ea580c',
                    }}
                  >
                    {g.name} {g.tier ? `(${g.tier})` : ''} · {g.status === 'PLAYING' ? 'Đá chính' : 'Dự bị'}
                    {g.isCheckedIn && <span style={{ color: '#16a34a', marginLeft: '4px', fontWeight: 700 }}>✓</span>}
                  </span>
                ))}
              </div>
            </div>
          )}
          {declinedVotes.length > 0 && (
            <div className="vote-group">
              <h3 className="vote-group-title">Báo vắng ({declinedVotes.length})</h3>
              <div className="vote-list">
                {declinedVotes.map(v => (
                  <span
                    key={v.id}
                    className={`vote-chip vote-chip-decline ${isAdmin ? 'vote-chip-admin-editable' : ''}`}
                    title={isAdmin ? `Admin: Bấm để điều chỉnh vote của ${v.user?.displayName}` : ''}
                    onClick={isAdmin ? () => {
                      setAdminVoteTargetUserId(v.user?.id || v.userId);
                      setShowAdminVoteModal(true);
                    } : undefined}
                  >
                    {v.user?.displayName}
                    {isAdmin && <span className="chip-admin-edit-icon" title="Điều chỉnh vote">✎</span>}
                  </span>
                ))}
              </div>
            </div>
          )}
          {!session.votes?.length && (!session.guests || session.guests.length === 0) && (
            <p className="text-muted">Chưa có ai đăng ký</p>
          )}
        </div>
      </div>

      {/* Admin: Book Session */}
      {isAdmin && session.status === 'CONFIRMED' && (
        <div className="detail-section">
          <h2 className="section-title">Xác nhận đặt sân (Admin)</h2>
          <form className="book-form" onSubmit={handleBook}>
            {timeSlots.length > 0 && (
              <div className="form-group">
                <label className="form-label" htmlFor="book-time-slot">Khung giờ chốt sân</label>
                <Select
                  id="book-time-slot"
                  className="form-input"
                  value={bookForm.selectedTimeSlotId}
                  onChange={(e) => setBookForm(prev => ({ ...prev, selectedTimeSlotId: e.target.value }))}
                  required
                >
                  {timeSlots.map(slot => {
                    const voteCount = slot.votes?.length || slot._count?.votes || 0;
                    return (
                      <option key={slot.id} value={slot.id}>
                        {slot.startTime} - {slot.endTime} · {voteCount} vote{topTimeSlotIds.has(slot.id) && maxTimeSlotVotes > 0 ? ' · Cao nhất' : ''}
                      </option>
                    );
                  })}
                </Select>
                <span className="form-hint">Hệ thống đã đề xuất khung giờ có nhiều lượt chọn nhất. Admin vẫn có thể đổi trước khi xác nhận.</span>
              </div>
            )}
            <div className="form-group">
              <label className="form-label" htmlFor="total-cost">Tổng tiền sân (VNĐ)</label>
              <Input
                id="total-cost"
                type="number"
                className="form-input"
                placeholder="VD: 500000"
                value={bookForm.totalCost}
                onChange={(e) => setBookForm(prev => ({ ...prev, totalCost: e.target.value }))}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="split-count">Số người chia tiền (bao gồm khách mời)</label>
              <Input
                id="split-count"
                type="number"
                className="form-input"
                min="1"
                placeholder={`Mặc định: ${joinedVotes.length + (session.guests?.filter(g => g.status === 'PLAYING').length || 0)} người`}
                value={bookForm.splitCount}
                onChange={(e) => setBookForm(prev => ({ ...prev, splitCount: e.target.value }))}
              />
              <span className="form-hint">
                Thành viên: {joinedVotes.length} · Khách mời (đá chính): {session.guests?.filter(g => g.status === 'PLAYING').length || 0}
                {bookForm.totalCost && (
                  <strong style={{ display: 'block', marginTop: '4px', color: '#059669' }}>
                    ≈ {Math.round(parseFloat(bookForm.totalCost) / (parseInt(bookForm.splitCount) || joinedVotes.length + (session.guests?.filter(g => g.status === 'PLAYING').length || 0))).toLocaleString('vi-VN')}đ / người
                  </strong>
                )}
              </span>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="payer-select">Người thanh toán trước</label>
              <Select
                id="payer-select"
                className="form-input"
                value={bookForm.payerId}
                onChange={(e) => setBookForm(prev => ({ ...prev, payerId: e.target.value }))}
                required
              >
                <option value="">-- Chọn thành viên thanh toán --</option>
                {joinedVotes.map(v => (
                  <option key={v.user?.id} value={v.user?.id}>{v.user?.displayName}</option>
                ))}
                <option value={user?.id}>{user?.displayName} (Admin)</option>
              </Select>
            </div>
            <Button type="submit" className="btn btn-primary btn-lg" disabled={actionLoading === 'book'}>
              {actionLoading === 'book' ? 'Đang xử lý...' : 'Xác nhận thông tin đặt sân'}
            </Button>
          </form>
        </div>
      )}

      {/* Payment Section */}
      {['BOOKED', 'COMPLETED'].includes(session.status) && (
        <div className="detail-section" id="payment">
          <h2 className="section-title">Chi phí & Thanh toán</h2>

          {isGuest ? (
            <div className="hd-readonly-notice">
              <span>Thông tin quyết toán tiền sân và mã VietQR chỉ hiển thị với thành viên chính thức của CLB.</span>
              <Link to={isPendingApproval ? '/profile' : '/login'} className="hd-guest-banner-btn">
                {isPendingApproval ? 'Kiểm tra trạng thái duyệt' : 'Đăng nhập'}
              </Link>
            </div>
          ) : (
            <>

          {session.payer && (
            <div className="payer-info">
              <div className="payer-header">
                <span className="payer-avatar">
                  {session.payer.avatar ? (
                    <img src={session.payer.avatar} alt={session.payer.displayName} className="payer-avatar-img" />
                  ) : (
                    session.payer.displayName?.[0]?.toUpperCase()
                  )}
                </span>
                <div>
                  <span className="payer-name">Người nhận tiền: <strong>{session.payer.displayName}</strong></span>
                  {session.payer.bankInfo && (
                    <span className="payer-bank">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '4px', verticalAlign: '-1px' }}>
                        <line x1="3" y1="21" x2="21" y2="21"></line>
                        <line x1="3" y1="10" x2="21" y2="10"></line>
                        <polyline points="5 6 12 3 19 6"></polyline>
                        <line x1="4" y1="10" x2="4" y2="21"></line>
                        <line x1="20" y1="10" x2="20" y2="21"></line>
                      </svg>
                      {session.payer.bankInfo}
                    </span>
                  )}
                  {session.payer.phone && (
                    <span className="payer-phone">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '4px', verticalAlign: '-1px' }}>
                        <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                      </svg>
                      {session.payer.phone}
                    </span>
                  )}
                </div>
              </div>
              <div className="payer-total">
                Tổng cộng: <strong>{Number(session.totalCost).toLocaleString('vi-VN')}đ</strong>
                <span className="cost-per-person">
                  ({Math.round(Number(session.totalCost) / (session.splitCount || joinedVotes.length || 1)).toLocaleString('vi-VN')}đ/người · {session.splitCount || joinedVotes.length} người)
                </span>
              </div>

              {myPayment && (
                <div className="payer-your-share">
                  <div className="payer-your-share-info">
                    <strong>Phần của bạn: {Math.round(Number(myPayment.amount)).toLocaleString('vi-VN')}đ</strong>
                    <span>
                      {myPayment.status === 'PENDING'
                        ? 'Vui lòng chuyển khoản để giữ lịch đội'
                        : myPayment.status === 'PAID'
                          ? 'Đã báo chuyển khoản · đang chờ xác nhận'
                          : 'Đã xác nhận hoàn tất'}
                    </span>
                  </div>
                  <div className="payer-your-share-actions">
                    <Badge className={`badge badge-${myPayment.status.toLowerCase()}`}>
                      {myPayment.status === 'PENDING' ? 'Chưa trả' : myPayment.status === 'PAID' ? 'Đã chuyển' : 'Đã xác nhận'}
                    </Badge>
                    {myPayment.status === 'PENDING' && (
                      <>
                        <Button
                          className="btn btn-primary btn-sm"
                          onClick={() => setPayOSPayment(myPayment)}
                        >
                          ⚡ Thanh toán VietQR
                        </Button>
                        <Button
                          className="btn btn-outline btn-sm"
                          onClick={() => handleMarkPaid(myPayment.id)}
                          disabled={actionLoading === myPayment.id}
                        >
                          {actionLoading === myPayment.id ? '...' : 'Báo đã chuyển'}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* QR Code thanh toán */}
              {payerQR ? (
                <div className="payer-qr-section">
                  <div className="payer-qr-divider"></div>
                  <Button
                    className="payer-qr-toggle"
                    onClick={() => setQrExpanded(prev => !prev)}
                    id="btn-toggle-payer-qr"
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="3" width="7" height="7"></rect>
                        <rect x="14" y="3" width="7" height="7"></rect>
                        <rect x="14" y="14" width="7" height="7"></rect>
                        <rect x="3" y="14" width="7" height="7"></rect>
                      </svg>
                      Mã QR thanh toán nhanh
                    </span>
                    <span className={`payer-qr-arrow ${qrExpanded ? 'expanded' : ''}`}>▾</span>
                  </Button>
                  {qrExpanded && (
                    <div className="payer-qr-container animate-fade-in">
                      <img
                        src={payerQR}
                        alt={`QR Code - ${session.payer.displayName}`}
                        className="payer-qr-image"
                      />
                      <p className="payer-qr-hint">
                        Quét mã QR để chuyển tiền cho <strong>{session.payer.displayName}</strong>
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="payer-qr-section">
                  <div className="payer-qr-divider"></div>
                  <p className="payer-qr-empty">Người nhận tiền chưa cập nhật mã QR chuyển khoản</p>
                </div>
              )}
            </div>
          )}

          {paymentSummary && (
            <div className="payment-summary">
              <Badge className="badge badge-confirmed">
                <span className="badge-dot"></span>
                {paymentSummary.confirmed} Đã xác nhận
              </Badge>
              <Badge className="badge badge-paid">
                <span className="badge-dot"></span>
                {paymentSummary.paid} Đã chuyển
              </Badge>
              <Badge className="badge badge-pending">
                <span className="badge-dot"></span>
                {paymentSummary.pending} Chờ chuyển
              </Badge>
            </div>
          )}

          <div className="payment-list">
            {payments.map(p => (
              <div key={p.id} className={`payment-item payment-${p.status.toLowerCase()}`}>
                <div className="payment-user">
                  <HitDadAvatar
                    src={p.user?.avatar}
                    name={p.user?.displayName}
                    className="payment-avatar"
                    imgClassName="payment-avatar-img"
                  />
                  <div>
                    <span className="payment-name">{p.user?.displayName}</span>
                    <span className="payment-amount">{Math.round(Number(p.amount)).toLocaleString('vi-VN')}đ</span>
                  </div>
                </div>
                <div className="payment-actions">
                  <Badge className={`badge badge-${p.status.toLowerCase()}`}>
                    <span className="badge-dot"></span>
                    {p.status === 'PENDING' ? 'Chưa thanh toán' :
                     p.status === 'PAID' ? 'Đã chuyển tiền' : 'Đã xác nhận'}
                  </Badge>

                  {/* Nút thanh toán VietQR PayOS tự động */}
                  {p.status === 'PENDING' && (p.user?.id === user?.id || isAdmin) && (
                    <Button
                      className="btn btn-primary btn-sm btn-payos-qr"
                      style={{ background: 'linear-gradient(135deg, #10b981, #059669)', borderColor: '#059669', color: '#ffffff', gap: '4px' }}
                      onClick={() => setPayOSPayment(p)}
                      id={`btn-payos-${p.id}`}
                      title="Quét mã VietQR chuyển khoản tự động gạch nợ ngay"
                    >
                      ⚡ Thanh toán VietQR
                    </Button>
                  )}

                  {/* Payer or admin can confirm */}
                  {p.status !== 'CONFIRMED' && (isPayer || isAdmin) && (
                    <Button
                      className="btn btn-outline btn-sm"
                      onClick={() => handleConfirmPayment(p.id)}
                      disabled={actionLoading === p.id}
                      title="Xác nhận thành viên đã thanh toán"
                    >
                      {actionLoading === p.id ? '...' : 'Xác nhận đã nhận'}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Guest Payment Section */}
          {session.guests?.length > 0 && (
            <div className="guest-payment-section">
              <h3 className="guest-payment-title">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ea580c" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '6px', verticalAlign: '-2px' }}>
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                  <circle cx="9" cy="7" r="4"></circle>
                  <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                  <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                </svg>
                Thanh toán khách mời ({session.guests.length})
              </h3>
              <p className="guest-payment-note">Admin tự liên hệ khách mời để thu tiền và đánh dấu bên dưới</p>
              <div className="payment-list">
                {session.guests.map(g => {
                  const guestAmount = session.totalCost
                    ? Math.round(Number(session.totalCost) / (session.splitCount || joinedVotes.length || 1))
                    : 0;
                  return (
                    <div key={g.id} className={`payment-item payment-guest ${g.isPaid ? 'guest-paid' : 'guest-pending'}`}>
                      <div className="payment-user">
                        <HitDadAvatar
                          name={g.name}
                          className="payment-avatar guest-avatar"
                        />
                        <div>
                          <span className="payment-name">{g.name} <span className="guest-tag">Khách mời</span></span>
                          <span className="payment-amount">{guestAmount.toLocaleString('vi-VN')}đ</span>
                        </div>
                      </div>
                      <div className="payment-actions">
                        <Badge className={`badge ${g.isPaid ? 'badge-confirmed' : 'badge-pending'}`}>
                          <span className="badge-dot"></span>
                          {g.isPaid ? 'Đã thanh toán' : 'Chưa thanh toán'}
                        </Badge>
                        {isAdmin && (
                          <label className="guest-payment-checkbox" title={g.isPaid ? 'Bỏ đánh dấu đã thanh toán' : 'Đánh dấu đã thanh toán'}>
                            <Input
                              type="checkbox"
                              checked={g.isPaid}
                              disabled={actionLoading === `guest-${g.id}`}
                              onChange={(e) => handleGuestPaymentToggle(g.id, e.target.checked)}
                              id={`guest-paid-${g.id}`}
                            />
                            <span className="guest-checkbox-label">
                              {actionLoading === `guest-${g.id}` ? '...' : (g.isPaid ? 'Đã thu' : 'Đánh dấu đã thu')}
                            </span>
                          </label>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
            </>
          )}
        </div>
      )}

      {/* ====== Admin Edit Session Modal ====== */}
      <Modal
        isOpen={showCancelModal}
        onClose={() => actionLoading !== 'cancel' && setShowCancelModal(false)}
      >
        <Card className="modal-card card animate-scale-up" onClick={(e) => e.stopPropagation()}>
          <HitDadModalHeader
            className="modal-header"
            badge="Hủy trận đấu"
            badgeClassName="modal-badge modal-badge-danger"
            title="Xác nhận hủy trận"
            titleClassName="modal-title"
            subtitle="Ghi chú này sẽ được hiển thị cho tất cả thành viên."
            subtitleClassName="modal-subtitle"
            onClose={() => setShowCancelModal(false)}
            closeDisabled={actionLoading === 'cancel'}
          />

          <form onSubmit={handleConfirmCancel} className="modal-form">
            <div className="form-group">
              <label className="form-label" htmlFor="cancellation-note">
                Lý do hủy trận <span className="text-danger">*</span>
              </label>
              <Textarea
                id="cancellation-note"
                className="form-input form-textarea"
                rows="4"
                maxLength="500"
                placeholder="VD: Sân đóng cửa do thời tiết xấu..."
                value={cancellationNote}
                onChange={(e) => setCancellationNote(e.target.value)}
                autoFocus
                required
              />
              <span className="form-character-count">{cancellationNote.length}/500</span>
            </div>

            <div className="modal-actions">
              <Button
                type="button"
                className="btn-modal-cancel"
                onClick={() => setShowCancelModal(false)}
                disabled={actionLoading === 'cancel'}
              >
                Giữ trận đấu
              </Button>
              <Button
                type="submit"
                className="btn btn-danger"
                disabled={actionLoading === 'cancel' || !cancellationNote.trim()}
                id="btn-confirm-cancel-session"
              >
                {actionLoading === 'cancel' ? 'Đang hủy...' : 'Xác nhận hủy trận'}
              </Button>
            </div>
          </form>
        </Card>
      </Modal>

      <Modal isOpen={showEditModal} onClose={() => !editLoading && setShowEditModal(false)}>
        <Card className="modal-card card animate-scale-up" onClick={(e) => e.stopPropagation()}>
            <HitDadModalHeader
              className="modal-header"
              badge="Quản trị viên"
              badgeClassName="modal-badge"
              title="Chỉnh sửa thông tin trận đấu"
              titleClassName="modal-title"
              subtitle="Cập nhật lịch thi đấu, địa điểm và thiết lập số lượng người"
              subtitleClassName="modal-subtitle"
              onClose={() => setShowEditModal(false)}
              closeDisabled={editLoading}
            />

            <form onSubmit={handleSaveEdit} className="modal-form">
              {/* Section 1: Thông tin cơ bản */}
              <div className="form-section">
                <div className="form-section-title">Thông tin cơ bản</div>
                <div className="form-group">
                  <label className="form-label" htmlFor="edit-title">Tiêu đề trận đấu <span className="text-danger">*</span></label>
                  <Input
                    id="edit-title"
                    type="text"
                    className="form-input"
                    placeholder="VD: Chiều thứ 4 (16/09/2026)"
                    value={editForm.title}
                    onChange={(e) => setEditForm(prev => ({ ...prev, title: e.target.value }))}
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="edit-status">Trạng thái trận đấu</label>
                  <Select
                    id="edit-status"
                    className="form-input"
                    value={editForm.status}
                    onChange={(e) => setEditForm(prev => ({ ...prev, status: e.target.value }))}
                  >
                    <option value="VOTING">Đang bình chọn</option>
                    <option value="CONFIRMED">Đủ người chơi</option>
                    <option value="BOOKED">Đã đặt sân</option>
                    <option value="COMPLETED">Đã hoàn thành</option>
                    <option value="CANCELLED">Đã hủy trận</option>
                  </Select>
                </div>

                {editForm.status === 'CANCELLED' && (
                  <div className="form-group">
                    <label className="form-label" htmlFor="edit-cancellation-note">
                      Lý do hủy trận <span className="text-danger">*</span>
                    </label>
                    <Textarea
                      id="edit-cancellation-note"
                      className="form-input form-textarea"
                      rows="3"
                      maxLength="500"
                      placeholder="VD: Sân đóng cửa do thời tiết xấu..."
                      value={editForm.cancellationNote}
                      onChange={(e) => setEditForm(prev => ({ ...prev, cancellationNote: e.target.value }))}
                      required
                    />
                    <span className="form-character-count">{editForm.cancellationNote.length}/500</span>
                  </div>
                )}
              </div>

              {/* Section 2: Thời gian & Địa điểm */}
              <div className="form-section">
                <div className="form-section-title">Thời gian & Địa điểm</div>
                <div className="form-group">
                  <label className="form-label" htmlFor="edit-playDate">Ngày chơi <span className="text-danger">*</span></label>
                  <Input
                    id="edit-playDate"
                    type="date"
                    className="form-input"
                    value={editForm.playDate}
                    onChange={(e) => setEditForm(prev => ({ ...prev, playDate: e.target.value }))}
                    required
                  />
                </div>

                <div className="form-group">
                  <div className="edit-time-slots-header">
                    <label className="form-label">Các khung giờ bình chọn <span className="text-danger">*</span></label>
                    <Button type="button" className="btn btn-outline btn-sm" onClick={addEditTimeSlot}>+ Thêm</Button>
                  </div>
                  <div className="edit-time-slots">
                    {editForm.timeSlots.map((slot, index) => (
                      <div className="edit-time-slot-row" key={index}>
                        <Input
                          type="time"
                          className="form-input"
                          value={slot.startTime}
                          onChange={(e) => updateEditTimeSlot(index, 'startTime', e.target.value)}
                          aria-label={`Giờ bắt đầu khung ${index + 1}`}
                          required
                        />
                        <span>đến</span>
                        <Input
                          type="time"
                          className="form-input"
                          value={slot.endTime}
                          onChange={(e) => updateEditTimeSlot(index, 'endTime', e.target.value)}
                          aria-label={`Giờ kết thúc khung ${index + 1}`}
                          required
                        />
                        <Button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => removeEditTimeSlot(index)}
                          disabled={editForm.timeSlots.length === 1}
                          aria-label={`Xóa khung giờ ${index + 1}`}
                        >✕</Button>
                      </div>
                    ))}
                  </div>
                  {session.votes?.some(v => v.timeSlotVotes?.length) && (
                    <span className="form-hint text-muted">Lưu ý: Các lượt bình chọn của khung giờ chỉnh sửa sẽ được tự động giữ nguyên.</span>
                  )}
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="edit-location">Địa điểm sân <span className="text-danger">*</span></label>
                  <Input
                    id="edit-location"
                    type="text"
                    className="form-input"
                    placeholder="VD: Sân bóng Chảo Lửa, Quận Tân Bình"
                    value={editForm.location}
                    onChange={(e) => setEditForm(prev => ({ ...prev, location: e.target.value }))}
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="edit-googleMapsUrl">
                    Link Google Maps <span className="text-muted">(tùy chọn)</span>
                  </label>
                  <Input
                    id="edit-googleMapsUrl"
                    type="url"
                    className="form-input"
                    placeholder="https://maps.app.goo.gl/..."
                    value={editForm.googleMapsUrl}
                    onChange={(e) => setEditForm(prev => ({ ...prev, googleMapsUrl: e.target.value }))}
                  />
                  <span className="form-hint">Dán link chia sẻ từ Google Maps để mở đúng vị trí sân.</span>
                </div>
              </div>

              {/* Section 3: Quy mô & Chi phí */}
              <div className="form-section">
                <div className="form-section-title">Quy mô & Chi phí</div>
                <div className="form-row-2">
                  <div className="form-group">
                    <label className="form-label" htmlFor="edit-minPlayers">Tối thiểu (người)</label>
                    <Input
                      id="edit-minPlayers"
                      type="number"
                      min="2"
                      className="form-input"
                      value={editForm.minPlayers}
                      onChange={(e) => setEditForm(prev => ({ ...prev, minPlayers: e.target.value }))}
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label" htmlFor="edit-maxPlayers">Tối đa (người)</label>
                    <Input
                      id="edit-maxPlayers"
                      type="number"
                      min={editForm.minPlayers || "2"}
                      className="form-input"
                      value={editForm.maxPlayers}
                      onChange={(e) => setEditForm(prev => ({ ...prev, maxPlayers: e.target.value }))}
                      required
                    />
                  </div>
                </div>

                <div className="form-row-2">
                  <div className="form-group">
                    <label className="form-label" htmlFor="edit-totalCost">Tổng tiền sân (VNĐ)</label>
                    <Input
                      id="edit-totalCost"
                      type="number"
                      className="form-input"
                      placeholder="VD: 600000"
                      value={editForm.totalCost}
                      onChange={(e) => setEditForm(prev => ({ ...prev, totalCost: e.target.value }))}
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label" htmlFor="edit-voteDeadline">Hạn chót bình chọn</label>
                    <Input
                      id="edit-voteDeadline"
                      type="datetime-local"
                      className="form-input"
                      value={editForm.voteDeadline}
                      onChange={(e) => setEditForm(prev => ({ ...prev, voteDeadline: e.target.value }))}
                    />
                  </div>
                </div>
              </div>

              <div className="modal-actions">
                <Button
                  type="button"
                  className="btn-modal-cancel"
                  onClick={() => setShowEditModal(false)}
                  disabled={editLoading}
                  id="btn-cancel-edit-modal"
                >
                  Hủy bỏ
                </Button>
                <Button
                  type="submit"
                  className="btn-modal-submit"
                  disabled={editLoading}
                  id="btn-confirm-edit-session"
                >
                  {editLoading ? (
                    <><span className="spinner spinner-sm"></span> Đang lưu...</>
                  ) : (
                    <>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12"></polyline>
                      </svg>
                      Lưu thay đổi
                    </>
                  )}
                </Button>
              </div>
            </form>
          </Card>
        </Modal>
      {/* ====== Attendance Dashboard Modal ====== */}
      {showAttendanceModal && (
        <AttendanceDashboardModal
          session={session}
          onClose={() => setShowAttendanceModal(false)}
          onSessionUpdated={fetchData}
          onOpenTeamGenerator={(onlyAttended) => {
            setUseAttendedOnlyForGen(Boolean(onlyAttended));
            setAutoRebalance(true);
            setShowTeamGenModal(true);
          }}
        />
      )}

      {/* ====== Decline Reason Modal (Figma 02f Overlay) ====== */}
      {declineModal.isOpen && (
        <Modal
          isOpen={true}
          onClose={() => setDeclineModal(prev => ({ ...prev, isOpen: false }))}
          overlayClassName="hd-sheet-overlay"
        >
          <Card className="card hd-decline-sheet animate-scale-up" onClick={(e) => e.stopPropagation()}>
            <div className="hd-sheet-grabber" aria-hidden="true"><span /></div>
            <div className="hd-decline-header">
              <div>
                <h3 className="hd-decline-title">
                  {declineModal.isLate ? 'Xin nghỉ sát giờ thi đấu' : 'Xin nghỉ buổi này'}
                </h3>
                <p className="hd-decline-sub">
                  {session.title} · {heroDateShort}, {heroTimeRange}
                </p>
              </div>
              <Button
                type="button"
                className="hd-decline-close"
                onClick={() => setDeclineModal(prev => ({ ...prev, isOpen: false }))}
                aria-label="Đóng"
              >
                ✕
              </Button>
            </div>

            <div className="hd-decline-notice">
              {declineModal.isLate
                ? 'Trận đấu sắp diễn ra hoặc đã chốt danh sách. Báo vắng muộn sẽ được ghi nhận để Admin sắp xếp người thay.'
                : 'Chọn nhanh lý do bên dưới hoặc để lại lời nhắn giúp Admin dễ sắp xếp đội hình.'}
            </div>

            <div className="hd-decline-reasons">
              <span className="form-label">Lý do nhanh</span>
              <div className="hd-reason-chips">
                {['Ốm / chấn thương', 'Việc gấp', 'Kẹt xe', 'Thời tiết xấu', 'Lý do khác'].map((reasonLabel) => {
                  const isActive = declineModal.reason === reasonLabel;
                  return (
                    <Button
                      key={reasonLabel}
                      type="button"
                      className={`hd-reason-chip ${isActive ? 'active' : ''}`}
                      onClick={() => setDeclineModal(prev => ({ ...prev, reason: reasonLabel }))}
                    >
                      {reasonLabel}
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: 16 }}>
              <label className="form-label">Nhắn admin (tùy chọn)</label>
              <Textarea
                className="form-input"
                rows={3}
                maxLength={200}
                placeholder="VD: Có thể nhờ bạn dự bị vào thay..."
                value={declineModal.reason}
                onChange={(e) => setDeclineModal(prev => ({ ...prev, reason: e.target.value }))}
                style={{ resize: 'vertical' }}
              />
            </div>

            <div className="hd-decline-actions">
              <Button
                className="btn btn-primary btn-lg"
                style={{ width: '100%' }}
                onClick={() => submitVote('DECLINE', declineModal.reason)}
                disabled={actionLoading === 'vote'}
              >
                {actionLoading === 'vote' ? 'Đang gửi...' : 'Gửi xác nhận xin nghỉ'}
              </Button>
              <Button
                className="btn btn-ghost btn-sm"
                style={{ color: 'var(--hd-blue)' }}
                onClick={() => setDeclineModal(prev => ({ ...prev, isOpen: false }))}
              >
                Thôi, vẫn đi
              </Button>
            </div>
          </Card>
        </Modal>
      )}

      {/* ====== Team Generator Modal ====== */}
      {showTeamGenModal && (
        <TeamGeneratorModal
          session={session}
          autoRebalance={autoRebalance}
          useAttendedOnly={useAttendedOnlyForGen}
          onClose={() => {
            setShowTeamGenModal(false);
            setAutoRebalance(false);
            setUseAttendedOnlyForGen(false);
          }}
          onTeamsSaved={(updatedSession) => {
            setSession(updatedSession);
            setSuccess('Đã lưu và cập nhật danh sách đội hình thi đấu!');
            setTimeout(() => setSuccess(''), 3000);
          }}
        />
      )}

      {/* ====== PayOS VietQR Payment Modal ====== */}
      {payOSPayment && (
        <PayOSModal
          payment={payOSPayment}
          session={session}
          onClose={() => setPayOSPayment(null)}
          onSuccess={() => {
            setPayOSPayment(null);
            window.dispatchEvent(new Event('payments-changed'));
            fetchData();
          }}
        />
      )}

      {/* ====== Admin Adjust Vote Modal ====== */}
      {showAdminVoteModal && (
        <AdminAdjustVoteModal
          isOpen={showAdminVoteModal}
          onClose={() => {
            setShowAdminVoteModal(false);
            setAdminVoteTargetUserId('');
          }}
          session={session}
          preselectedUserId={adminVoteTargetUserId}
          onSuccess={async (msg) => {
            setSuccess(msg);
            await fetchData();
            setTimeout(() => setSuccess(''), 3500);
          }}
        />
      )}
    </div>
  );
}

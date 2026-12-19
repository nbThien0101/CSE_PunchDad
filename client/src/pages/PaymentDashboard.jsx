import {
  Alert,
  Badge,
  Button,
  Card,
  HitDadAvatar,
  HitDadDateBlock,
  HitDadGuestBanner,
  HitDadHero,
  HitDadMeter,
  HitDadStatCard,
  Input,
  Select,
} from '../components/ui/index.jsx';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { attendanceAPI, paymentsAPI } from '../services/api';
import PayOSModal from '../components/Payment/PayOSModal';
import Toast from '../components/Toast/Toast';
import {
  PAYMENT_STATUS_META,
  filterManageMembers,
  filterManageSessions,
  filterMyPayments,
  formatCurrencyVnd,
  formatDateTimeShort,
  getDateParts,
} from '../utils/paymentDashboard';
import './PaymentDashboard.css';

export default function PaymentDashboard() {
  const { isAdmin, isClubMember, isGuest, isPendingApproval } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [dashboard, setDashboard] = useState(null);
  const [activeTab, setActiveTab] = useState(() => (
    searchParams.get('tab') === 'manage' ? 'manage' : 'my'
  ));
  const [didInitTab, setDidInitTab] = useState(false);

  // Member filters
  const [myFilter, setMyFilter] = useState('PENDING');
  const [didInitMyFilter, setDidInitMyFilter] = useState(false);

  // Manage filters
  const [manageGroupBy, setManageGroupBy] = useState('member'); // 'member' | 'session'
  const [manageStatusFilter, setManageStatusFilter] = useState('OPEN');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedKeys, setExpandedKeys] = useState(() => new Set());

  // Actions & Modals
  const [actionLoading, setActionLoading] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [remindingKey, setRemindingKey] = useState('');
  const [payOSContext, setPayOSContext] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const notifyPaymentsChanged = () => {
    window.dispatchEvent(new Event('payments-changed'));
  };

  const loadDashboard = useCallback(async ({ silent = false } = {}) => {
    if (!isClubMember) {
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    try {
      const data = await paymentsAPI.getDashboard('all');
      if (data?.error) {
        throw new Error(data.error);
      }
      setDashboard(data);

      // Thiết lập tab mặc định thông minh ở lần load đầu
      if (!didInitTab) {
        const requestedTab = searchParams.get('tab');
        const myPending = data?.my?.summary?.pendingCount || 0;
        const manageOpen = (data?.manage?.summary?.pendingPaymentsCount || 0)
          + (data?.manage?.summary?.paidPaymentsCount || 0)
          + (data?.manage?.summary?.unpaidGuestsCount || 0);

        if (requestedTab === 'manage' && data?.canManage) {
          setActiveTab('manage');
        } else if (requestedTab === 'my') {
          setActiveTab('my');
        } else if (myPending > 0) {
          setActiveTab('my');
        } else if (data?.canManage && manageOpen > 0) {
          setActiveTab('manage');
        } else {
          setActiveTab('my');
        }
        setDidInitTab(true);
      }

      if (!didInitMyFilter) {
        const myPending = data?.my?.summary?.pendingCount || 0;
        setMyFilter(myPending > 0 ? 'PENDING' : 'ALL');
        setDidInitMyFilter(true);
      }
    } catch (err) {
      setError(err?.message || 'Không thể tải dữ liệu thanh toán');
    } finally {
      setLoading(false);
    }
  }, [isClubMember, didInitTab, didInitMyFilter, searchParams]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const switchMainTab = (nextTab) => {
    setActiveTab(nextTab);
    const nextParams = new URLSearchParams(searchParams);
    if (nextTab === 'manage') {
      nextParams.set('tab', 'manage');
    } else {
      nextParams.delete('tab');
    }
    setSearchParams(nextParams, { replace: true });
  };

  const toggleExpand = (key) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleMarkPaid = async (payment) => {
    setActionLoading(`mark-${payment.id}`);
    setError('');
    try {
      const res = await paymentsAPI.markAsPaid(payment.id);
      if (res?.error) throw new Error(res.error);
      setSuccess('Đã đánh dấu chuyển khoản · chờ người ứng tiền/Admin xác nhận.');
      notifyPaymentsChanged();
      await loadDashboard({ silent: true });
    } catch (err) {
      setError(err?.message || 'Không thể cập nhật trạng thái thanh toán');
    } finally {
      setActionLoading('');
    }
  };

  const handleConfirmPayment = async (payment) => {
    setActionLoading(`confirm-${payment.id}`);
    setError('');
    try {
      const res = await paymentsAPI.confirm(payment.id);
      if (res?.error) throw new Error(res.error);
      setSuccess(
        res?.sessionCompleted
          ? 'Đã xác nhận thanh toán! Trận đấu đã hoàn tất thu tiền.'
          : 'Đã xác nhận đã nhận tiền sân.'
      );
      notifyPaymentsChanged();
      await loadDashboard({ silent: true });
    } catch (err) {
      setError(err?.message || 'Không thể xác nhận thanh toán');
    } finally {
      setActionLoading('');
    }
  };

  const handleGuestPaidToggle = async (sessionId, guest, nextPaid) => {
    setActionLoading(`guest-${guest.id}`);
    setError('');
    try {
      const res = await attendanceAPI.updateGuest(sessionId, guest.id, { isPaid: nextPaid });
      if (res?.error) throw new Error(res.error);
      setSuccess(
        nextPaid
          ? `Đã đánh dấu khách mời "${guest.name}" đã thanh toán.`
          : `Đã bỏ đánh dấu thanh toán của khách mời "${guest.name}".`
      );
      notifyPaymentsChanged();
      await loadDashboard({ silent: true });
    } catch (err) {
      setError(err?.message || 'Không thể cập nhật trạng thái khách mời');
    } finally {
      setActionLoading('');
    }
  };

  const handleSyncPayOS = async () => {
    setSyncing(true);
    setError('');
    try {
      const scope = activeTab === 'manage' && dashboard?.canManage ? 'manage' : 'my';
      const res = await paymentsAPI.syncPayOS(scope);
      if (res?.error) throw new Error(res.error);
      setSuccess(res?.message || 'Đã hoàn tất đồng bộ PayOS.');
      if ((res?.confirmedCount || 0) > 0) {
        notifyPaymentsChanged();
      }
      await loadDashboard({ silent: true });
    } catch (err) {
      setError(err?.message || 'Không thể đồng bộ PayOS lúc này');
    } finally {
      setSyncing(false);
    }
  };

  const handleRemind = async (payload, key) => {
    setRemindingKey(key);
    setError('');
    try {
      const res = await paymentsAPI.remind(payload);
      if (res?.error) throw new Error(res.error);
      setSuccess(res?.message || 'Đã gửi thông báo nhắc đóng tiền.');
    } catch (err) {
      setError(err?.message || 'Không thể gửi thông báo nhắc đóng tiền');
    } finally {
      setRemindingKey('');
    }
  };

  const mySummary = dashboard?.my?.summary || {
    totalCount: 0,
    pendingCount: 0,
    paidCount: 0,
    confirmedCount: 0,
    pendingAmount: 0,
    paidAmount: 0,
    confirmedAmount: 0,
  };
  const myPayments = dashboard?.my?.payments || [];
  const filteredMyPayments = useMemo(
    () => filterMyPayments(myPayments, myFilter),
    [myPayments, myFilter]
  );

  const canManage = Boolean(dashboard?.canManage);
  const manage = dashboard?.manage || null;
  const manageSummary = manage?.summary || {
    totalSessions: 0,
    sessionsWithOutstanding: 0,
    totalExpectedAmount: 0,
    totalCollectedAmount: 0,
    totalOutstandingAmount: 0,
    pendingPaymentsCount: 0,
    paidPaymentsCount: 0,
    confirmedPaymentsCount: 0,
    unpaidMembersCount: 0,
    unpaidGuestsCount: 0,
    unpaidGuestsAmount: 0,
  };
  const manageOpenCount = (manageSummary.pendingPaymentsCount || 0)
    + (manageSummary.paidPaymentsCount || 0)
    + (manageSummary.unpaidGuestsCount || 0);

  const visibleMembers = useMemo(
    () => filterManageMembers(manage?.members || [], { statusFilter: manageStatusFilter, search: searchQuery }),
    [manage?.members, manageStatusFilter, searchQuery]
  );

  const visibleSessions = useMemo(
    () => filterManageSessions(manage?.sessions || [], { statusFilter: manageStatusFilter, search: searchQuery }),
    [manage?.sessions, manageStatusFilter, searchQuery]
  );

  if (isGuest) {
    return (
      <div className="payment-dashboard-page animate-fade-in">
        <HitDadHero
          className="payment-hero"
          eyebrow="Trung tâm thanh toán"
          title="Thanh toán tiền sân"
          subtitle="Theo dõi công nợ và quyết toán chi phí các trận đấu của CLB"
        />
        <HitDadGuestBanner isPendingApproval={isPendingApproval} />
        <Card className="payment-guest-notice">
          <div className="payment-empty-icon">💳</div>
          <h2>Chỉ dành cho thành viên CLB</h2>
          <p>
            Thông tin tiền sân, trạng thái thanh toán và mã VietQR chỉ hiển thị sau khi bạn đăng nhập bằng tài khoản thành viên chính thức đã được duyệt.
          </p>
          <Link to={isPendingApproval ? '/profile' : '/login'} className="btn btn-primary">
            {isPendingApproval ? 'Kiểm tra trạng thái duyệt' : 'Đăng nhập ngay'}
          </Link>
        </Card>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="spinner"></div>
        <p>Đang tải bảng thanh toán...</p>
      </div>
    );
  }

  return (
    <div className="payment-dashboard-page animate-fade-in">
      <Toast message={error} type="error" onClose={() => setError('')} duration={6000} />
      {!error && <Toast message={success} type="success" onClose={() => setSuccess('')} duration={5000} />}

      <HitDadHero
        className="payment-hero"
        eyebrow="Trung tâm thanh toán"
        title="Thanh toán tiền sân"
        subtitle={
          activeTab === 'manage' && canManage
            ? (manage?.roleScope === 'ADMIN'
              ? 'Theo dõi toàn bộ công nợ, xác nhận chuyển khoản và nhắc đóng tiền cho CLB'
              : 'Theo dõi thu tiền và xác nhận chuyển khoản cho các trận đấu bạn ứng tiền')
            : 'Kiểm tra các trận bạn cần thanh toán và quét mã VietQR nhanh chóng'
        }
        actions={(
          <div className="payment-hero-actions">
            <Button
              type="button"
              className="btn btn-outline btn-sm payment-hero-btn"
              onClick={handleSyncPayOS}
              disabled={syncing}
              id="btn-sync-payos"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="23 4 23 10 17 10"></polyline>
                <polyline points="1 20 1 14 7 14"></polyline>
                <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
              </svg>
              {syncing ? 'Đang đồng bộ...' : 'Đồng bộ PayOS'}
            </Button>
            <Button
              type="button"
              className="btn btn-outline btn-sm payment-hero-btn"
              onClick={() => loadDashboard()}
              id="btn-refresh-payments"
            >
              Làm mới
            </Button>
          </div>
        )}
      />

      {/* Mode Switcher for Admin / Payer */}
      {canManage && (
        <div className="payment-mode-switcher" role="tablist" aria-label="Chế độ xem thanh toán">
          <Button
            type="button"
            role="tab"
            aria-selected={activeTab === 'my'}
            className={`payment-mode-tab ${activeTab === 'my' ? 'active' : ''}`}
            onClick={() => switchMainTab('my')}
            id="tab-payment-my"
          >
            <span>Của tôi</span>
            {mySummary.pendingCount > 0 && (
              <span className="payment-tab-pill is-alert">{mySummary.pendingCount}</span>
            )}
          </Button>
          <Button
            type="button"
            role="tab"
            aria-selected={activeTab === 'manage'}
            className={`payment-mode-tab ${activeTab === 'manage' ? 'active' : ''}`}
            onClick={() => switchMainTab('manage')}
            id="tab-payment-manage"
          >
            <span>{manage?.roleScope === 'ADMIN' ? 'Quản lý thu tiền' : 'Trận bạn ứng tiền'}</span>
            {manageOpenCount > 0 && (
              <span className="payment-tab-pill is-warning">{manageOpenCount}</span>
            )}
          </Button>
        </div>
      )}

      {/* =================================================
          VIEW 1: MEMBER ("Của tôi")
         ================================================= */}
      {activeTab === 'my' && (
        <div className="payment-section-stack">
          <div className="payment-stats-grid payment-stats-3">
            <button
              type="button"
              className={`payment-stat-btn ${myFilter === 'PENDING' ? 'active' : ''}`}
              onClick={() => setMyFilter('PENDING')}
            >
              <HitDadStatCard
                asCard={false}
                className={`payment-stat-card ${mySummary.pendingCount > 0 ? 'stat-danger' : 'stat-success'}`}
                value={formatCurrencyVnd(mySummary.pendingAmount)}
                label={
                  mySummary.pendingCount > 0
                    ? `Cần thanh toán (${mySummary.pendingCount} trận)`
                    : 'Không có khoản nợ nào'
                }
              />
            </button>
            <button
              type="button"
              className={`payment-stat-btn ${myFilter === 'PAID' ? 'active' : ''}`}
              onClick={() => setMyFilter('PAID')}
            >
              <HitDadStatCard
                asCard={false}
                className="payment-stat-card stat-blue"
                value={mySummary.paidCount}
                label={`Chờ xác nhận (${formatCurrencyVnd(mySummary.paidAmount)})`}
              />
            </button>
            <button
              type="button"
              className={`payment-stat-btn ${myFilter === 'CONFIRMED' ? 'active' : ''}`}
              onClick={() => setMyFilter('CONFIRMED')}
            >
              <HitDadStatCard
                asCard={false}
                className="payment-stat-card stat-success"
                value={mySummary.confirmedCount}
                label={`Đã hoàn tất (${formatCurrencyVnd(mySummary.confirmedAmount)})`}
              />
            </button>
          </div>

          {mySummary.pendingCount > 0 && (
            <Alert className="alert alert-warning payment-reminder-callout">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="12" y1="8" x2="12" y2="12"></line>
                <line x1="12" y1="16" x2="12.01" y2="16"></line>
              </svg>
              <span>
                Bạn đang có <strong>{mySummary.pendingCount} trận</strong> chưa thanh toán (tổng{' '}
                <strong>{formatCurrencyVnd(mySummary.pendingAmount)}</strong>). Vui lòng hoàn tất để tránh bị chặn bình chọn cho trận tiếp theo nhé!
              </span>
            </Alert>
          )}

          {/* Filter Tabs */}
          <div className="filter-tabs payment-filter-tabs">
            {[
              { key: 'PENDING', label: `Cần đóng (${mySummary.pendingCount})` },
              { key: 'PAID', label: `Chờ xác nhận (${mySummary.paidCount})` },
              { key: 'CONFIRMED', label: `Đã xong (${mySummary.confirmedCount})` },
              { key: 'ALL', label: `Tất cả (${mySummary.totalCount})` },
            ].map((tab) => (
              <Button
                key={tab.key}
                type="button"
                className={`filter-tab ${myFilter === tab.key ? 'active' : ''}`}
                onClick={() => setMyFilter(tab.key)}
              >
                {tab.label}
              </Button>
            ))}
          </div>

          {filteredMyPayments.length === 0 ? (
            <Card className="payment-empty-state">
              <div className="payment-empty-icon">
                {myFilter === 'PENDING' ? '🎉' : '💳'}
              </div>
              <h3>
                {myFilter === 'PENDING'
                  ? 'Bạn đã thanh toán đầy đủ!'
                  : 'Chưa có khoản thanh toán nào ở mục này'}
              </h3>
              <p>
                {myFilter === 'PENDING'
                  ? 'Tuyệt vời! Bạn không còn khoản tiền sân nào đang chờ thanh toán.'
                  : 'Các khoản quyết toán tiền sân sau khi trận đấu chốt sân sẽ xuất hiện tại đây.'}
              </p>
              {myFilter !== 'ALL' && mySummary.totalCount > 0 && (
                <Button type="button" className="btn btn-outline btn-sm" onClick={() => setMyFilter('ALL')}>
                  Xem tất cả ({mySummary.totalCount})
                </Button>
              )}
            </Card>
          ) : (
            <div className="payment-cards-list stagger-children">
              {filteredMyPayments.map((p) => {
                const statusMeta = PAYMENT_STATUS_META[p.status] || PAYMENT_STATUS_META.PENDING;
                const dateParts = getDateParts(p.session?.playDate);
                return (
                  <Card
                    key={p.id}
                    className={`payment-match-card status-${p.status.toLowerCase()}`}
                  >
                    <div className="payment-match-main">
                      <HitDadDateBlock day={dateParts.day} month={dateParts.month} compact />
                      <div className="payment-match-info">
                        <div className="payment-match-top">
                          <Badge className={`badge ${statusMeta.className}`}>
                            {statusMeta.label}
                          </Badge>
                          <span className="payment-match-date">{dateParts.full}</span>
                        </div>
                        <Link to={`/sessions/${p.sessionId}#payment`} className="payment-match-title">
                          {p.session?.title || 'Trận đá bóng'}
                        </Link>
                        <div className="payment-match-meta">
                          {p.session?.startTime && (
                            <span>🕒 {p.session.startTime} – {p.session.endTime}</span>
                          )}
                          {p.session?.location && (
                            <span>📍 {p.session.location}</span>
                          )}
                        </div>
                        {p.session?.payer && (
                          <div className="payment-payer-line">
                            <HitDadAvatar
                              src={p.session.payer.avatar}
                              name={p.session.payer.displayName}
                              size={20}
                              className="payment-mini-avatar"
                            />
                            <span>
                              Người nhận: <strong>{p.session.payer.displayName}</strong>
                              {p.session.payer.bankInfo ? ` · ${p.session.payer.bankInfo}` : ''}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="payment-match-right">
                      <div className="payment-amount-block">
                        <span className="payment-amount-number">{formatCurrencyVnd(p.amount)}</span>
                        {p.status === 'CONFIRMED' && p.confirmedAt && (
                          <span className="payment-time-caption">
                            Xác nhận lúc {formatDateTimeShort(p.confirmedAt)}
                          </span>
                        )}
                        {p.status === 'PAID' && p.paidAt && (
                          <span className="payment-time-caption">
                            Đã báo lúc {formatDateTimeShort(p.paidAt)}
                          </span>
                        )}
                      </div>

                      <div className="payment-card-actions">
                        {p.status === 'PENDING' && (
                          <>
                            <Button
                              type="button"
                              className="btn btn-primary btn-sm btn-payos-action"
                              onClick={() => setPayOSContext({ payment: p, session: p.session })}
                              id={`btn-dashboard-payos-${p.id}`}
                            >
                              ⚡ Thanh toán VietQR
                            </Button>
                            <Button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => handleMarkPaid(p)}
                              disabled={actionLoading === `mark-${p.id}`}
                            >
                              {actionLoading === `mark-${p.id}` ? '...' : 'Báo đã chuyển'}
                            </Button>
                          </>
                        )}
                        <Link to={`/sessions/${p.sessionId}#payment`} className="btn btn-ghost btn-sm">
                          Chi tiết →
                        </Link>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================
          VIEW 2: ADMIN / PAYER ("Quản lý thu tiền")
         ================================================= */}
      {activeTab === 'manage' && canManage && (
        <div className="payment-section-stack">
          {/* Interactive KPI Stat Cards */}
          <div className="payment-stats-grid payment-stats-4">
            <button
              type="button"
              className={`payment-stat-btn ${manageStatusFilter === 'OPEN' ? 'active' : ''}`}
              onClick={() => setManageStatusFilter('OPEN')}
            >
              <HitDadStatCard
                asCard={false}
                className={`payment-stat-card ${manageSummary.totalOutstandingAmount > 0 ? 'stat-danger' : 'stat-success'}`}
                value={formatCurrencyVnd(manageSummary.totalOutstandingAmount)}
                label={`Còn chưa thu (${manageSummary.sessionsWithOutstanding} trận)`}
              />
            </button>
            <button
              type="button"
              className={`payment-stat-btn ${manageStatusFilter === 'PENDING' ? 'active' : ''}`}
              onClick={() => setManageStatusFilter('PENDING')}
            >
              <HitDadStatCard
                asCard={false}
                className="payment-stat-card stat-warning"
                value={manageSummary.unpaidMembersCount}
                label={
                  manageSummary.unpaidGuestsCount > 0
                    ? `Thành viên nợ (+${manageSummary.unpaidGuestsCount} khách)`
                    : `Thành viên chưa đóng (${manageSummary.pendingPaymentsCount} lượt)`
                }
              />
            </button>
            <button
              type="button"
              className={`payment-stat-btn ${manageStatusFilter === 'PAID' ? 'active' : ''}`}
              onClick={() => setManageStatusFilter('PAID')}
            >
              <HitDadStatCard
                asCard={false}
                className="payment-stat-card stat-blue"
                value={manageSummary.paidPaymentsCount}
                label="Chờ duyệt xác nhận"
              />
            </button>
            <button
              type="button"
              className={`payment-stat-btn ${manageStatusFilter === 'CONFIRMED' ? 'active' : ''}`}
              onClick={() => setManageStatusFilter('CONFIRMED')}
            >
              <HitDadStatCard
                asCard={false}
                className="payment-stat-card stat-success"
                value={formatCurrencyVnd(manageSummary.totalCollectedAmount)}
                label={`Đã thu (${manageSummary.confirmedPaymentsCount} lượt)`}
              />
            </button>
          </div>

          {/* Manage Toolbar */}
          <Card className="payment-manage-toolbar">
            <div className="payment-toolbar-row">
              <div className="payment-group-pills" role="group" aria-label="Nhóm danh sách">
                <Button
                  type="button"
                  className={`filter-tab ${manageGroupBy === 'member' ? 'active' : ''}`}
                  onClick={() => setManageGroupBy('member')}
                  id="btn-group-member"
                >
                  Theo thành viên ({visibleMembers.length})
                </Button>
                <Button
                  type="button"
                  className={`filter-tab ${manageGroupBy === 'session' ? 'active' : ''}`}
                  onClick={() => setManageGroupBy('session')}
                  id="btn-group-session"
                >
                  Theo trận đấu ({visibleSessions.length})
                </Button>
              </div>

              {manageSummary.pendingPaymentsCount > 0 && (
                <Button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => handleRemind({}, 'all')}
                  disabled={remindingKey === 'all'}
                  id="btn-remind-all-unpaid"
                >
                  🔔 {remindingKey === 'all' ? 'Đang gửi...' : `Nhắc tất cả chưa đóng (${manageSummary.unpaidMembersCount})`}
                </Button>
              )}
            </div>

            <div className="payment-toolbar-filters">
              <div className="payment-search-box">
                <Input
                  type="search"
                  className="form-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm theo tên thành viên, @username, SĐT hoặc tên trận..."
                  aria-label="Tìm kiếm thanh toán"
                />
              </div>
              <Select
                className="form-select payment-status-select"
                value={manageStatusFilter}
                onChange={(e) => setManageStatusFilter(e.target.value)}
                aria-label="Lọc trạng thái thanh toán"
              >
                <option value="OPEN">Cần xử lý ({manageSummary.pendingPaymentsCount + manageSummary.paidPaymentsCount + manageSummary.unpaidGuestsCount})</option>
                <option value="PENDING">Chưa thanh toán ({manageSummary.pendingPaymentsCount})</option>
                <option value="PAID">Chờ xác nhận ({manageSummary.paidPaymentsCount})</option>
                <option value="CONFIRMED">Đã xác nhận ({manageSummary.confirmedPaymentsCount})</option>
                <option value="ALL">Tất cả trạng thái</option>
              </Select>
            </div>
          </Card>

          {/* Sub-view A: Grouped by Member */}
          {manageGroupBy === 'member' && (
            visibleMembers.length === 0 ? (
              <Card className="payment-empty-state">
                <div className="payment-empty-icon">✅</div>
                <h3>
                  {manageStatusFilter === 'OPEN' || manageStatusFilter === 'PENDING'
                    ? 'Không còn thành viên nào chưa thanh toán!'
                    : 'Không tìm thấy thành viên phù hợp'}
                </h3>
                <p>
                  {searchQuery
                    ? 'Thử đổi từ khóa tìm kiếm hoặc chọn "Tất cả trạng thái".'
                    : 'Mọi khoản tiền sân trong bộ lọc hiện tại đã được xử lý xong.'}
                </p>
                {manageStatusFilter !== 'ALL' && (
                  <Button type="button" className="btn btn-outline btn-sm" onClick={() => setManageStatusFilter('ALL')}>
                    Xem tất cả lịch sử
                  </Button>
                )}
              </Card>
            ) : (
              <div className="payment-cards-list">
                {visibleMembers.map((member) => {
                  const cardKey = `member-${member.user.id}`;
                  const isExpanded = expandedKeys.has(cardKey) || visibleMembers.length === 1;
                  const oldestDate = member.oldestUnpaidDate ? getDateParts(member.oldestUnpaidDate).full : null;

                  return (
                    <Card
                      key={member.user.id}
                      className={`payment-group-card ${member.pendingCount > 0 ? 'has-pending' : member.paidCount > 0 ? 'has-paid' : 'all-done'}`}
                    >
                      <div
                        className="payment-group-header"
                        onClick={() => toggleExpand(cardKey)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleExpand(cardKey);
                          }
                        }}
                      >
                        <div className="payment-member-identity">
                          <HitDadAvatar
                            src={member.user.avatar}
                            name={member.user.displayName}
                            size={44}
                            className="payment-member-avatar"
                          />
                          <div className="payment-member-meta">
                            <div className="payment-member-name-row">
                              <h3>{member.user.displayName}</h3>
                              <span className="payment-username">@{member.user.username}</span>
                            </div>
                            <div className="payment-member-sub">
                              {member.user.phone && <span>📞 {member.user.phone}</span>}
                              {oldestDate && member.pendingCount > 0 && (
                                <span className="payment-oldest-tag">Nợ từ {oldestDate}</span>
                              )}
                            </div>
                            <div className="payment-member-badges">
                              {member.pendingCount > 0 && (
                                <Badge className="badge badge-cancelled">
                                  {member.pendingCount} chưa trả · {formatCurrencyVnd(member.pendingAmount)}
                                </Badge>
                              )}
                              {member.paidCount > 0 && (
                                <Badge className="badge badge-paid">
                                  {member.paidCount} chờ xác nhận · {formatCurrencyVnd(member.paidAmount)}
                                </Badge>
                              )}
                              {member.pendingCount === 0 && member.paidCount === 0 && (
                                <Badge className="badge badge-completed">
                                  Đã thanh toán đủ ({member.confirmedCount} trận)
                                </Badge>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="payment-group-actions" onClick={(e) => e.stopPropagation()}>
                          {member.pendingCount > 0 && (
                            <Button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => handleRemind({ userId: member.user.id }, cardKey)}
                              disabled={remindingKey === cardKey}
                            >
                              🔔 {remindingKey === cardKey ? 'Đang gửi...' : 'Nhắc đóng tiền'}
                            </Button>
                          )}
                          <Button
                            type="button"
                            className="btn btn-ghost btn-sm payment-expand-btn"
                            onClick={() => toggleExpand(cardKey)}
                            aria-expanded={isExpanded}
                          >
                            {isExpanded ? 'Thu gọn ▴' : `Xem ${member.visiblePayments.length} trận ▾`}
                          </Button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="payment-group-body">
                          {member.visiblePayments.map((p) => {
                            const statusMeta = PAYMENT_STATUS_META[p.status] || PAYMENT_STATUS_META.PENDING;
                            const dParts = getDateParts(p.session?.playDate);
                            return (
                              <div key={p.id} className={`payment-subrow status-${p.status.toLowerCase()}`}>
                                <div className="payment-subrow-left">
                                  <HitDadDateBlock day={dParts.day} month={dParts.month} compact />
                                  <div className="payment-subrow-info">
                                    <Link to={`/sessions/${p.sessionId}#payment`} className="payment-subrow-title">
                                      {p.session?.title || 'Trận đá bóng'}
                                    </Link>
                                    <span className="payment-subrow-meta">
                                      {dParts.full}
                                      {p.session?.location ? ` · ${p.session.location}` : ''}
                                      {p.session?.payer?.displayName ? ` · Thu: ${p.session.payer.displayName}` : ''}
                                    </span>
                                  </div>
                                </div>

                                <div className="payment-subrow-right">
                                  <strong className="payment-subrow-amount">{formatCurrencyVnd(p.amount)}</strong>
                                  <Badge className={`badge ${statusMeta.className}`}>
                                    {statusMeta.shortLabel}
                                  </Badge>
                                  {p.status === 'PENDING' && isAdmin && (
                                    <Button
                                      type="button"
                                      className="btn btn-outline btn-sm"
                                      onClick={() => setPayOSContext({ payment: p, session: p.session })}
                                      title="Mở mã VietQR thanh toán hộ / chia sẻ"
                                    >
                                      ⚡ QR
                                    </Button>
                                  )}
                                  {p.status !== 'CONFIRMED' && (
                                    <Button
                                      type="button"
                                      className="btn btn-primary btn-sm"
                                      onClick={() => handleConfirmPayment(p)}
                                      disabled={actionLoading === `confirm-${p.id}`}
                                    >
                                      {actionLoading === `confirm-${p.id}` ? '...' : 'Xác nhận đã nhận'}
                                    </Button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>
            )
          )}

          {/* Sub-view B: Grouped by Session */}
          {manageGroupBy === 'session' && (
            visibleSessions.length === 0 ? (
              <Card className="payment-empty-state">
                <div className="payment-empty-icon">🏟️</div>
                <h3>Không có trận đấu nào phù hợp bộ lọc</h3>
                <p>
                  {searchQuery
                    ? 'Thử đổi từ khóa tìm kiếm hoặc chọn "Tất cả trạng thái".'
                    : 'Tất cả trận đấu trong bộ lọc hiện tại đều đã quyết toán xong!'}
                </p>
                {manageStatusFilter !== 'ALL' && (
                  <Button type="button" className="btn btn-outline btn-sm" onClick={() => setManageStatusFilter('ALL')}>
                    Xem tất cả trận
                  </Button>
                )}
              </Card>
            ) : (
              <div className="payment-cards-list">
                {visibleSessions.map((session) => {
                  const cardKey = `session-${session.id}`;
                  const isExpanded = expandedKeys.has(cardKey) || visibleSessions.length === 1;
                  const dParts = getDateParts(session.playDate);
                  const totalSlots = session.summary.totalCount + session.summary.guestCount;
                  const settledSlots = session.summary.confirmedCount + session.summary.guestPaidCount;
                  const hasOpen = session.summary.pendingCount + session.summary.paidCount + session.summary.guestUnpaidCount > 0;

                  return (
                    <Card
                      key={session.id}
                      className={`payment-group-card ${hasOpen ? 'has-pending' : 'all-done'}`}
                    >
                      <div
                        className="payment-group-header"
                        onClick={() => toggleExpand(cardKey)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleExpand(cardKey);
                          }
                        }}
                      >
                        <div className="payment-session-head-left">
                          <HitDadDateBlock day={dParts.day} month={dParts.month} compact />
                          <div className="payment-member-meta">
                            <div className="payment-member-name-row">
                              <Link
                                to={`/sessions/${session.id}#payment`}
                                className="payment-match-title"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {session.title}
                              </Link>
                            </div>
                            <div className="payment-member-sub">
                              <span>{dParts.full} · {session.startTime}–{session.endTime}</span>
                              {session.location && <span>📍 {session.location}</span>}
                              {session.payer?.displayName && (
                                <span>Ứng tiền: <strong>{session.payer.displayName}</strong></span>
                              )}
                            </div>

                            <div className="payment-session-progress">
                              <div className="payment-session-progress-labels">
                                <span>
                                  Đã thu <strong>{settledSlots}/{totalSlots}</strong> người ·{' '}
                                  <strong>{formatCurrencyVnd(session.summary.collectedAmount)}</strong>
                                  {session.summary.expectedAmount > 0 && (
                                    <> / {formatCurrencyVnd(session.summary.expectedAmount)}</>
                                  )}
                                </span>
                                {session.summary.outstandingAmount > 0 && (
                                  <span className="payment-outstanding-text">
                                    Còn thiếu {formatCurrencyVnd(session.summary.outstandingAmount)}
                                  </span>
                                )}
                              </div>
                              <HitDadMeter
                                value={settledSlots}
                                max={totalSlots || 1}
                                isFull={totalSlots > 0 && settledSlots >= totalSlots}
                              />
                            </div>

                            <div className="payment-member-badges">
                              {session.summary.pendingCount > 0 && (
                                <Badge className="badge badge-cancelled">
                                  {session.summary.pendingCount} chưa trả
                                </Badge>
                              )}
                              {session.summary.paidCount > 0 && (
                                <Badge className="badge badge-paid">
                                  {session.summary.paidCount} chờ xác nhận
                                </Badge>
                              )}
                              {session.summary.guestUnpaidCount > 0 && (
                                <Badge className="badge badge-pending">
                                  {session.summary.guestUnpaidCount} khách mời chưa thu
                                </Badge>
                              )}
                              {!hasOpen && (
                                <Badge className="badge badge-completed">Đã thu đủ</Badge>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="payment-group-actions" onClick={(e) => e.stopPropagation()}>
                          {session.summary.pendingCount > 0 && (
                            <Button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => handleRemind({ sessionId: session.id }, cardKey)}
                              disabled={remindingKey === cardKey}
                            >
                              🔔 {remindingKey === cardKey ? 'Đang gửi...' : 'Nhắc trận này'}
                            </Button>
                          )}
                          <Button
                            type="button"
                            className="btn btn-ghost btn-sm payment-expand-btn"
                            onClick={() => toggleExpand(cardKey)}
                            aria-expanded={isExpanded}
                          >
                            {isExpanded ? 'Thu gọn ▴' : 'Chi tiết ▾'}
                          </Button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="payment-group-body">
                          {session.visiblePayments.map((p) => {
                            const statusMeta = PAYMENT_STATUS_META[p.status] || PAYMENT_STATUS_META.PENDING;
                            return (
                              <div key={p.id} className={`payment-subrow status-${p.status.toLowerCase()}`}>
                                <div className="payment-subrow-left">
                                  <HitDadAvatar
                                    src={p.user?.avatar}
                                    name={p.user?.displayName}
                                    size={34}
                                  />
                                  <div className="payment-subrow-info">
                                    <span className="payment-subrow-title">{p.user?.displayName}</span>
                                    <span className="payment-subrow-meta">
                                      @{p.user?.username}
                                      {p.user?.phone ? ` · ${p.user.phone}` : ''}
                                    </span>
                                  </div>
                                </div>

                                <div className="payment-subrow-right">
                                  <strong className="payment-subrow-amount">{formatCurrencyVnd(p.amount)}</strong>
                                  <Badge className={`badge ${statusMeta.className}`}>
                                    {statusMeta.shortLabel}
                                  </Badge>
                                  {p.status === 'PENDING' && (
                                    <Button
                                      type="button"
                                      className="btn btn-secondary btn-sm"
                                      onClick={() => handleRemind({ paymentIds: [p.id] }, `rem-${p.id}`)}
                                      disabled={remindingKey === `rem-${p.id}`}
                                      title="Gửi nhắc đóng tiền cho thành viên này"
                                    >
                                      {remindingKey === `rem-${p.id}` ? '...' : '🔔 Nhắc'}
                                    </Button>
                                  )}
                                  {p.status !== 'CONFIRMED' && (
                                    <Button
                                      type="button"
                                      className="btn btn-primary btn-sm"
                                      onClick={() => handleConfirmPayment(p)}
                                      disabled={actionLoading === `confirm-${p.id}`}
                                    >
                                      {actionLoading === `confirm-${p.id}` ? '...' : 'Xác nhận'}
                                    </Button>
                                  )}
                                </div>
                              </div>
                            );
                          })}

                          {session.visibleGuests.length > 0 && (
                            <div className="payment-guest-sublist">
                              <div className="payment-guest-sublist-title">
                                Khách mời ({session.visibleGuests.length})
                              </div>
                              {session.visibleGuests.map((g) => (
                                <div key={g.id} className={`payment-subrow status-${g.isPaid ? 'confirmed' : 'pending'}`}>
                                  <div className="payment-subrow-left">
                                    <HitDadAvatar
                                      name={g.name}
                                      size={34}
                                      className="payment-guest-avatar"
                                    />
                                    <div className="payment-subrow-info">
                                      <span className="payment-subrow-title">
                                        {g.name} <span className="payment-guest-tag">Khách mời</span>
                                      </span>
                                      {g.phone && <span className="payment-subrow-meta">📞 {g.phone}</span>}
                                    </div>
                                  </div>

                                  <div className="payment-subrow-right">
                                    <strong className="payment-subrow-amount">{formatCurrencyVnd(g.amount)}</strong>
                                    <Badge className={`badge ${g.isPaid ? 'badge-confirmed' : 'badge-pending'}`}>
                                      {g.isPaid ? 'Đã thu' : 'Chưa thu'}
                                    </Badge>
                                    {isAdmin && (
                                      <Button
                                        type="button"
                                        className={`btn btn-sm ${g.isPaid ? 'btn-outline' : 'btn-primary'}`}
                                        onClick={() => handleGuestPaidToggle(session.id, g, !g.isPaid)}
                                        disabled={actionLoading === `guest-${g.id}`}
                                      >
                                        {actionLoading === `guest-${g.id}`
                                          ? '...'
                                          : g.isPaid
                                            ? 'Bỏ đánh dấu'
                                            : 'Đánh dấu đã thu'}
                                      </Button>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>
            )
          )}
        </div>
      )}

      {/* Reused PayOS VietQR Modal */}
      {payOSContext && (
        <PayOSModal
          payment={payOSContext.payment}
          session={payOSContext.session}
          onClose={() => setPayOSContext(null)}
          onSuccess={() => {
            setSuccess('Thanh toán VietQR thành công! Hệ thống đã tự động xác nhận.');
            notifyPaymentsChanged();
            loadDashboard({ silent: true });
          }}
        />
      )}
    </div>
  );
}

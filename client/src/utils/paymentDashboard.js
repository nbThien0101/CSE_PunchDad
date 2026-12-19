export const PAYMENT_STATUS_META = {
  PENDING: { label: 'Chưa thanh toán', shortLabel: 'Chưa trả', className: 'badge-pending' },
  PAID: { label: 'Chờ xác nhận', shortLabel: 'Đã chuyển', className: 'badge-paid' },
  CONFIRMED: { label: 'Đã xác nhận', shortLabel: 'Đã xong', className: 'badge-confirmed' },
};

export function formatCurrencyVnd(amount) {
  const num = Number(amount || 0);
  if (!Number.isFinite(num)) return '0đ';
  return `${Math.round(num).toLocaleString('vi-VN')}đ`;
}

export function formatCompactVnd(amount) {
  const num = Math.round(Number(amount || 0));
  if (!Number.isFinite(num)) return '0đ';
  if (Math.abs(num) >= 1_000_000) {
    const millions = (num / 1_000_000).toFixed(num % 1_000_000 === 0 ? 0 : 1).replace('.', ',');
    return `${millions}tr`;
  }
  return `${num.toLocaleString('vi-VN')}đ`;
}

export function getDateParts(dateValue) {
  if (!dateValue) {
    return { day: '--', month: 'THG --', full: '' };
  }
  const dateObj = new Date(dateValue);
  if (Number.isNaN(dateObj.getTime())) {
    return { day: '--', month: 'THG --', full: '' };
  }
  return {
    day: String(dateObj.getDate()).padStart(2, '0'),
    month: `THG ${dateObj.getMonth() + 1}`,
    full: dateObj.toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }),
  };
}

export function formatDateTimeShort(dateValue) {
  if (!dateValue) return '';
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function matchesStatusFilter(status, filter) {
  if (!filter || filter === 'ALL') return true;
  if (filter === 'OPEN') return status === 'PENDING' || status === 'PAID';
  return status === filter;
}

export function filterMyPayments(payments = [], filter = 'ALL') {
  return payments.filter((item) => matchesStatusFilter(item.status, filter));
}

export function filterManageMembers(members = [], { statusFilter = 'OPEN', search = '' } = {}) {
  const query = String(search || '').trim().toLowerCase();
  return members
    .map((member) => {
      const userHaystack = `${member.user?.displayName || ''} ${member.user?.username || ''} ${member.user?.phone || ''}`.toLowerCase();
      const userMatched = !query || userHaystack.includes(query);

      const filteredPayments = (member.payments || []).filter((p) => {
        if (!matchesStatusFilter(p.status, statusFilter)) return false;
        if (!query || userMatched) return true;
        const sessionHaystack = `${p.session?.title || ''} ${p.session?.location || ''}`.toLowerCase();
        return sessionHaystack.includes(query);
      });

      if (filteredPayments.length === 0) return null;
      return {
        ...member,
        visiblePayments: filteredPayments,
      };
    })
    .filter(Boolean);
}

export function filterManageSessions(sessions = [], { statusFilter = 'OPEN', search = '' } = {}) {
  const query = String(search || '').trim().toLowerCase();
  return sessions
    .map((session) => {
      const sessionHaystack = `${session.title || ''} ${session.location || ''} ${session.payer?.displayName || ''}`.toLowerCase();
      const sessionMatched = !query || sessionHaystack.includes(query);

      const visiblePayments = (session.payments || []).filter((p) => {
        if (!matchesStatusFilter(p.status, statusFilter)) return false;
        if (!query || sessionMatched) return true;
        const memberHaystack = `${p.user?.displayName || ''} ${p.user?.username || ''} ${p.user?.phone || ''}`.toLowerCase();
        return memberHaystack.includes(query);
      });

      const visibleGuests = (session.guests || []).filter((g) => {
        const guestStatus = g.isPaid ? 'CONFIRMED' : 'PENDING';
        if (!matchesStatusFilter(guestStatus, statusFilter)) return false;
        if (!query || sessionMatched) return true;
        const guestHaystack = `${g.name || ''} ${g.phone || ''}`.toLowerCase();
        return guestHaystack.includes(query);
      });

      if (visiblePayments.length === 0 && visibleGuests.length === 0) return null;
      return {
        ...session,
        visiblePayments,
        visibleGuests,
      };
    })
    .filter(Boolean);
}

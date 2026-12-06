function isApprovedMember(user) {
  return Boolean(user && user.membershipStatus === 'APPROVED' && user.role !== 'GUEST');
}

function accountAccessError(user) {
  if (user.membershipStatus === 'REJECTED') {
    return {
      code: 'MEMBERSHIP_REJECTED',
      error: 'Yêu cầu tham gia CLB đã bị từ chối. Vui lòng liên hệ admin.',
    };
  }
  return null;
}

function membershipAccessError(user) {
  if (isApprovedMember(user)) return null;
  const rejected = accountAccessError(user);
  if (rejected) return rejected;
  return {
    code: 'MEMBERSHIP_PENDING',
    error:
      'Tài khoản đang ở vai trò Khách (chờ admin duyệt). Bạn chỉ có thể xem dữ liệu cho đến khi được chấp thuận vào CLB.',
  };
}

module.exports = { isApprovedMember, accountAccessError, membershipAccessError };

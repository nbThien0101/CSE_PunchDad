const API_BASE = import.meta.env.VITE_API_URL || '/api';

let inFlightRefreshPromise = null;

/**
 * Base fetch wrapper with auth token
 */
const fetchWithAuth = async (url, options = {}) => {
  const token = localStorage.getItem('accessToken');

  const config = {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
      ...options.headers,
    },
  };

  const response = await fetch(`${API_BASE}${url}`, config);

  // Token expired → try refresh
  if (response.status === 401) {
    const refreshStatus = await refreshAccessToken();
    if (refreshStatus === 'refreshed') {
      config.headers.Authorization = `Bearer ${localStorage.getItem('accessToken')}`;
      return fetch(`${API_BASE}${url}`, config);
    }
    // Only wipe stored session on definitive auth rejection (401/403),
    // never on transient 5xx/429/network errors while Render is waking up.
    if (refreshStatus === 'unauthorized') {
      localStorage.removeItem('accessToken');
      localStorage.removeItem('refreshToken');
      if (url !== '/auth/me') {
        window.location.href = '/login';
      }
      return response;
    }
    return new Response(
      JSON.stringify({
        error: 'Máy chủ đang tạm bận hoặc khởi động lại. Vui lòng thử lại sau giây lát.',
        statusCode: 503,
      }),
      { status: 503, headers: { 'Content-Type': 'application/json' } }
    );
  }

  return response;
};

/**
 * Optional-auth fetch wrapper for public read-only endpoints.
 * Attaches bearer token if present; falls back to anonymous read without redirecting on 401.
 */
const fetchPublicOrAuth = async (url, options = {}) => {
  const token = localStorage.getItem('accessToken');
  const buildConfig = (authToken) => ({
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(authToken && { Authorization: `Bearer ${authToken}` }),
      ...options.headers,
    },
  });

  const response = await fetch(`${API_BASE}${url}`, buildConfig(token));

  if (response.status === 401 && token) {
    const refreshStatus = await refreshAccessToken();
    if (refreshStatus === 'refreshed') {
      return fetch(`${API_BASE}${url}`, buildConfig(localStorage.getItem('accessToken')));
    }
    if (refreshStatus === 'unauthorized') {
      localStorage.removeItem('accessToken');
      localStorage.removeItem('refreshToken');
    }
    return fetch(`${API_BASE}${url}`, buildConfig(null));
  }

  return response;
};

const refreshAccessToken = async () => {
  const refreshToken = localStorage.getItem('refreshToken');
  if (!refreshToken) return 'unauthorized';

  // Deduplicate concurrent refresh calls when multiple components hit 401 at once
  if (inFlightRefreshPromise) {
    return inFlightRefreshPromise;
  }

  inFlightRefreshPromise = (async () => {
    try {
      const response = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });

      if (response.status === 401 || response.status === 403 || response.status === 400) {
        return 'unauthorized';
      }
      if (!response.ok) {
        return 'transient_error';
      }

      const data = await response.json();
      if (!data?.accessToken || !data?.refreshToken) {
        return 'transient_error';
      }
      localStorage.setItem('accessToken', data.accessToken);
      localStorage.setItem('refreshToken', data.refreshToken);
      return 'refreshed';
    } catch {
      return 'transient_error';
    } finally {
      inFlightRefreshPromise = null;
    }
  })();

  return inFlightRefreshPromise;
};

const parseJsonResponse = async (res) => {
  const text = await res.text();
  if (!text) {
    return {
      success: false,
      statusCode: res.status,
      message: res.ok ? '' : 'Không thể kết nối máy chủ API. Vui lòng kiểm tra server backend.',
    };
  }
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.statusCode === undefined) {
      parsed.statusCode = res.status;
    }
    return parsed;
  } catch {
    return {
      success: false,
      statusCode: res.status,
      message: 'Phản hồi từ máy chủ không hợp lệ.',
    };
  }
};

// ==========================================
// Auth API
// ==========================================
export const authAPI = {
  register: async (data) => {
    const res = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return parseJsonResponse(res);
  },

  login: async (data) => {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return parseJsonResponse(res);
  },

  getMe: async () => {
    const res = await fetchWithAuth('/auth/me');
    return parseJsonResponse(res);
  },

  sendOTP: async (payload) => {
    const body = typeof payload === 'string' ? { email: payload } : payload;
    const res = await fetch(`${API_BASE}/auth/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return parseJsonResponse(res);
  },

  verifyOTP: async (email, otp) => {
    const res = await fetch(`${API_BASE}/auth/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, otp }),
    });
    return parseJsonResponse(res);
  },

  forgotPasswordSendOTP: async (emailOrUsername) => {
    const res = await fetch(`${API_BASE}/auth/forgot-password/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emailOrUsername }),
    });
    return parseJsonResponse(res);
  },

  forgotPasswordVerifyOTP: async (email, otp) => {
    const res = await fetch(`${API_BASE}/auth/forgot-password/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, otp }),
    });
    return parseJsonResponse(res);
  },

  resetPassword: async (data) => {
    const res = await fetch(`${API_BASE}/auth/forgot-password/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return parseJsonResponse(res);
  },
};

// ==========================================
// Sessions API
// ==========================================
export const sessionsAPI = {
  addTimeSlot: async (id, data) => {
    const res = await fetchWithAuth(`/sessions/${id}/time-slots`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return res.json();
  },
  getAll: async (status) => {
    const query = status ? `?status=${status}` : '';
    const res = await fetchPublicOrAuth(`/sessions${query}`);
    return parseJsonResponse(res);
  },

  getById: async (id) => {
    const res = await fetchPublicOrAuth(`/sessions/${id}`);
    return parseJsonResponse(res);
  },

  create: async (data) => {
    const res = await fetchWithAuth('/sessions', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return res.json();
  },

  update: async (id, data) => {
    const res = await fetchWithAuth(`/sessions/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    return res.json();
  },

  delete: async (id, cancellationNote) => {
    const res = await fetchWithAuth(`/sessions/${id}`, {
      method: 'DELETE',
      body: JSON.stringify({ cancellationNote }),
    });
    return res.json();
  },

  forceDelete: async (id) => {
    const res = await fetchWithAuth(`/sessions/${id}/force`, {
      method: 'DELETE',
    });
    return res.json();
  },

  getTeamSuggestions: async (id, useAttendedOnly = false) => {
    const res = await fetchWithAuth(`/sessions/${id}/teams/suggestions?useAttendedOnly=${useAttendedOnly}`);
    return res.json();
  },

  generateTeams: async (id, data) => {
    const res = await fetchWithAuth(`/sessions/${id}/teams/generate`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return res.json();
  },

  saveTeams: async (id, teams) => {
    const res = await fetchWithAuth(`/sessions/${id}/teams`, {
      method: 'PUT',
      body: JSON.stringify({ teams }),
    });
    return res.json();
  },

  deleteTeams: async (id) => {
    const res = await fetchWithAuth(`/sessions/${id}/teams`, {
      method: 'DELETE',
    });
    return res.json();
  },
};

// ==========================================
// Votes API
// ==========================================
export const votesAPI = {
  cast: async (data) => {
    const res = await fetchWithAuth('/votes', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return res.json();
  },

  update: async (id, data) => {
    const res = await fetchWithAuth(`/votes/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    return res.json();
  },

  getBySession: async (sessionId) => {
    const res = await fetchPublicOrAuth(`/votes/session/${sessionId}`);
    return parseJsonResponse(res);
  },

  adminAdjust: async ({ sessionId, userId, status, reason, timeSlotIds = [] }) => {
    const res = await fetchWithAuth('/votes/admin/adjust', {
      method: 'POST',
      body: JSON.stringify({ sessionId, userId, status, reason, timeSlotIds }),
    });
    return res.json();
  },
};

// ==========================================
// Payments API
// ==========================================
export const paymentsAPI = {
  getMySummary: async () => {
    const res = await fetchWithAuth('/payments/my-summary');
    return parseJsonResponse(res);
  },

  getDashboard: async (scope = 'all') => {
    const query = scope ? `?scope=${encodeURIComponent(scope)}` : '';
    const res = await fetchWithAuth(`/payments/dashboard${query}`);
    return parseJsonResponse(res);
  },

  remind: async (payload = {}) => {
    const res = await fetchWithAuth('/payments/remind', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJsonResponse(res);
  },

  syncPayOS: async (scope = 'my') => {
    const res = await fetchWithAuth('/payments/sync-payos', {
      method: 'POST',
      body: JSON.stringify({ scope }),
    });
    return parseJsonResponse(res);
  },

  getBySession: async (sessionId) => {
    const res = await fetchWithAuth(`/payments/session/${sessionId}`);
    return res.json();
  },

  markAsPaid: async (id) => {
    const res = await fetchWithAuth(`/payments/${id}/mark-paid`, {
      method: 'PUT',
    });
    return res.json();
  },

  confirm: async (id) => {
    const res = await fetchWithAuth(`/payments/${id}/confirm`, {
      method: 'PUT',
    });
    return res.json();
  },

  createPayOSLink: async (id) => {
    const res = await fetchWithAuth(`/payments/${id}/payos-link`, {
      method: 'POST',
    });
    return res.json();
  },

  getPayOSStatus: async (id) => {
    const res = await fetchWithAuth(`/payments/${id}/payos-status`);
    return res.json();
  },
};

// ==========================================
// Attendance & Matchday API
// ==========================================
export const attendanceAPI = {
  getDashboard: async (sessionId) => {
    const res = await fetchWithAuth(`/sessions/${sessionId}/attendance`);
    return res.json();
  },

  toggleLockVote: async (sessionId, isLocked) => {
    const res = await fetchWithAuth(`/sessions/${sessionId}/lock-vote`, {
      method: 'POST',
      body: JSON.stringify(isLocked !== undefined ? { isLocked } : {}),
    });
    return res.json();
  },

  checkIn: async (sessionId, userId, isCheckedIn, checkInNote) => {
    const res = await fetchWithAuth(`/sessions/${sessionId}/attendance`, {
      method: 'POST',
      body: JSON.stringify({ userId, isCheckedIn, checkInNote }),
    });
    return res.json();
  },

  bulkCheckIn: async (sessionId, isCheckedIn) => {
    const res = await fetchWithAuth(`/sessions/${sessionId}/attendance/bulk`, {
      method: 'POST',
      body: JSON.stringify({ isCheckedIn }),
    });
    return res.json();
  },

  addGuest: async (sessionId, guestData) => {
    const res = await fetchWithAuth(`/sessions/${sessionId}/guests`, {
      method: 'POST',
      body: JSON.stringify(guestData),
    });
    return res.json();
  },

  updateGuest: async (sessionId, guestId, guestData) => {
    const res = await fetchWithAuth(`/sessions/${sessionId}/guests/${guestId}`, {
      method: 'PUT',
      body: JSON.stringify(guestData),
    });
    return res.json();
  },

  deleteGuest: async (sessionId, guestId) => {
    const res = await fetchWithAuth(`/sessions/${sessionId}/guests/${guestId}`, {
      method: 'DELETE',
    });
    return res.json();
  },

  recalculatePayments: async (sessionId) => {
    const res = await fetchWithAuth(`/sessions/${sessionId}/recalculate-payments`, {
      method: 'POST',
    });
    return res.json();
  },
};

// ==========================================
// Users API
// ==========================================
export const usersAPI = {
  getMembershipRequests: async () => {
    const res = await fetchWithAuth('/users/membership-requests');
    return res.json();
  },

  getMembershipRequestCount: async () => {
    const res = await fetchWithAuth('/users/membership-requests/count');
    return res.json();
  },

  reviewMembershipRequest: async (userId, decision) => {
    const res = await fetchWithAuth(`/users/membership-requests/${userId}`, {
      method: 'PUT',
      body: JSON.stringify({ decision }),
    });
    return res.json();
  },

  getMembers: async () => {
    const res = await fetchPublicOrAuth('/users/members');
    return parseJsonResponse(res);
  },

  exportMembersExcel: async () => {
    const token = localStorage.getItem('accessToken');
    const res = await fetch(`${API_BASE}/users/export-excel`, {
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
      },
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Xuất file Excel thất bại');
    }

    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;

    const disposition = res.headers.get('content-disposition');
    let filename = 'Danh_sach_thanh_vien_CSE.xlsx';
    if (disposition) {
      const filenameMatch = disposition.match(/filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/);
      if (filenameMatch && filenameMatch[1]) {
        filename = filenameMatch[1].replace(/['"]/g, '');
      }
    }
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
    return { success: true, filename };
  },

  updateTier: async (userId, tier) => {
    const res = await fetchWithAuth(`/users/${userId}/tier`, {
      method: 'PUT',
      body: JSON.stringify({ tier }),
    });
    return res.json();
  },

  updateGoalkeeper: async (userId, isGoalkeeper) => {
    const res = await fetchWithAuth(`/users/${userId}/goalkeeper`, {
      method: 'PUT',
      body: JSON.stringify({ isGoalkeeper }),
    });
    return res.json();
  },

  deleteMember: async (userId) => {
    const res = await fetchWithAuth(`/users/${userId}`, {
      method: 'DELETE',
    });
    return res.json();
  },

  updateProfile: async (data) => {
    const res = await fetchWithAuth('/users/profile', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    return res.json();
  },

  changePassword: async ({ currentPassword, newPassword }) => {
    const res = await fetchWithAuth('/users/change-password', {
      method: 'PUT',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    return res.json();
  },

  uploadQRCode: async (qrCodeImage) => {
    const res = await fetchWithAuth('/users/qr-code', {
      method: 'PUT',
      body: JSON.stringify({ qrCodeImage }),
    });
    return res.json();
  },

  getQRCode: async (userId) => {
    const res = await fetchWithAuth(`/users/${userId}/qr-code`);
    return res.json();
  },

  deleteQRCode: async () => {
    const res = await fetchWithAuth('/users/qr-code', {
      method: 'DELETE',
    });
    return res.json();
  },

  uploadAvatar: async (avatar) => {
    const res = await fetchWithAuth('/users/avatar', {
      method: 'PUT',
      body: JSON.stringify({ avatar }),
    });
    return res.json();
  },

  deleteAvatar: async () => {
    const res = await fetchWithAuth('/users/avatar', {
      method: 'DELETE',
    });
    return res.json();
  },
};

// ==========================================
// Feedback API
// ==========================================
export const feedbackAPI = {
  create: async (data) => {
    const res = await fetchWithAuth('/feedback', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return res.json();
  },

  getAll: async ({ status = '', category = '' } = {}) => {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (category) params.set('category', category);
    const query = params.toString();
    const res = await fetchWithAuth(`/feedback${query ? `?${query}` : ''}`);
    return res.json();
  },

  update: async (id, data) => {
    const res = await fetchWithAuth(`/feedback/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    return res.json();
  },
};

// ==========================================
// Notifications & Push API
// ==========================================
export const notificationsAPI = {
  getConfig: async () => {
    const res = await fetch(`${API_BASE}/notifications/config`);
    return res.json();
  },

  getSubscriptions: async () => {
    const res = await fetchWithAuth('/notifications/subscriptions');
    return res.json();
  },

  registerSubscription: async (payload) => {
    const res = await fetchWithAuth('/notifications/subscriptions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.json();
  },

  unregisterSubscription: async (payload) => {
    const res = await fetchWithAuth('/notifications/subscriptions', {
      method: 'DELETE',
      body: JSON.stringify(payload),
    });
    return res.json();
  },

  unregisterSubscriptionWithToken: async (payload, accessToken) => {
    if (!accessToken) return { deletedCount: 0 };
    const res = await fetch(`${API_BASE}/notifications/subscriptions`, {
      method: 'DELETE',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
    });
    return res.json().catch(() => ({}));
  },

  deleteSubscriptionById: async (id) => {
    const res = await fetchWithAuth(`/notifications/subscriptions/${id}`, {
      method: 'DELETE',
    });
    return res.json();
  },

  sendTest: async (payload = {}) => {
    const res = await fetchWithAuth('/notifications/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.json();
  },

  sendAdminBroadcast: async (payload) => {
    const res = await fetchWithAuth('/notifications/send', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.json();
  },

  list: async ({ page = 1, limit = 20, unreadOnly = false } = {}) => {
    const params = new URLSearchParams({
      page: String(page),
      limit: String(limit),
    });
    if (unreadOnly) params.set('unreadOnly', 'true');
    const res = await fetchWithAuth(`/notifications?${params.toString()}`);
    return res.json();
  },

  getUnreadCount: async () => {
    const res = await fetchWithAuth('/notifications/unread-count');
    return res.json();
  },

  markAsRead: async (id) => {
    const res = await fetchWithAuth(`/notifications/${id}/read`, {
      method: 'PUT',
    });
    return res.json();
  },

  markAllAsRead: async () => {
    const res = await fetchWithAuth('/notifications/read-all', {
      method: 'PUT',
    });
    return res.json();
  },

  deleteNotification: async (id) => {
    const res = await fetchWithAuth(`/notifications/${id}`, {
      method: 'DELETE',
    });
    return res.json();
  },
};

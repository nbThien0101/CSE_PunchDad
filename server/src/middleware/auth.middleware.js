const { verifyToken } = require('../services/token.service');
const { PrismaClient } = require('@prisma/client');
const { accountAccessError, membershipAccessError } = require('../utils/membership');

const prisma = new PrismaClient();

const USER_AUTH_SELECT = {
  id: true,
  authVersion: true,
  username: true,
  email: true,
  displayName: true,
  role: true,
  membershipStatus: true,
  tier: true,
  isGoalkeeper: true,
  phone: true,
  bankInfo: true,
  avatar: true,
};

/**
 * Verifies the Bearer access token and loads the user record.
 * Returns `{ user }` on success, or `{ status, payload }` on failure.
 */
async function resolveAuthenticatedUser(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { status: 401, payload: { error: 'Access token required' } };
  }

  try {
    const token = authHeader.split(' ')[1];
    const decoded = verifyToken(token, 'access');

    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: USER_AUTH_SELECT,
    });

    if (!user || user.authVersion !== decoded.authVersion) {
      return {
        status: 401,
        payload: { error: 'Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.' },
      };
    }

    return { user };
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return { status: 401, payload: { error: 'Token expired' } };
    }
    return { status: 401, payload: { error: 'Invalid token' } };
  }
}

/**
 * Middleware xác thực JWT token cho thành viên chính thức (APPROVED, không phải GUEST).
 * Dùng cho các thao tác ghi dữ liệu, thanh toán, thông báo, điểm danh...
 */
const authenticate = async (req, res, next) => {
  try {
    const resolved = await resolveAuthenticatedUser(req);
    if (!resolved.user) {
      return res.status(resolved.status).json(resolved.payload);
    }

    const accessError = membershipAccessError(resolved.user);
    if (accessError) return res.status(403).json(accessError);

    const { authVersion, ...publicUser } = resolved.user;
    req.user = publicUser;
    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Middleware xác thực tài khoản đang đăng nhập (bao gồm GUEST/PENDING và MEMBER/ADMIN APPROVED).
 * Chỉ chặn tài khoản bị từ chối (REJECTED).
 */
const authenticateAccount = async (req, res, next) => {
  try {
    const resolved = await resolveAuthenticatedUser(req);
    if (!resolved.user) {
      return res.status(resolved.status).json(resolved.payload);
    }

    const accessError = accountAccessError(resolved.user);
    if (accessError) return res.status(403).json(accessError);

    const { authVersion, ...publicUser } = resolved.user;
    req.user = publicUser;
    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Middleware xác thực tùy chọn cho các API công khai (chế độ Khách).
 * - Không có Authorization header -> `req.user = null`, cho phép xem chỉ đọc.
 * - Có Authorization header -> xác thực như `authenticateAccount` để giữ 401/refresh và chặn REJECTED.
 */
const optionalAuthenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      req.user = null;
      return next();
    }

    const resolved = await resolveAuthenticatedUser(req);
    if (!resolved.user) {
      return res.status(resolved.status).json(resolved.payload);
    }

    const accessError = accountAccessError(resolved.user);
    if (accessError) return res.status(403).json(accessError);

    const { authVersion, ...publicUser } = resolved.user;
    req.user = publicUser;
    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Middleware kiểm tra quyền Admin.
 * Phải dùng sau middleware authenticate.
 */
const requireAdmin = (req, res, next) => {
  if (
    req.user?.role !== 'ADMIN' ||
    req.user?.membershipStatus === 'PENDING' ||
    req.user?.membershipStatus === 'REJECTED'
  ) {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
};

/**
 * Middleware kiểm tra quyền Admin hoặc chính user đó.
 */
const requireAdminOrSelf = (req, res, next) => {
  const targetUserId = req.params.userId;
  if (req.user?.role !== 'ADMIN' && req.user?.id !== targetUserId) {
    return res.status(403).json({ error: 'Unauthorized' });
  }
  next();
};

module.exports = {
  authenticate,
  authenticateAccount,
  optionalAuthenticate,
  requireAdmin,
  requireAdminOrSelf,
};

const rateLimit = require('express-rate-limit');
const { ipKeyGenerator } = rateLimit;
const slowDown = require('express-slow-down');

/**
 * Resolve real client IP behind Cloudflare + Render multi-hop reverse proxies.
 * Cloudflare overwrites CF-Connecting-IP / True-Client-IP with the verified edge client IP,
 * avoiding Render's variable internal proxy hop count in X-Forwarded-For.
 */
const resolveClientIpKey = (req) => {
  const cfIp = req.headers?.['cf-connecting-ip'] || req.headers?.['true-client-ip'];
  const rawIp = (typeof cfIp === 'string' && cfIp.trim())
    ? cfIp.split(',')[0].trim()
    : (req.ip || req.socket?.remoteAddress || '127.0.0.1');
  return ipKeyGenerator(rawIp);
};

/**
 * Custom response handler for rate limit exceeded
 */
const createLimitHandler = (message, windowMinutes) => (req, res) => {
  res.status(429).json({
    error: message || `Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau ${windowMinutes} phút.`,
    retryAfterMinutes: windowMinutes,
    statusCode: 429,
  });
};

/**
 * 1. Global API Rate Limiter
 * Áp dụng cho toàn bộ API routes:
 * 200 requests / 15 phút trên mỗi IP
 */
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 400,
  keyGenerator: resolveClientIpKey,
  standardHeaders: true, // Return standard RateLimit-* headers
  legacyHeaders: false, // Disable X-RateLimit-* headers
  skip: (req) => {
    // Không áp dụng cho health check endpoint
    return req.path === '/api/health' || req.path === '/health';
  },
  handler: createLimitHandler('Bạn đã vượt quá giới hạn yêu cầu cho phép (400 requests/15 phút). Vui lòng thử lại sau.', 15),
});

/**
 * 2. Speed Bump / Slow Down
 * Khi client gửi hơn 150 requests / 15 phút, bắt đầu làm chậm dần response
 * Mỗi request vượt ngưỡng sẽ bị delay thêm 200ms (tối đa 1.5 giây)
 * Giúp làm nản lòng botnet/scraper mà không làm gián đoạn người dùng thật
 */
const speedLimiter = slowDown({
  windowMs: 15 * 60 * 1000,
  delayAfter: 150,
  delayMs: (hits) => (hits - 150) * 200,
  maxDelayMs: 1500,
  keyGenerator: resolveClientIpKey,
  skip: (req) => req.path === '/api/health' || req.path === '/health',
});

/**
 * 3. Auth Rate Limiter (Login, Register, Verify OTP)
 * Chống brute-force mật khẩu và credential stuffing
 * Tối đa 25 requests / 15 phút trên mỗi IP
 */
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  keyGenerator: resolveClientIpKey,
  standardHeaders: true,
  legacyHeaders: false,
  handler: createLimitHandler('Quá nhiều yêu cầu đăng nhập/xác thực từ IP của bạn. Vui lòng đợi 15 phút trước khi thử lại.', 15),
});

/**
 * 3b. Refresh Token Rate Limiter
 * Tách riêng khỏi authLimiter để tránh chặn nhầm phiên làm việc khi nhiều thành viên
 * dùng chung mạng Wi-Fi / NAT và tự động làm mới access token sau mỗi 15 phút
 */
const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  keyGenerator: resolveClientIpKey,
  standardHeaders: true,
  legacyHeaders: false,
  handler: createLimitHandler('Quá nhiều yêu cầu làm mới phiên đăng nhập. Vui lòng thử lại sau ít phút.', 15),
});

/**
 * 4. OTP Request Limiter (Gửi mã OTP qua Email)
 * Cực kỳ quan trọng để bảo vệ quota email Brevo và tránh spam hộp thư
 * Tối đa 5 lần yêu cầu gửi mã OTP / 15 phút trên mỗi IP
 */
const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyGenerator: resolveClientIpKey,
  standardHeaders: true,
  legacyHeaders: false,
  handler: createLimitHandler('Bạn đã yêu cầu gửi mã OTP quá nhiều lần. Để bảo mật hệ thống, vui lòng thử lại sau 15 phút.', 15),
});

/**
 * 5. Compute Limiter (Thuật toán CPU-intensive: Chia đội hình)
 * Tối đa 20 lần tính toán / 1 phút trên mỗi IP
 */
const computeLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 20,
  keyGenerator: resolveClientIpKey,
  standardHeaders: true,
  legacyHeaders: false,
  handler: createLimitHandler('Thao tác tính toán chia đội hình đang được gọi quá nhanh. Vui lòng đợi 1 phút.', 1),
});

/**
 * 6. Push Test Limiter
 * Ngăn spam gửi test push notification liên tục
 * Tối đa 20 lần / 15 phút trên mỗi IP
 */
const pushTestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  keyGenerator: resolveClientIpKey,
  standardHeaders: true,
  legacyHeaders: false,
  handler: createLimitHandler('Bạn đã gửi quá nhiều thông báo thử nghiệm. Vui lòng thử lại sau 15 phút.', 15),
});

module.exports = {
  resolveClientIpKey,
  globalLimiter,
  speedLimiter,
  authLimiter,
  refreshLimiter,
  otpLimiter,
  computeLimiter,
  pushTestLimiter,
};

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const hpp = require('hpp');
require('dotenv').config();
require('./services/token.service').assertJwtConfiguration();
const prisma = require('./lib/prisma');

const authRoutes = require('./routes/auth.routes');
const sessionRoutes = require('./routes/session.routes');
const voteRoutes = require('./routes/vote.routes');
const paymentRoutes = require('./routes/payment.routes');
const userRoutes = require('./routes/user.routes');
const feedbackRoutes = require('./routes/feedback.routes');
const notificationRoutes = require('./routes/notification.routes');
const { errorHandler } = require('./middleware/error.middleware');
const { globalLimiter, speedLimiter } = require('./middleware/security.middleware');

const app = express();
const PORT = process.env.PORT || 5001;

// Hỗ trợ serialize BigInt sang Number khi trả JSON về client
BigInt.prototype.toJSON = function () {
  return Number(this);
};

// ==========================================
// Proxy & Security Configurations
// ==========================================
// Render chạy sau 2 lớp Reverse Proxy (Cloudflare Edge -> Render Load Balancer -> Express).
// Chỉ tin 1 hop sẽ khiến req.ip thành IP node Cloudflare, làm các user dùng chung bucket rate-limit.
const parsedTrustProxyHops = Number.parseInt(process.env.TRUST_PROXY_HOPS || '', 10);
const trustProxyHops = Number.isInteger(parsedTrustProxyHops) && parsedTrustProxyHops >= 0
  ? parsedTrustProxyHops
  : (process.env.NODE_ENV === 'production' ? 2 : 1);
app.set('trust proxy', trustProxyHops);

// HTTP Security Headers (OWASP standards: chống XSS, MIME sniffing, Clickjacking, v.v.)
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: {
    directives: {
      ...helmet.contentSecurityPolicy.getDefaultDirectives(),
      'script-src': ["'self'", "'unsafe-inline'"],
      'style-src': ["'self'", "'unsafe-inline'"],
      'img-src': ["'self'", 'data:', 'https://validator.swagger.io'],
    },
  },
}));

// Chống tấn công HTTP Parameter Pollution (HPP)
app.use(hpp());

// ==========================================
// CORS & Body Parsing (Giới hạn Payload tránh DoS bộ nhớ)
// ==========================================
app.use(cors({
  origin: function (origin, callback) {
    const allowedOrigins = [
      ...(process.env.CLIENT_URL || 'http://localhost:5173').split(','),
      ...(process.env.MOBILE_CLIENT_URL || '').split(','),
    ]
      .map(s => s.trim())
      .filter(Boolean);
    const mobileAppOrigins = new Set([
      'capacitor://localhost',
      'ionic://localhost',
      'http://localhost',
      'https://localhost',
    ]);
    // Allow requests with no origin (native mobile apps, curl, etc.)
    if (!origin) return callback(null, true);
    // Allow hybrid mobile APK WebViews (Capacitor/Ionic)
    if (mobileAppOrigins.has(origin)) {
      return callback(null, true);
    }
    // In dev mode, allow any localhost/127.0.0.1 origin (Vite/Expo/PWA dev servers may pick different ports)
    if (process.env.NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
      return callback(null, true);
    }
    if (allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      const corsError = new Error('Not allowed by CORS');
      corsError.statusCode = 403;
      callback(corsError);
    }
  },
  credentials: true,
}));

// Giới hạn kích thước payload request (tối đa 3MB cho avatar/base64, ngăn chặn DoS cạn kiệt RAM)
app.use(express.json({ limit: '3mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// ==========================================
// Rate Limiting & Speed Bump (Chống DoS / Scraper Flood)
// ==========================================
// Làm chậm dần response khi request dồn dập (Speed Bumps)
app.use(speedLimiter);

// Giới hạn tần suất request chung cho toàn bộ /api
app.use('/api', globalLimiter);

// ==========================================
// Swagger Documentation
// ==========================================
const swaggerUi = require('swagger-ui-express');
const swaggerDoc = require('./docs/swaggerDoc');

app.get(['/swagger.json', '/api-docs/swagger.json'], (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.send(swaggerDoc);
});

app.use(
  '/api-docs',
  swaggerUi.serve,
  swaggerUi.setup(swaggerDoc, {
    customSiteTitle: 'CSE HitDad - API Documentation',
    customCss: '.swagger-ui .topbar { display: none }',
    swaggerOptions: {
      persistAuthorization: true,
      displayRequestDuration: true,
      filter: true,
    },
  })
);

// ==========================================
// Routes
// ==========================================
app.get('/api/health', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
  });
});

// PayOS Webhook aliases (hỗ trợ nhiều format URL khi cấu hình trên PayOS Dashboard)
const { handlePayOSWebhook } = require('./controllers/payment.controller');
app.post('/payos-webhook', handlePayOSWebhook);
app.post('/api/payos-webhook', handlePayOSWebhook);

app.use('/api/auth', authRoutes);
app.use('/api/sessions', sessionRoutes);
app.use('/api/votes', voteRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/users', userRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/notifications', notificationRoutes);

// ==========================================
// Error Handling
// ==========================================
app.use(errorHandler);

// ==========================================
// Start Server & Slowloris Protection
// ==========================================
const server = app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
  console.log(`📖 Swagger API Docs: http://localhost:${PORT}/api-docs`);
  console.log(`🛡️  DoS/DDoS Protection active: Helmet, HPP, RateLimiters & SpeedBumps`);
  console.log(`📊 Health check: http://localhost:${PORT}/api/health`);
});

// Render load balancer giữ keep-alive dài hơn mặc định 5s của Node.js.
// Đặt keepAliveTimeout = 120s và headersTimeout = 125s theo khuyến nghị chính thức của Render
// để tránh lỗi 502 Bad Gateway ngẫu nhiên do đóng socket sớm, đồng thời giữ requestTimeout chống Slowloris.
server.keepAliveTimeout = 120000;
server.headersTimeout = 125000;
server.requestTimeout = 30000;

let isShuttingDown = false;
const gracefulShutdown = async (signal) => {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`🛑 Received ${signal}. Closing HTTP server and Prisma connection...`);

  const forceExitTimer = setTimeout(() => {
    console.error('⚠️ Graceful shutdown timed out after 10s; forcing exit.');
    process.exit(1);
  }, 10000);
  forceExitTimer.unref();

  server.close(async () => {
    try {
      await prisma.$disconnect();
    } catch (err) {
      console.error('⚠️ Error disconnecting Prisma:', err.message);
    }
    clearTimeout(forceExitTimer);
    process.exit(0);
  });
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  console.error('❌ Unhandled Promise Rejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('❌ Uncaught Exception:', err);
  gracefulShutdown('uncaughtException');
});

module.exports = app;

const router = require('express').Router();
const {
  getMyPaymentSummary,
  getPaymentDashboard,
  remindUnpaidPayments,
  syncPayOSPayments,
  getSessionPayments,
  markAsPaid,
  confirmPayment,
  createPayOSLink,
  handlePayOSWebhook,
  checkPayOSStatus,
  confirmPayOSWebhook,
} = require('../controllers/payment.controller');
const { authenticate } = require('../middleware/auth.middleware');

// ==========================================
// Public Webhook Routes (Không yêu cầu JWT)
// PayOS Server gửi webhook xác thực qua Checksum
// ==========================================
router.post('/payos-webhook', handlePayOSWebhook);

// ==========================================
// Authenticated Payment Routes
// ==========================================
router.use(authenticate);

// Payment Dashboard & Overview Endpoints
router.get('/my-summary', getMyPaymentSummary);
router.get('/dashboard', getPaymentDashboard);
router.post('/remind', remindUnpaidPayments);
router.post('/sync-payos', syncPayOSPayments);

router.get('/session/:sessionId', getSessionPayments);
router.put('/:id/mark-paid', markAsPaid);
router.put('/:id/confirm', confirmPayment);

// PayOS Endpoints
router.post('/payos-confirm-webhook', confirmPayOSWebhook);
router.post('/:id/payos-link', createPayOSLink);
router.get('/:id/payos-status', checkPayOSStatus);

module.exports = router;

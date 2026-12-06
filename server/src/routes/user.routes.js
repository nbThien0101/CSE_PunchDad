const router = require('express').Router();
const { getAllMembers, exportMembersExcel, updateUserTier, updateUserGoalkeeper, deleteMember, updateProfile, uploadQRCode, getQRCode, deleteQRCode, uploadAvatar, deleteAvatar, changePassword } = require('../controllers/user.controller');
const { authenticate, optionalAuthenticate, requireAdmin } = require('../middleware/auth.middleware');
const { getMembershipRequests, getMembershipRequestCount, reviewMembershipRequest } = require('../controllers/user.controller');

// Public read-only roster (supports anonymous & GUEST users; hides private contact fields)
router.get('/members', optionalAuthenticate, getAllMembers);

// Tất cả routes bên dưới đều yêu cầu thành viên chính thức (APPROVED)
router.use(authenticate);

router.get('/export-excel', requireAdmin, exportMembersExcel);
router.get('/membership-requests', requireAdmin, getMembershipRequests);
router.get('/membership-requests/count', requireAdmin, getMembershipRequestCount);
router.put('/membership-requests/:userId', requireAdmin, reviewMembershipRequest);
router.put('/:userId/tier', requireAdmin, updateUserTier);
router.put('/:userId/goalkeeper', requireAdmin, updateUserGoalkeeper);
router.put('/profile', updateProfile);
router.put('/change-password', changePassword);
router.put('/avatar', uploadAvatar);
router.delete('/avatar', deleteAvatar);
router.put('/qr-code', uploadQRCode);
router.get('/:id/qr-code', getQRCode);
router.delete('/qr-code', deleteQRCode);
router.delete('/:userId', requireAdmin, deleteMember);

module.exports = router;

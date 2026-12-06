const router = require('express').Router();
const { castVote, updateVote, getSessionVotes, adminAdjustVote } = require('../controllers/vote.controller');
const { authenticate, optionalAuthenticate, requireAdmin } = require('../middleware/auth.middleware');

router.get('/session/:sessionId', optionalAuthenticate, getSessionVotes);

router.use(authenticate);

router.post('/', castVote);
router.post('/admin/adjust', requireAdmin, adminAdjustVote);
router.put('/:id', updateVote);

module.exports = router;

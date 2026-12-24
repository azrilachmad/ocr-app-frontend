const express = require('express');
const router = express.Router();
const { authenticate, requireFeature } = require('../middleware/auth');
const chatController = require('../controllers/chatController');

// All chat routes require authentication + knowledgeBase feature enabled
router.use(authenticate, requireFeature('knowledgeBase'));

// Session endpoints
router.get('/sessions', chatController.getSessions);
router.post('/sessions', chatController.createSession);
router.delete('/sessions/:sessionId', chatController.deleteSession);

// Message endpoints
router.get('/sessions/:sessionId/messages', chatController.getSessionMessages);
router.post('/sessions/:sessionId/message', chatController.sendMessage);

module.exports = router;

import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate } from '../../middleware/auth.middleware.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  capabilitiesController,
  confirmActionController,
  createConversationController,
  deleteConversationController,
  getConversationController,
  healthController,
  listConversationsController,
  rejectActionController,
  sendMessageController,
  updateConversationController,
} from './ai.controller.js';

export function createAiRouter() {
  const router = Router();
  const isTest = process.env.NODE_ENV === 'test';

  const aiTurnLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: isTest ? 200 : 25,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        success: false,
        error: {
          code: 'AI_RATE_LIMIT_EXCEEDED',
          message: 'Too many AI requests. Please wait a moment before sending another message.',
        },
        ...(req.requestId ? { requestId: req.requestId } : {}),
      });
    },
  });

  router.get('/health', authenticate, asyncHandler(healthController));
  router.get('/capabilities', authenticate, asyncHandler(capabilitiesController));

  router.post('/conversations', authenticate, asyncHandler(createConversationController));
  router.get('/conversations', authenticate, asyncHandler(listConversationsController));
  router.get('/conversations/:conversationId', authenticate, asyncHandler(getConversationController));
  router.patch(
    '/conversations/:conversationId',
    authenticate,
    asyncHandler(updateConversationController)
  );
  router.delete(
    '/conversations/:conversationId',
    authenticate,
    asyncHandler(deleteConversationController)
  );

  router.post(
    '/conversations/:conversationId/messages',
    authenticate,
    aiTurnLimiter,
    asyncHandler(sendMessageController)
  );

  router.post('/actions/:actionId/confirm', authenticate, asyncHandler(confirmActionController));
  router.post('/actions/:actionId/reject', authenticate, asyncHandler(rejectActionController));

  return router;
}

import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.middleware.js';
import { validateRequest } from '../../middleware/validate.middleware.js';
import * as notificationController from './notification.controller.js';

const listValidation = {
  query: z
    .object({
      page: z.coerce.number().int().min(1).max(500).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(20),
      unreadOnly: z
        .enum(['true', 'false'])
        .optional()
        .transform((val) => val === 'true'),
    })
    .strict(),
};

const idParamValidation = {
  params: z
    .object({
      id: z
        .string()
        .trim()
        .regex(/^[a-fA-F0-9]{24}$/, 'Invalid notification identifier'),
    })
    .strict(),
};

export function createNotificationRouter() {
  const router = Router();
  router.use(authenticate);

  router.get('/', validateRequest(listValidation), notificationController.getMyNotifications);
  router.patch('/read-all', notificationController.markAllRead);
  router.patch('/:id/read', validateRequest(idParamValidation), notificationController.markRead);

  return router;
}

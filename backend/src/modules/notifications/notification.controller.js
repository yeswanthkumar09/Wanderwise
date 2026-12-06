import { asyncHandler } from '../../utils/asyncHandler.js';
import * as notificationService from './notification.service.js';

export const getMyNotifications = asyncHandler(async (req, res) => {
  const result = await notificationService.listUserNotifications({
    userId: req.user.id,
    page: req.query.page,
    limit: req.query.limit,
    unreadOnly: req.query.unreadOnly,
  });

  res.status(200).json({
    success: true,
    message: 'Notifications retrieved.',
    data: {
      items: result.items,
      unreadCount: result.unreadCount,
    },
    meta: result.meta,
  });
});

export const markRead = asyncHandler(async (req, res) => {
  const updated = await notificationService.markNotificationRead({
    userId: req.user.id,
    notificationId: req.params.id,
  });

  res.status(200).json({
    success: true,
    message: 'Notification marked as read.',
    data: updated,
  });
});

export const markAllRead = asyncHandler(async (req, res) => {
  const result = await notificationService.markAllNotificationsRead({
    userId: req.user.id,
  });

  res.status(200).json({
    success: true,
    message: 'All notifications marked as read.',
    data: result,
  });
});

import { sendMarketplaceEmail } from '../../services/email.service.js';
import { AppError } from '../../utils/AppError.js';
import { User } from '../users/user.model.js';
import { Notification } from './notification.model.js';

/**
 * Creates a user notification and dispatches a transactional email.
 * Uses dedupeKey to prevent duplicate notifications and duplicate emails on retries.
 */
export async function createNotification({
  userId,
  type,
  title,
  message,
  entityType = '',
  entityId = '',
  linkRoute = '',
  dedupeKey = undefined,
  sendEmail = true,
  emailSubject = null,
}) {
  if (dedupeKey) {
    const existing = await Notification.findOne({ dedupeKey }).lean();
    if (existing) {
      return existing;
    }
  }

  let notification;
  try {
    notification = await Notification.create({
      userId,
      type,
      title,
      message,
      entityType,
      entityId: String(entityId || ''),
      linkRoute,
      ...(dedupeKey ? { dedupeKey } : {}),
    });
  } catch (error) {
    // Handle concurrent duplicate key gracefully
    if (error?.code === 11000 && dedupeKey) {
      return Notification.findOne({ dedupeKey }).lean();
    }
    throw error;
  }

  if (sendEmail) {
    const user = await User.findById(userId).select('name email').lean();
    if (user?.email) {
      const emailRes = await sendMarketplaceEmail({
        to: user.email,
        name: user.name,
        subject: emailSubject || `Wanderwise: ${title}`,
        heading: title,
        message,
        linkRoute,
        notificationType: type,
      });
      if (emailRes.delivered) {
        notification.emailSent = true;
        await notification.save();
      }
    }
  }

  return notification.toObject();
}

export async function listUserNotifications({ userId, page = 1, limit = 20, unreadOnly = false }) {
  const filter = { userId };
  if (unreadOnly) {
    filter.readAt = null;
  }

  const skip = (page - 1) * limit;
  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ userId, readAt: null }),
  ]);

  return {
    items: items.map((n) => ({
      id: String(n._id),
      type: n.type,
      title: n.title,
      message: n.message,
      entityType: n.entityType,
      entityId: n.entityId,
      linkRoute: n.linkRoute,
      readAt: n.readAt,
      createdAt: n.createdAt,
    })),
    unreadCount,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function markNotificationRead({ userId, notificationId }) {
  const doc = await Notification.findOne({ _id: notificationId, userId });
  if (!doc) {
    throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found');
  }
  if (!doc.readAt) {
    doc.readAt = new Date();
    await doc.save();
  }
  return {
    id: String(doc._id),
    readAt: doc.readAt,
  };
}

export async function markAllNotificationsRead({ userId }) {
  const result = await Notification.updateMany(
    { userId, readAt: null },
    { $set: { readAt: new Date() } }
  );
  return { updatedCount: result.modifiedCount || 0 };
}

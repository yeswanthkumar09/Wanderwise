import crypto from 'node:crypto';
import { AppError } from '../../utils/AppError.js';
import { sha256 } from '../../utils/crypto.js';
import { NOTIFICATION_TYPES } from '../notifications/notification.model.js';
import { createNotification } from '../notifications/notification.service.js';
import { USER_STATUSES, User } from '../users/user.model.js';
import { TRIP_MEMBER_ROLES, TRIP_VISIBILITY } from './trip.model.js';
import { TripComment } from './tripComment.model.js';
import { INVITATION_STATUSES, TripInvitation } from './tripInvitation.model.js';
import { loadTripWithAccess } from './trip.helpers.js';

const INVITATION_TTL_DAYS = 7;

function serializeInvitation(inv, extra = {}) {
  const doc = inv.toObject ? inv.toObject() : inv;
  return {
    id: String(doc._id),
    tripId: String(doc.tripId?._id || doc.tripId),
    tripTitle: extra.tripTitle || doc.tripId?.title || '',
    inviterId: String(doc.inviterId?._id || doc.inviterId),
    inviterName: extra.inviterName || doc.inviterId?.name || '',
    inviteeId: String(doc.inviteeId?._id || doc.inviteeId),
    inviteeEmail: doc.inviteeEmail,
    role: doc.role,
    status: doc.status,
    expiresAt: doc.expiresAt,
    respondedAt: doc.respondedAt || null,
    revokedAt: doc.revokedAt || null,
    createdAt: doc.createdAt,
    ...(extra.token ? { token: extra.token } : {}),
  };
}

export async function listMembersAndInvitations({ tripId, userId }) {
  const { trip } = await loadTripWithAccess(
    tripId,
    userId,
    [TRIP_MEMBER_ROLES.OWNER, TRIP_MEMBER_ROLES.EDITOR, TRIP_MEMBER_ROLES.VIEWER],
    { allowArchivedMutation: true }
  );

  const memberIds = trip.members.map((m) => m.userId);
  const [users, invitations] = await Promise.all([
    User.find({ _id: { $in: memberIds } }).select('name email').lean(),
    TripInvitation.find({
      tripId: trip._id,
      status: INVITATION_STATUSES.PENDING,
      expiresAt: { $gt: new Date() },
    })
      .sort({ createdAt: -1 })
      .lean(),
  ]);

  const userMap = new Map(users.map((u) => [String(u._id), u]));
  return {
    members: trip.members.map((m) => {
      const u = userMap.get(String(m.userId));
      return {
        userId: String(m.userId),
        role: m.role,
        name: u?.name || 'Traveler',
        email: u?.email || '',
        addedAt: m.addedAt,
      };
    }),
    pendingInvitations: invitations.map((inv) => serializeInvitation(inv)),
  };
}

export async function inviteMember({ tripId, userId, email, role }) {
  const { trip } = await loadTripWithAccess(tripId, userId, [TRIP_MEMBER_ROLES.OWNER]);
  const normalizedEmail = email.trim().toLowerCase();

  const invitee = await User.findOne({
    normalizedEmail,
    status: USER_STATUSES.ACTIVE,
  }).select('name email normalizedEmail emailVerified');

  if (!invitee) {
    throw new AppError(
      404,
      'INVITEE_NOT_FOUND',
      'No active registered user found with that email address.'
    );
  }

  if (String(invitee._id) === String(userId)) {
    throw new AppError(400, 'SELF_INVITE_NOT_ALLOWED', 'You cannot invite yourself to a trip.');
  }

  const alreadyMember = trip.members.some((m) => String(m.userId) === String(invitee._id));
  if (alreadyMember) {
    throw new AppError(409, 'ALREADY_TRIP_MEMBER', 'This user is already a member of the trip.');
  }

  const existingPending = await TripInvitation.findOne({
    tripId: trip._id,
    inviteeId: invitee._id,
    status: INVITATION_STATUSES.PENDING,
    expiresAt: { $gt: new Date() },
  });

  if (existingPending) {
    throw new AppError(
      409,
      'DUPLICATE_INVITATION',
      'An active invitation has already been sent to this user.'
    );
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256(rawToken);
  const expiresAt = new Date(Date.now() + INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000);

  if (trip.visibility === TRIP_VISIBILITY.PRIVATE) {
    trip.visibility = TRIP_VISIBILITY.INVITE_ONLY;
    await trip.save();
  }

  const invitation = await TripInvitation.create({
    tripId: trip._id,
    inviterId: userId,
    inviteeId: invitee._id,
    inviteeEmail: invitee.normalizedEmail,
    role,
    tokenHash,
    status: INVITATION_STATUSES.PENDING,
    expiresAt,
  });

  await createNotification({
    userId: invitee._id,
    type: NOTIFICATION_TYPES.TRIP_INVITATION_RECEIVED,
    title: `Trip invitation: ${trip.title}`,
    message: `You were invited to collaborate on "${trip.title}" as ${role}.`,
    entityType: 'TripInvitation',
    entityId: String(invitation._id),
    linkRoute: '/customer/trips',
    dedupeKey: `trip-invite:${invitation._id}`,
  });

  return serializeInvitation(invitation, {
    tripTitle: trip.title,
    token: rawToken,
  });
}

export async function listMyPendingInvitations({ userId }) {
  const now = new Date();
  const invitations = await TripInvitation.find({
    inviteeId: userId,
    status: INVITATION_STATUSES.PENDING,
    expiresAt: { $gt: now },
  })
    .populate('tripId', 'title startDate endDate')
    .populate('inviterId', 'name')
    .sort({ createdAt: -1 })
    .lean();

  return invitations.map((inv) => serializeInvitation(inv));
}

async function resolvePendingInvitationForUser({ invitationId, token, userId }) {
  let invitation;
  if (token) {
    invitation = await TripInvitation.findOne({ tokenHash: sha256(token) });
  } else {
    invitation = await TripInvitation.findById(invitationId);
  }

  if (!invitation) {
    throw new AppError(404, 'INVITATION_NOT_FOUND', 'Trip invitation was not found.');
  }

  if (String(invitation.inviteeId) !== String(userId)) {
    throw new AppError(
      403,
      'INVITATION_FORBIDDEN',
      'You are not authorized to respond to this invitation.'
    );
  }

  if (invitation.status !== INVITATION_STATUSES.PENDING) {
    throw new AppError(
      400,
      'INVITATION_NOT_PENDING',
      `Invitation is already ${invitation.status.toLowerCase()}.`
    );
  }

  if (invitation.expiresAt <= new Date()) {
    invitation.status = INVITATION_STATUSES.EXPIRED;
    await invitation.save();
    throw new AppError(400, 'INVITATION_EXPIRED', 'This trip invitation has expired.');
  }

  return invitation;
}

export async function acceptInvitation({ invitationId = null, token = null, userId }) {
  const invitation = await resolvePendingInvitationForUser({ invitationId, token, userId });
  const { Trip } = await import('./trip.model.js');
  const trip = await Trip.findById(invitation.tripId);
  if (!trip) {
    throw new AppError(404, 'TRIP_NOT_FOUND', 'Trip no longer exists.');
  }

  const alreadyMember = trip.members.some((m) => String(m.userId) === String(userId));
  if (!alreadyMember) {
    trip.members.push({
      userId,
      role: invitation.role,
      addedAt: new Date(),
      addedBy: invitation.inviterId,
    });
    await trip.save();
  }

  invitation.status = INVITATION_STATUSES.ACCEPTED;
  invitation.respondedAt = new Date();
  await invitation.save();

  const invitee = await User.findById(userId).select('name').lean();
  await createNotification({
    userId: trip.ownerId,
    type: NOTIFICATION_TYPES.TRIP_INVITATION_ACCEPTED,
    title: `Invitation accepted: ${trip.title}`,
    message: `${invitee?.name || 'A traveler'} accepted your invitation to "${trip.title}" (${invitation.role}).`,
    entityType: 'Trip',
    entityId: String(trip._id),
    linkRoute: `/customer/trips/${trip._id}`,
    dedupeKey: `trip-invite-accepted:${invitation._id}`,
  });

  return {
    invitation: serializeInvitation(invitation, { tripTitle: trip.title }),
    tripId: String(trip._id),
  };
}

export async function rejectInvitation({ invitationId = null, token = null, userId }) {
  const invitation = await resolvePendingInvitationForUser({ invitationId, token, userId });
  const { Trip } = await import('./trip.model.js');
  const trip = await Trip.findById(invitation.tripId).select('title ownerId').lean();

  invitation.status = INVITATION_STATUSES.REJECTED;
  invitation.respondedAt = new Date();
  await invitation.save();

  if (trip) {
    const invitee = await User.findById(userId).select('name').lean();
    await createNotification({
      userId: trip.ownerId,
      type: NOTIFICATION_TYPES.TRIP_INVITATION_REJECTED,
      title: `Invitation declined: ${trip.title}`,
      message: `${invitee?.name || 'A traveler'} declined the invitation to "${trip.title}".`,
      entityType: 'Trip',
      entityId: String(trip._id),
      linkRoute: `/customer/trips/${trip._id}`,
      dedupeKey: `trip-invite-rejected:${invitation._id}`,
    });
  }

  return serializeInvitation(invitation, { tripTitle: trip?.title || '' });
}

export async function revokeInvitation({ tripId, invitationId, userId }) {
  await loadTripWithAccess(tripId, userId, [TRIP_MEMBER_ROLES.OWNER]);
  const invitation = await TripInvitation.findOne({ _id: invitationId, tripId });
  if (!invitation) {
    throw new AppError(404, 'INVITATION_NOT_FOUND', 'Trip invitation was not found.');
  }
  if (invitation.status !== INVITATION_STATUSES.PENDING) {
    throw new AppError(400, 'INVITATION_NOT_PENDING', 'Only pending invitations can be revoked.');
  }
  invitation.status = INVITATION_STATUSES.REVOKED;
  invitation.revokedAt = new Date();
  await invitation.save();
  return serializeInvitation(invitation);
}

export async function updateMemberRole({ tripId, memberId, userId, role }) {
  const { trip } = await loadTripWithAccess(tripId, userId, [TRIP_MEMBER_ROLES.OWNER]);
  if (String(memberId) === String(trip.ownerId)) {
    throw new AppError(400, 'OWNER_ROLE_IMMUTABLE', 'Cannot modify the trip owner role.');
  }

  const member = trip.members.find((m) => String(m.userId) === String(memberId));
  if (!member) {
    throw new AppError(404, 'MEMBER_NOT_FOUND', 'Member not found on this trip.');
  }

  member.role = role;
  await trip.save();

  return {
    userId: String(member.userId),
    role: member.role,
  };
}

export async function removeMember({ tripId, memberId, userId }) {
  const { trip } = await loadTripWithAccess(tripId, userId, [TRIP_MEMBER_ROLES.OWNER]);
  if (String(memberId) === String(trip.ownerId)) {
    throw new AppError(400, 'CANNOT_REMOVE_OWNER', 'The trip owner cannot be removed.');
  }

  const beforeLen = trip.members.length;
  trip.members = trip.members.filter((m) => String(m.userId) !== String(memberId));
  if (trip.members.length === beforeLen) {
    throw new AppError(404, 'MEMBER_NOT_FOUND', 'Member not found on this trip.');
  }

  await trip.save();

  await createNotification({
    userId: memberId,
    type: NOTIFICATION_TYPES.TRIP_MEMBER_REMOVED,
    title: `Removed from trip: ${trip.title}`,
    message: `You were removed from the trip "${trip.title}".`,
    entityType: 'Trip',
    entityId: String(trip._id),
    linkRoute: '/customer/trips',
  });

  return { removedUserId: String(memberId) };
}

export async function listComments({ tripId, userId, page = 1, limit = 30 }) {
  await loadTripWithAccess(
    tripId,
    userId,
    [TRIP_MEMBER_ROLES.OWNER, TRIP_MEMBER_ROLES.EDITOR, TRIP_MEMBER_ROLES.VIEWER],
    { allowArchivedMutation: true }
  );

  const skip = (page - 1) * limit;
  const [comments, total] = await Promise.all([
    TripComment.find({ tripId })
      .populate('authorId', 'name')
      .sort({ createdAt: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    TripComment.countDocuments({ tripId }),
  ]);

  return {
    items: comments.map((c) => ({
      id: String(c._id),
      tripId: String(c.tripId),
      authorId: String(c.authorId?._id || c.authorId),
      authorName: c.authorId?.name || 'Traveler',
      parentCommentId: c.parentCommentId ? String(c.parentCommentId) : null,
      body: c.body,
      isEdited: Boolean(c.isEdited),
      editedAt: c.editedAt || null,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    })),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function createComment({ tripId, userId, body, parentCommentId = null }) {
  const { trip } = await loadTripWithAccess(tripId, userId, [
    TRIP_MEMBER_ROLES.OWNER,
    TRIP_MEMBER_ROLES.EDITOR,
    TRIP_MEMBER_ROLES.VIEWER,
  ]);

  if (parentCommentId) {
    const parent = await TripComment.findOne({ _id: parentCommentId, tripId });
    if (!parent) {
      throw new AppError(404, 'PARENT_COMMENT_NOT_FOUND', 'Parent comment not found on this trip.');
    }
  }

  const comment = await TripComment.create({
    tripId,
    authorId: userId,
    parentCommentId: parentCommentId || null,
    body,
  });

  const author = await User.findById(userId).select('name').lean();

  // Notify trip owner if someone else commented
  if (String(trip.ownerId) !== String(userId)) {
    await createNotification({
      userId: trip.ownerId,
      type: NOTIFICATION_TYPES.TRIP_COMMENT_ADDED,
      title: `New comment on ${trip.title}`,
      message: `${author?.name || 'A member'} posted a collaboration note on "${trip.title}".`,
      entityType: 'Trip',
      entityId: String(trip._id),
      linkRoute: `/customer/trips/${trip._id}`,
      sendEmail: false,
    });
  }

  return {
    id: String(comment._id),
    tripId: String(comment.tripId),
    authorId: String(comment.authorId),
    authorName: author?.name || 'Traveler',
    parentCommentId: comment.parentCommentId ? String(comment.parentCommentId) : null,
    body: comment.body,
    isEdited: false,
    editedAt: null,
    createdAt: comment.createdAt,
    updatedAt: comment.updatedAt,
  };
}

export async function updateComment({ tripId, commentId, userId, body }) {
  await loadTripWithAccess(tripId, userId, [
    TRIP_MEMBER_ROLES.OWNER,
    TRIP_MEMBER_ROLES.EDITOR,
    TRIP_MEMBER_ROLES.VIEWER,
  ]);

  const comment = await TripComment.findOne({ _id: commentId, tripId });
  if (!comment) {
    throw new AppError(404, 'COMMENT_NOT_FOUND', 'Comment not found on this trip.');
  }

  if (String(comment.authorId) !== String(userId)) {
    throw new AppError(403, 'COMMENT_FORBIDDEN', 'You can only edit your own comments.');
  }

  comment.body = body;
  comment.isEdited = true;
  comment.editedAt = new Date();
  await comment.save();

  const author = await User.findById(comment.authorId).select('name').lean();
  return {
    id: String(comment._id),
    tripId: String(comment.tripId),
    authorId: String(comment.authorId),
    authorName: author?.name || 'Traveler',
    parentCommentId: comment.parentCommentId ? String(comment.parentCommentId) : null,
    body: comment.body,
    isEdited: true,
    editedAt: comment.editedAt,
    createdAt: comment.createdAt,
    updatedAt: comment.updatedAt,
  };
}

export async function deleteComment({ tripId, commentId, userId }) {
  const { memberRole } = await loadTripWithAccess(tripId, userId, [
    TRIP_MEMBER_ROLES.OWNER,
    TRIP_MEMBER_ROLES.EDITOR,
    TRIP_MEMBER_ROLES.VIEWER,
  ]);

  const comment = await TripComment.findOne({ _id: commentId, tripId });
  if (!comment) {
    throw new AppError(404, 'COMMENT_NOT_FOUND', 'Comment not found on this trip.');
  }

  const isAuthor = String(comment.authorId) === String(userId);
  const isOwner = memberRole === TRIP_MEMBER_ROLES.OWNER;
  if (!isAuthor && !isOwner) {
    throw new AppError(
      403,
      'COMMENT_FORBIDDEN',
      'Only the comment author or trip owner can delete this comment.'
    );
  }

  await TripComment.deleteMany({
    $or: [{ _id: comment._id }, { parentCommentId: comment._id }],
  });

  return { deletedCommentId: String(commentId) };
}

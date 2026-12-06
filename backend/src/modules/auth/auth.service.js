import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import { getEnv } from '../../config/env.js';
import { AppError } from '../../utils/AppError.js';
import {
  generateNumericOtp,
  generateSecureToken,
  parseDurationToMs,
  sha256,
  timingSafeEqualHex,
} from '../../utils/crypto.js';
import {
  SELLER_APPLICATION_STATUSES,
  USER_ROLES,
  USER_STATUSES,
  User,
} from '../users/user.model.js';
import { EmailVerificationChallenge } from './verificationChallenge.model.js';
import { PasswordResetToken } from './passwordResetToken.model.js';
import { REVOCATION_REASONS, RefreshSession } from './refreshSession.model.js';
import {
  sendPasswordResetEmail,
  sendSecurityNotificationEmail,
  sendVerificationEmail,
  sendWelcomeEmail,
} from '../../services/email.service.js';

const VERIFICATION_TTL_MINUTES = 15;
const PASSWORD_RESET_TTL_MINUTES = 15;

// Pre-computed dummy Argon2id hash for timing-safe invalid login attempts
const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$d2FuZGVyd2lzZWR1bW15cw$0uM4S0H+3fG7pL0Y+V6nK+k2x7p1w3vV6y5z8X2Q9Y0';

function normalizeEmail(email) {
  return String(email).trim().toLowerCase();
}

async function hashPassword(password) {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });
}

function signAccessToken(user) {
  const env = getEnv();
  const jti = generateSecureToken(16);

  return jwt.sign(
    {
      sub: String(user._id),
      role: user.role,
      jti,
    },
    env.jwt.accessSecret,
    {
      expiresIn: env.jwt.accessExpiry,
      issuer: env.jwt.issuer,
      audience: env.jwt.audience,
    }
  );
}

async function createRefreshSession({ userId, familyId, metadata = {} }) {
  const env = getEnv();
  const rawToken = generateSecureToken(48);
  const tokenHash = sha256(rawToken);
  const ttlMs = parseDurationToMs(env.jwt.refreshExpiry);
  const expiresAt = new Date(Date.now() + ttlMs);

  await RefreshSession.create({
    userId,
    familyId: familyId || generateSecureToken(16),
    tokenHash,
    expiresAt,
    userAgent: String(metadata.userAgent || '').slice(0, 512),
    ipAddress: String(metadata.ipAddress || '').slice(0, 128),
  });

  return { rawToken, tokenHash, expiresAt };
}

async function issueVerificationChallenge(user) {
  await EmailVerificationChallenge.updateMany(
    { userId: user._id, usedAt: null, invalidatedAt: null },
    { $set: { invalidatedAt: new Date() } }
  );

  const code = generateNumericOtp(6);
  const codeHash = sha256(code);
  const expiresAt = new Date(Date.now() + VERIFICATION_TTL_MINUTES * 60 * 1000);

  await EmailVerificationChallenge.create({
    userId: user._id,
    codeHash,
    expiresAt,
  });

  await sendVerificationEmail({
    to: user.email,
    name: user.name,
    code,
    expiresMinutes: VERIFICATION_TTL_MINUTES,
  });
}

/**
 * Registers a new user. Public registration defaults strictly to CUSTOMER
 * (or SELLER with PENDING_VERIFICATION when explicitly requested via seller registration).
 * ADMIN cannot be assigned via registration.
 */
export async function registerAccount({ name, email, password, accountType = 'CUSTOMER' }) {
  const trimmedEmail = String(email).trim();
  const normalizedEmail = normalizeEmail(trimmedEmail);

  const existing = await User.findOne({ normalizedEmail });
  if (existing) {
    throw new AppError(
      409,
      'EMAIL_ALREADY_EXISTS',
      'An account with this email address already exists'
    );
  }

  const assignedRole =
    accountType === USER_ROLES.SELLER ? USER_ROLES.SELLER : USER_ROLES.CUSTOMER;
  const sellerApplicationStatus =
    assignedRole === USER_ROLES.SELLER
      ? SELLER_APPLICATION_STATUSES.PENDING_VERIFICATION
      : SELLER_APPLICATION_STATUSES.NONE;

  const passwordHash = await hashPassword(password);

  const user = await User.create({
    name: String(name).trim(),
    email: trimmedEmail,
    normalizedEmail,
    passwordHash,
    role: assignedRole,
    sellerApplicationStatus,
    emailVerified: false,
  });

  await issueVerificationChallenge(user);

  return {
    user: user.toSafeProfile(),
    verificationRequired: true,
  };
}

async function throwChallengeFailure(latest, now) {
  if (latest?.usedAt) {
    throw new AppError(400, 'VERIFICATION_CODE_USED', 'This verification code has already been used');
  }
  if (latest && latest.attempts >= latest.maxAttempts) {
    await EmailVerificationChallenge.updateOne(
      { _id: latest._id, invalidatedAt: null },
      { $set: { invalidatedAt: new Date() } }
    );
    throw new AppError(
      429,
      'VERIFICATION_ATTEMPTS_EXCEEDED',
      'Maximum verification attempts exceeded. Please request a new code.'
    );
  }
  if (latest?.invalidatedAt) {
    throw new AppError(
      400,
      'VERIFICATION_CODE_INVALIDATED',
      'This verification code is no longer active. Please request a new code.'
    );
  }
  if (latest && latest.expiresAt <= now) {
    throw new AppError(
      400,
      'VERIFICATION_CODE_EXPIRED',
      'Verification code has expired. Please request a new code.'
    );
  }
}

export async function verifyEmailChallenge({ email, code }) {
  const normalizedEmail = normalizeEmail(email);
  const user = await User.findOne({ normalizedEmail });

  if (!user) {
    throw new AppError(
      400,
      'INVALID_VERIFICATION_CODE',
      'Verification code is invalid or has expired'
    );
  }

  if (user.emailVerified) {
    throw new AppError(
      400,
      'EMAIL_ALREADY_VERIFIED',
      'This email address has already been verified'
    );
  }

  const challenge = await EmailVerificationChallenge.findOne({
    userId: user._id,
  }).sort({ createdAt: -1 });

  if (!challenge) {
    throw new AppError(
      400,
      'INVALID_VERIFICATION_CODE',
      'No active verification challenge was found'
    );
  }

  if (challenge.usedAt) {
    throw new AppError(
      400,
      'VERIFICATION_CODE_USED',
      'This verification code has already been used'
    );
  }

  if (challenge.invalidatedAt) {
    throw new AppError(
      400,
      'VERIFICATION_CODE_INVALIDATED',
      'This verification code is no longer active. Please request a new code.'
    );
  }

  if (challenge.expiresAt <= new Date()) {
    throw new AppError(
      400,
      'VERIFICATION_CODE_EXPIRED',
      'Verification code has expired. Please request a new code.'
    );
  }

  if (challenge.attempts >= challenge.maxAttempts) {
    await EmailVerificationChallenge.updateOne(
      { _id: challenge._id, invalidatedAt: null },
      { $set: { invalidatedAt: new Date() } }
    );
    throw new AppError(
      429,
      'VERIFICATION_ATTEMPTS_EXCEEDED',
      'Maximum verification attempts exceeded. Please request a new code.'
    );
  }

  const candidateHash = sha256(String(code).trim());
  const isMatch = timingSafeEqualHex(candidateHash, challenge.codeHash);
  const now = new Date();

  if (!isMatch) {
    const incremented = await EmailVerificationChallenge.findOneAndUpdate(
      {
        _id: challenge._id,
        usedAt: null,
        invalidatedAt: null,
        expiresAt: { $gt: now },
        $expr: { $lt: ['$attempts', '$maxAttempts'] },
      },
      { $inc: { attempts: 1 } },
      { new: true }
    );

    if (!incremented) {
      const latest = await EmailVerificationChallenge.findById(challenge._id);
      await throwChallengeFailure(latest, now);
    } else if (incremented.attempts >= incremented.maxAttempts) {
      await EmailVerificationChallenge.updateOne(
        { _id: incremented._id, invalidatedAt: null },
        { $set: { invalidatedAt: new Date() } }
      );
    }

    throw new AppError(
      400,
      'INVALID_VERIFICATION_CODE',
      'Verification code is invalid'
    );
  }

  const consumed = await EmailVerificationChallenge.findOneAndUpdate(
    {
      _id: challenge._id,
      codeHash: challenge.codeHash,
      usedAt: null,
      invalidatedAt: null,
      expiresAt: { $gt: now },
      $expr: { $lt: ['$attempts', '$maxAttempts'] },
    },
    { $set: { usedAt: now } },
    { new: true }
  );

  if (!consumed) {
    const latest = await EmailVerificationChallenge.findById(challenge._id);
    await throwChallengeFailure(latest, now);
    throw new AppError(
      400,
      'VERIFICATION_CODE_EXPIRED',
      'Verification code has expired. Please request a new code.'
    );
  }

  const verifiedUser = await User.findOneAndUpdate(
    { _id: user._id, emailVerified: false },
    { $set: { emailVerified: true, emailVerifiedAt: now } },
    { new: true }
  );

  if (!verifiedUser) {
    throw new AppError(
      400,
      'EMAIL_ALREADY_VERIFIED',
      'This email address has already been verified'
    );
  }

  await sendWelcomeEmail({
    to: verifiedUser.email,
    name: verifiedUser.name,
    role: verifiedUser.role,
  });

  return { user: verifiedUser.toSafeProfile() };
}

export async function resendVerificationChallenge({ email }) {
  const normalizedEmail = normalizeEmail(email);
  const user = await User.findOne({ normalizedEmail });

  if (user && !user.emailVerified && user.status === USER_STATUSES.ACTIVE) {
    await issueVerificationChallenge(user);
  }

  return {
    message:
      'If an unverified account exists for this email address, a new verification code has been sent.',
  };
}

export async function loginUser({ email, password, metadata = {} }) {
  const normalizedEmail = normalizeEmail(email);
  const user = await User.findOne({ normalizedEmail }).select('+passwordHash');

  if (!user) {
    // Perform dummy hash verification to reduce timing discrepancy
    try {
      await argon2.verify(DUMMY_PASSWORD_HASH, password);
    } catch {
      // Ignore dummy verification errors
    }
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  const passwordValid = await argon2.verify(user.passwordHash, password);
  if (!passwordValid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  if (user.status === USER_STATUSES.SUSPENDED) {
    throw new AppError(403, 'ACCOUNT_SUSPENDED', 'Your account has been suspended');
  }

  if (user.status === USER_STATUSES.DISABLED) {
    throw new AppError(403, 'ACCOUNT_DISABLED', 'Your account has been disabled');
  }

  if (!user.emailVerified) {
    throw new AppError(
      403,
      'EMAIL_NOT_VERIFIED',
      'Please verify your email address before signing in'
    );
  }

  user.lastLoginAt = new Date();
  await user.save();

  const accessToken = signAccessToken(user);
  const refreshSession = await createRefreshSession({
    userId: user._id,
    metadata,
  });
  const csrfToken = generateSecureToken(24);

  return {
    accessToken,
    refreshToken: refreshSession.rawToken,
    refreshExpiresAt: refreshSession.expiresAt,
    csrfToken,
    user: user.toSafeProfile(),
  };
}

/**
 * Rotates refresh tokens within a session family and revokes the entire family if reuse is detected.
 */
export async function refreshUserSession({ rawRefreshToken, metadata = {} }) {
  if (!rawRefreshToken) {
    throw new AppError(401, 'REFRESH_TOKEN_MISSING', 'Refresh session is missing');
  }

  const tokenHash = sha256(rawRefreshToken);
  const existingSession = await RefreshSession.findOne({ tokenHash });

  if (!existingSession) {
    throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh session is invalid');
  }

  // Token reuse detection: if a previously rotated or revoked token is re-presented,
  // revoke the entire token family immediately to contain session hijacking.
  if (existingSession.revokedAt) {
    await RefreshSession.updateMany(
      { familyId: existingSession.familyId, revokedAt: null },
      {
        $set: {
          revokedAt: new Date(),
          revokedReason: REVOCATION_REASONS.REUSE_DETECTED,
        },
      }
    );
    throw new AppError(
      401,
      'TOKEN_REUSE_DETECTED',
      'Refresh token reuse detected. Session family has been revoked.'
    );
  }

  const now = new Date();

  if (existingSession.expiresAt <= now) {
    await RefreshSession.updateOne(
      { _id: existingSession._id, revokedAt: null },
      {
        $set: {
          revokedAt: now,
          revokedReason: REVOCATION_REASONS.ROTATED,
        },
      }
    );
    throw new AppError(401, 'REFRESH_TOKEN_EXPIRED', 'Refresh session has expired');
  }

  const user = await User.findById(existingSession.userId);
  if (!user) {
    throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Associated user no longer exists');
  }

  if (user.status === USER_STATUSES.SUSPENDED) {
    throw new AppError(403, 'ACCOUNT_SUSPENDED', 'Your account has been suspended');
  }

  if (user.status === USER_STATUSES.DISABLED) {
    throw new AppError(403, 'ACCOUNT_DISABLED', 'Your account has been disabled');
  }

  if (!user.emailVerified) {
    throw new AppError(403, 'EMAIL_NOT_VERIFIED', 'Email address is not verified');
  }

  const env = getEnv();
  const nextRawToken = generateSecureToken(48);
  const nextTokenHash = sha256(nextRawToken);
  const nextExpiresAt = new Date(Date.now() + parseDurationToMs(env.jwt.refreshExpiry));

  // Atomically claim the current unrevoked session before issuing its replacement
  const claimed = await RefreshSession.findOneAndUpdate(
    {
      _id: existingSession._id,
      tokenHash,
      revokedAt: null,
      expiresAt: { $gt: now },
    },
    {
      $set: {
        revokedAt: now,
        revokedReason: REVOCATION_REASONS.ROTATED,
        replacedByTokenHash: nextTokenHash,
      },
    },
    { new: true }
  );

  if (!claimed) {
    const latest = await RefreshSession.findById(existingSession._id);
    if (latest && !latest.replacedByTokenHash && latest.expiresAt <= now) {
      throw new AppError(401, 'REFRESH_TOKEN_EXPIRED', 'Refresh session has expired');
    }

    await RefreshSession.updateMany(
      { familyId: existingSession.familyId, revokedAt: null },
      {
        $set: {
          revokedAt: new Date(),
          revokedReason: REVOCATION_REASONS.REUSE_DETECTED,
        },
      }
    );
    throw new AppError(
      401,
      'TOKEN_REUSE_DETECTED',
      'Refresh token reuse detected. Session family has been revoked.'
    );
  }

  const createdNextSession = await RefreshSession.create({
    userId: user._id,
    familyId: existingSession.familyId,
    tokenHash: nextTokenHash,
    expiresAt: nextExpiresAt,
    userAgent: String(metadata.userAgent || '').slice(0, 512),
    ipAddress: String(metadata.ipAddress || '').slice(0, 128),
  });

  // Close the post-claim window: if a concurrent twin already flagged this family as compromised,
  // revoke the newly created replacement session immediately as well.
  const familyCompromised = await RefreshSession.exists({
    familyId: existingSession.familyId,
    revokedReason: REVOCATION_REASONS.REUSE_DETECTED,
  });
  if (familyCompromised) {
    await RefreshSession.updateOne(
      { _id: createdNextSession._id, revokedAt: null },
      {
        $set: {
          revokedAt: new Date(),
          revokedReason: REVOCATION_REASONS.REUSE_DETECTED,
        },
      }
    );
    throw new AppError(
      401,
      'TOKEN_REUSE_DETECTED',
      'Refresh token reuse detected. Session family has been revoked.'
    );
  }

  const accessToken = signAccessToken(user);
  const csrfToken = generateSecureToken(24);

  return {
    accessToken,
    refreshToken: nextRawToken,
    refreshExpiresAt: nextExpiresAt,
    csrfToken,
    user: user.toSafeProfile(),
  };
}

export async function logoutUserSession({ rawRefreshToken }) {
  if (!rawRefreshToken) {
    return;
  }

  const tokenHash = sha256(rawRefreshToken);
  await RefreshSession.updateOne(
    { tokenHash, revokedAt: null },
    {
      $set: {
        revokedAt: new Date(),
        revokedReason: REVOCATION_REASONS.LOGOUT,
      },
    }
  );
}

export async function requestPasswordReset({ email }) {
  const normalizedEmail = normalizeEmail(email);
  const user = await User.findOne({ normalizedEmail });

  if (user && user.status === USER_STATUSES.ACTIVE) {
    await PasswordResetToken.updateMany(
      { userId: user._id, usedAt: null, invalidatedAt: null },
      { $set: { invalidatedAt: new Date() } }
    );

    const rawToken = generateSecureToken(32);
    const tokenHash = sha256(rawToken);
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000);

    await PasswordResetToken.create({
      userId: user._id,
      tokenHash,
      expiresAt,
    });

    await sendPasswordResetEmail({
      to: user.email,
      name: user.name,
      resetToken: rawToken,
      expiresMinutes: PASSWORD_RESET_TTL_MINUTES,
    });
  }

  return {
    message:
      'If an active account exists for this email address, password reset instructions have been sent.',
  };
}

export async function resetPasswordWithToken({ token, newPassword }) {
  const tokenHash = sha256(String(token).trim());
  const resetRecord = await PasswordResetToken.findOne({ tokenHash });

  if (!resetRecord) {
    throw new AppError(400, 'INVALID_RESET_TOKEN', 'Password reset token is invalid');
  }

  if (resetRecord.usedAt || resetRecord.invalidatedAt) {
    throw new AppError(
      400,
      'RESET_TOKEN_USED',
      'Password reset token has already been used or invalidated'
    );
  }

  if (resetRecord.expiresAt <= new Date()) {
    throw new AppError(400, 'RESET_TOKEN_EXPIRED', 'Password reset token has expired');
  }

  const user = await User.findById(resetRecord.userId);
  if (!user) {
    throw new AppError(400, 'INVALID_RESET_TOKEN', 'Associated user does not exist');
  }

  if (user.status !== USER_STATUSES.ACTIVE) {
    throw new AppError(
      403,
      'ACCOUNT_INACTIVE',
      'Cannot reset password for a suspended or disabled account'
    );
  }

  const now = new Date();
  const consumedReset = await PasswordResetToken.findOneAndUpdate(
    {
      _id: resetRecord._id,
      usedAt: null,
      invalidatedAt: null,
      expiresAt: { $gt: now },
    },
    { $set: { usedAt: now } },
    { new: true }
  );

  if (!consumedReset) {
    const latest = await PasswordResetToken.findById(resetRecord._id);
    if (latest && !latest.usedAt && !latest.invalidatedAt && latest.expiresAt <= now) {
      throw new AppError(400, 'RESET_TOKEN_EXPIRED', 'Password reset token has expired');
    }
    throw new AppError(
      400,
      'RESET_TOKEN_USED',
      'Password reset token has already been used or invalidated'
    );
  }

  user.passwordHash = await hashPassword(newPassword);
  user.passwordChangedAt = now;
  user.lastPasswordResetAt = now;
  await user.save();

  // Revoke all existing refresh sessions for security
  await RefreshSession.updateMany(
    { userId: user._id, revokedAt: null },
    {
      $set: {
        revokedAt: now,
        revokedReason: REVOCATION_REASONS.PASSWORD_RESET,
      },
    }
  );

  await sendSecurityNotificationEmail({
    to: user.email,
    name: user.name,
    eventTitle: 'Your password was reset',
    eventDetails:
      'Your Wanderwise password was updated via password recovery and all previous sessions were signed out.',
  });
}

export async function changeUserPassword({ userId, currentPassword, newPassword }) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'Authenticated user was not found');
  }

  const matchesCurrent = await argon2.verify(user.passwordHash, currentPassword);
  if (!matchesCurrent) {
    throw new AppError(
      401,
      'INVALID_CURRENT_PASSWORD',
      'Current password is incorrect'
    );
  }

  if (currentPassword === newPassword) {
    throw new AppError(
      400,
      'PASSWORD_UNCHANGED',
      'New password must be different from your current password'
    );
  }

  const now = new Date();
  user.passwordHash = await hashPassword(newPassword);
  user.passwordChangedAt = now;
  await user.save();

  await RefreshSession.updateMany(
    { userId: user._id, revokedAt: null },
    {
      $set: {
        revokedAt: now,
        revokedReason: REVOCATION_REASONS.PASSWORD_CHANGE,
      },
    }
  );

  await sendSecurityNotificationEmail({
    to: user.email,
    name: user.name,
    eventTitle: 'Your password was changed',
    eventDetails:
      'Your Wanderwise account password was changed and active refresh sessions were revoked.',
  });
}

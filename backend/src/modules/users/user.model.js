import mongoose from 'mongoose';

export const USER_ROLES = Object.freeze({
  CUSTOMER: 'CUSTOMER',
  SELLER: 'SELLER',
  ADMIN: 'ADMIN',
});

export const USER_STATUSES = Object.freeze({
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
  DISABLED: 'DISABLED',
});

export const SELLER_APPLICATION_STATUSES = Object.freeze({
  NONE: 'NONE',
  PENDING_VERIFICATION: 'PENDING_VERIFICATION',
  VERIFIED: 'VERIFIED',
  REJECTED: 'REJECTED',
});

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      maxlength: 254,
    },
    normalizedEmail: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: Object.values(USER_ROLES),
      default: USER_ROLES.CUSTOMER,
      required: true,
    },
    status: {
      type: String,
      enum: Object.values(USER_STATUSES),
      default: USER_STATUSES.ACTIVE,
      required: true,
    },
    sellerApplicationStatus: {
      type: String,
      enum: Object.values(SELLER_APPLICATION_STATUSES),
      default: SELLER_APPLICATION_STATUSES.NONE,
      required: true,
    },
    sellerRejectionReason: {
      type: String,
      default: '',
      maxlength: 500,
    },
    sellerVerificationHistory: {
      type: [
        {
          decision: {
            type: String,
            enum: [
              SELLER_APPLICATION_STATUSES.VERIFIED,
              SELLER_APPLICATION_STATUSES.REJECTED,
            ],
            required: true,
          },
          reason: {
            type: String,
            default: '',
            maxlength: 500,
          },
          reviewedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
          },
          reviewedAt: {
            type: Date,
            required: true,
          },
        },
      ],
      default: [],
    },
    emailVerified: {
      type: Boolean,
      default: false,
      required: true,
    },
    emailVerifiedAt: {
      type: Date,
      default: null,
    },
    passwordChangedAt: {
      type: Date,
      default: null,
    },
    lastPasswordResetAt: {
      type: Date,
      default: null,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
    preferences: {
      theme: {
        type: String,
        enum: ['light', 'dark', 'system'],
        default: 'system',
      },
      travelStyles: {
        type: [String],
        default: [],
      },
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

// Supports fast lookup by role and account status for admin governance queries
userSchema.index({ role: 1, status: 1 });

userSchema.methods.toSafeProfile = function toSafeProfile() {
  return {
    id: String(this._id),
    name: this.name,
    email: this.email,
    role: this.role,
    status: this.status,
    sellerApplicationStatus: this.sellerApplicationStatus,
    sellerRejectionReason: this.sellerRejectionReason || '',
    emailVerified: this.emailVerified,
    emailVerifiedAt: this.emailVerifiedAt,
    lastLoginAt: this.lastLoginAt,
    preferences: this.preferences,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const User = mongoose.model('User', userSchema);

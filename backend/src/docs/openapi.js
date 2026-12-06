export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Wanderwise API',
    version: '0.1.0',
    description:
      'Phase 1 Foundation API for Wanderwise: Authentication, Session Rotation, User Profile, RBAC, and Health Monitoring.',
  },
  servers: [
    {
      url: '/api/v1',
      description: 'Version 1 API Base Path',
    },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
      refreshCookie: {
        type: 'apiKey',
        in: 'cookie',
        name: 'ww_refresh_token',
      },
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          error: {
            type: 'object',
            properties: {
              code: { type: 'string', example: 'VALIDATION_ERROR' },
              message: { type: 'string' },
              details: { type: 'array', items: { type: 'object' } },
            },
          },
          requestId: { type: 'string' },
        },
      },
      UserProfile: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          email: { type: 'string', format: 'email' },
          role: { type: 'string', enum: ['CUSTOMER', 'SELLER', 'ADMIN'] },
          status: { type: 'string', enum: ['ACTIVE', 'SUSPENDED', 'DISABLED'] },
          sellerApplicationStatus: {
            type: 'string',
            enum: ['NONE', 'PENDING_VERIFICATION', 'VERIFIED', 'REJECTED'],
          },
          emailVerified: { type: 'boolean' },
          emailVerifiedAt: { type: 'string', format: 'date-time', nullable: true },
          lastLoginAt: { type: 'string', format: 'date-time', nullable: true },
          preferences: {
            type: 'object',
            properties: {
              theme: { type: 'string', enum: ['light', 'dark', 'system'] },
              travelStyles: { type: 'array', items: { type: 'string' } },
            },
          },
        },
      },
    },
  },
  paths: {
    '/health': {
      get: {
        tags: ['Health'],
        summary: 'Service readiness & database connectivity',
        responses: {
          200: { description: 'Service and database ready' },
          503: { description: 'Service alive but database not ready' },
        },
      },
    },
    '/health/live': {
      get: {
        tags: ['Health'],
        summary: 'Process liveness check',
        responses: { 200: { description: 'Process is alive' } },
      },
    },
    '/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Register a new Customer account',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name', 'email', 'password'],
                properties: {
                  name: { type: 'string', minLength: 2 },
                  email: { type: 'string', format: 'email' },
                  password: { type: 'string', minLength: 8 },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Customer registered; verification email sent' },
          400: { description: 'Validation error' },
          409: { description: 'Email already exists' },
        },
      },
    },
    '/auth/register-seller': {
      post: {
        tags: ['Auth'],
        summary: 'Submit a Seller registration request (unverified until Admin approval)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name', 'email', 'password'],
                properties: {
                  name: { type: 'string', minLength: 2 },
                  email: { type: 'string', format: 'email' },
                  password: { type: 'string', minLength: 8 },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Seller registered in PENDING_VERIFICATION state' },
          400: { description: 'Validation error' },
          409: { description: 'Email already exists' },
        },
      },
    },
    '/auth/verify-email': {
      post: {
        tags: ['Auth'],
        summary: 'Verify account email using 6-digit code',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'code'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  code: { type: 'string', pattern: '^\\d{6}$' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Email verified successfully' },
          400: { description: 'Invalid, expired, or already-used verification code' },
          429: { description: 'Rate limit or max verification attempts exceeded' },
        },
      },
    },
    '/auth/resend-verification': {
      post: {
        tags: ['Auth'],
        summary: 'Resend email verification code',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email'],
                properties: { email: { type: 'string', format: 'email' } },
              },
            },
          },
        },
        responses: {
          200: { description: 'Generic confirmation to prevent account enumeration' },
          429: { description: 'Rate limit exceeded' },
        },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Authenticate user and issue access JWT + HttpOnly refresh cookie',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  password: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Authenticated session created' },
          401: { description: 'Invalid credentials' },
          403: { description: 'Unverified, suspended, or disabled account' },
        },
      },
    },
    '/auth/refresh': {
      post: {
        tags: ['Auth'],
        summary: 'Rotate refresh token cookie and issue a fresh access token',
        security: [{ refreshCookie: [] }],
        parameters: [
          {
            in: 'header',
            name: 'X-CSRF-Token',
            required: true,
            schema: { type: 'string' },
          },
        ],
        responses: {
          200: { description: 'Session rotated' },
          401: { description: 'Missing, expired, invalid, or reused refresh token' },
          403: { description: 'CSRF validation failed or inactive account' },
        },
      },
    },
    '/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Revoke active refresh session and clear authentication cookies',
        responses: {
          200: { description: 'Logged out successfully' },
          403: { description: 'CSRF validation failed' },
        },
      },
    },
    '/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Return current authenticated user profile',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Authenticated user profile' },
          401: { description: 'Authentication required or token expired' },
        },
      },
    },
    '/auth/forgot-password': {
      post: {
        tags: ['Auth'],
        summary: 'Request password reset email',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email'],
                properties: { email: { type: 'string', format: 'email' } },
              },
            },
          },
        },
        responses: {
          200: { description: 'Generic confirmation preventing enumeration' },
          429: { description: 'Rate limit exceeded' },
        },
      },
    },
    '/auth/reset-password': {
      post: {
        tags: ['Auth'],
        summary: 'Reset password using single-use reset token and revoke active sessions',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['token', 'newPassword'],
                properties: {
                  token: { type: 'string' },
                  newPassword: { type: 'string', minLength: 8 },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Password reset and sessions revoked' },
          400: { description: 'Invalid, expired, or reused reset token' },
        },
      },
    },
    '/auth/change-password': {
      post: {
        tags: ['Auth'],
        summary: 'Change password for authenticated user',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['currentPassword', 'newPassword'],
                properties: {
                  currentPassword: { type: 'string' },
                  newPassword: { type: 'string', minLength: 8 },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Password updated and sessions revoked' },
          401: { description: 'Invalid current password or unauthenticated' },
        },
      },
    },
    '/users/me': {
      get: {
        tags: ['Users'],
        summary: 'Get authenticated user profile',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'User profile returned' } },
      },
      patch: {
        tags: ['Users'],
        summary: 'Update safe profile fields (name, non-sensitive preferences)',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Profile updated' } },
      },
    },
    '/destinations': {
      get: {
        tags: ['Destinations'],
        summary: 'Discover published destinations with search, filtering, sorting, and pagination',
        parameters: [
          { in: 'query', name: 'page', schema: { type: 'integer', default: 1 } },
          { in: 'query', name: 'limit', schema: { type: 'integer', default: 12 } },
          { in: 'query', name: 'q', schema: { type: 'string' } },
          { in: 'query', name: 'country', schema: { type: 'string' } },
          { in: 'query', name: 'state', schema: { type: 'string' } },
          { in: 'query', name: 'type', schema: { type: 'string' } },
          { in: 'query', name: 'category', schema: { type: 'string' } },
          { in: 'query', name: 'maxBudget', schema: { type: 'number' } },
          { in: 'query', name: 'bestTime', schema: { type: 'string' } },
          { in: 'query', name: 'sort', schema: { type: 'string', enum: ['featured', 'newest', 'name_asc', 'budget_asc'] } },
        ],
        responses: { 200: { description: 'Published destinations list' } },
      },
    },
    '/destinations/{slug}': {
      get: {
        tags: ['Destinations'],
        summary: 'Retrieve a published destination by slug',
        parameters: [{ in: 'path', name: 'slug', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Destination details and related destinations' },
          404: { description: 'Published destination not found' },
        },
      },
    },
    '/destinations/saved': {
      get: {
        tags: ['Saved Destinations'],
        summary: 'List saved destinations for the authenticated customer',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Saved destinations list' } },
      },
    },
    '/destinations/{destinationId}/save': {
      post: {
        tags: ['Saved Destinations'],
        summary: 'Save a published destination',
        security: [{ bearerAuth: [] }],
        parameters: [{ in: 'path', name: 'destinationId', required: true, schema: { type: 'string' } }],
        responses: { 201: { description: 'Destination saved' }, 409: { description: 'Already saved' } },
      },
      delete: {
        tags: ['Saved Destinations'],
        summary: 'Remove a saved destination',
        security: [{ bearerAuth: [] }],
        parameters: [{ in: 'path', name: 'destinationId', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Removed from saved' } },
      },
    },
    '/destinations/{destinationId}/saved-status': {
      get: {
        tags: ['Saved Destinations'],
        summary: 'Check whether a destination is saved by the authenticated customer',
        security: [{ bearerAuth: [] }],
        parameters: [{ in: 'path', name: 'destinationId', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Saved status boolean' } },
      },
    },
    '/admin/overview': {
      get: {
        tags: ['Admin Governance'],
        summary: 'Real database counts for admin overview',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Admin overview counts' }, 403: { description: 'Admin role required' } },
      },
    },
    '/admin/destinations': {
      get: { tags: ['Admin Destinations'], summary: 'List all destinations for governance', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Destination list' } } },
      post: { tags: ['Admin Destinations'], summary: 'Create a destination', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Created' } } },
    },
    '/admin/destinations/{id}': {
      get: { tags: ['Admin Destinations'], summary: 'Get destination by ID', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Destination record' } } },
      patch: { tags: ['Admin Destinations'], summary: 'Update destination', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Updated' } } },
      delete: { tags: ['Admin Destinations'], summary: 'Archive or delete draft destination', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Archived or deleted' } } },
    },
    '/admin/destinations/{id}/publish': {
      patch: { tags: ['Admin Destinations'], summary: 'Publish destination', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Published' } } },
    },
    '/admin/destinations/{id}/reject': {
      patch: { tags: ['Admin Destinations'], summary: 'Reject destination with reason', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Rejected' } } },
    },
    '/admin/destinations/{id}/archive': {
      patch: { tags: ['Admin Destinations'], summary: 'Archive destination', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Archived' } } },
    },
    '/admin/media/destinations': {
      post: { tags: ['Admin Media'], summary: 'Upload destination image (Cloudinary or mock adapter)', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Uploaded' } } },
      delete: { tags: ['Admin Media'], summary: 'Delete unused destination media asset', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Deleted' } } },
    },
    '/admin/users': {
      get: { tags: ['Admin Users'], summary: 'List/search/filter platform users', security: [{ bearerAuth: [] }], responses: { 200: { description: 'User list' } } },
    },
    '/admin/users/{id}/status': {
      patch: { tags: ['Admin Users'], summary: 'Suspend, reactivate, or disable a user account', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Status updated' } } },
    },
    '/admin/sellers/verifications': {
      get: { tags: ['Admin Sellers'], summary: 'List seller verification queue and history', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Seller verifications' } } },
    },
    '/admin/sellers/{id}/approve': {
      patch: { tags: ['Admin Sellers'], summary: 'Approve seller verification', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Seller approved' } } },
    },
    '/admin/sellers/{id}/reject': {
      patch: { tags: ['Admin Sellers'], summary: 'Reject seller verification with reason', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Seller rejected' } } },
    },
    '/admin/audit-logs': {
      get: { tags: ['Admin Audit Logs'], summary: 'Query immutable server-side audit logs', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Audit logs' } } },
    },
    '/admin/sellers/{id}/documents/{docId}': {
      get: { tags: ['Admin Sellers'], summary: 'Authorized private verification document access', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Authorized document access' } } },
    },
    '/admin/listings': {
      get: { tags: ['Admin Moderation'], summary: 'List marketplace listings for moderation', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Listings list' } } },
    },
    '/admin/listings/{id}/approve': {
      patch: { tags: ['Admin Moderation'], summary: 'Approve and publish listing', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Approved' } } },
    },
    '/admin/listings/{id}/reject': {
      patch: { tags: ['Admin Moderation'], summary: 'Reject listing with reason', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Rejected' } } },
    },
    '/admin/listings/{id}/suspend': {
      patch: { tags: ['Admin Moderation'], summary: 'Suspend published listing with reason', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Suspended' } } },
    },
    '/admin/listings/{id}/reinstate': {
      patch: { tags: ['Admin Moderation'], summary: 'Reinstate suspended listing', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Reinstated' } } },
    },
    '/seller/profile': {
      get: { tags: ['Seller Portal'], summary: 'Get or initialize seller profile', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Seller profile' } } },
      put: { tags: ['Seller Portal'], summary: 'Update business profile and optionally submit for verification', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Updated' } } },
    },
    '/seller/verification-documents': {
      post: { tags: ['Seller Portal'], summary: 'Upload private seller verification document', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Uploaded' } } },
    },
    '/seller/verification-documents/{id}': {
      delete: { tags: ['Seller Portal'], summary: 'Delete verification document', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Deleted' } } },
    },
    '/seller/verification-status': {
      get: { tags: ['Seller Portal'], summary: 'Retrieve seller verification status and review history', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Verification status' } } },
    },
    '/seller/dashboard': {
      get: { tags: ['Seller Portal'], summary: 'Real seller counts and recent activity', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Dashboard counts' } } },
    },
    '/seller/analytics': {
      get: { tags: ['Seller Portal'], summary: 'Real listing views, inquiries, and booking request analytics', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Analytics data' } } },
    },
    '/seller/listings': {
      get: { tags: ['Seller Listings'], summary: 'List owned listings', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Seller listings' } } },
      post: { tags: ['Seller Listings'], summary: 'Create draft listing (verified sellers only)', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Draft created' }, 403: { description: 'Seller not verified' } } },
    },
    '/seller/listings/{id}/submit': {
      post: { tags: ['Seller Listings'], summary: 'Submit listing for moderation', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Submitted' } } },
    },
    '/seller/inquiries': {
      get: { tags: ['Seller Requests'], summary: 'List inquiries addressed to seller', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Inquiries' } } },
    },
    '/seller/inquiries/{id}/respond': {
      post: { tags: ['Seller Requests'], summary: 'Respond to customer inquiry', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Response saved' } } },
    },
    '/seller/booking-requests': {
      get: { tags: ['Seller Requests'], summary: 'List incoming booking requests', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Booking requests' } } },
    },
    '/seller/booking-requests/{id}/respond': {
      post: { tags: ['Seller Requests'], summary: 'Accept or reject a pending booking request', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Responded' } } },
    },
    '/marketplace/listings': {
      get: { tags: ['Marketplace'], summary: 'Browse published listings from verified active sellers', responses: { 200: { description: 'Listings' } } },
    },
    '/marketplace/listings/{slug}': {
      get: { tags: ['Marketplace'], summary: 'Get published listing details', responses: { 200: { description: 'Listing detail' } } },
    },
    '/marketplace/categories': {
      get: { tags: ['Marketplace'], summary: 'Get marketplace categories with published counts', responses: { 200: { description: 'Categories' } } },
    },
    '/marketplace/sellers/{sellerId}': {
      get: { tags: ['Marketplace'], summary: 'Get public verified seller summary', responses: { 200: { description: 'Seller summary' } } },
    },
    '/marketplace/listings/{listingId}/inquiries': {
      post: { tags: ['Marketplace'], summary: 'Submit customer inquiry for published listing', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Inquiry created' } } },
    },
    '/marketplace/listings/{listingId}/booking-requests': {
      post: { tags: ['Marketplace'], summary: 'Submit non-binding booking request (no payment/confirmation)', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Request submitted' } } },
    },
    '/customer/inquiries': {
      get: { tags: ['Customer Marketplace'], summary: 'List customer inquiries', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Inquiries' } } },
    },
    '/customer/inquiries/{id}/close': {
      post: { tags: ['Customer Marketplace'], summary: 'Close customer inquiry', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Closed' } } },
    },
    '/customer/booking-requests': {
      get: { tags: ['Customer Marketplace'], summary: 'List customer booking requests', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Booking requests' } } },
    },
    '/customer/booking-requests/{id}/cancel': {
      post: { tags: ['Customer Marketplace'], summary: 'Cancel pending booking request', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Cancelled' } } },
    },
    '/notifications': {
      get: { tags: ['Notifications'], summary: 'List user notifications', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Notifications' } } },
    },
    '/notifications/{id}/read': {
      patch: { tags: ['Notifications'], summary: 'Mark notification read', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Marked read' } } },
    },
    '/trips': {
      post: { tags: ['Trips'], summary: 'Create a trip (supports DRAFT without dates)', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Trip created' } } },
      get: { tags: ['Trips'], summary: 'List trips owned by or shared with current customer', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Trips list' } } },
    },
    '/trips/{tripId}': {
      get: { tags: ['Trips'], summary: 'Get trip details, budget summary, and itinerary overview', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Trip detail' } } },
      patch: { tags: ['Trips'], summary: 'Update trip details (OWNER only; reconciles itinerary days)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Trip updated' } } },
      delete: { tags: ['Trips'], summary: 'Permanently delete trip (OWNER only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Trip deleted' } } },
    },
    '/trips/{tripId}/archive': {
      post: { tags: ['Trips'], summary: 'Archive trip (OWNER only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Trip archived' } } },
    },
    '/trips/{tripId}/restore': {
      post: { tags: ['Trips'], summary: 'Restore archived trip (OWNER only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Trip restored' } } },
    },
    '/trips/{tripId}/budget': {
      get: { tags: ['Trips'], summary: 'Get trip budget summary (currency-safe)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Budget summary' } } },
      patch: { tags: ['Trips'], summary: 'Update trip budget configuration (OWNER only)', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Budget updated' } } },
    },
    '/trips/{tripId}/itinerary': {
      get: { tags: ['Itinerary'], summary: 'Get day-wise itinerary and activities', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Itinerary' } } },
    },
    '/trips/{tripId}/itinerary/generate-days': {
      post: { tags: ['Itinerary'], summary: 'Generate or synchronize itinerary days from trip dates', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Days generated' } } },
    },
    '/trips/{tripId}/itinerary/days/{dayId}': {
      patch: { tags: ['Itinerary'], summary: 'Update itinerary day title, description, or notes', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Day updated' } } },
    },
    '/trips/{tripId}/itinerary/activities': {
      post: { tags: ['Itinerary'], summary: 'Add activity (custom, published destination, or published listing)', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Activity added with conflict warnings if overlapping' } } },
    },
    '/trips/{tripId}/itinerary/activities/{activityId}': {
      patch: { tags: ['Itinerary'], summary: 'Update itinerary activity', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Activity updated' } } },
      delete: { tags: ['Itinerary'], summary: 'Delete itinerary activity', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Activity deleted' } } },
    },
    '/trips/{tripId}/itinerary/days/{dayId}/reorder': {
      post: { tags: ['Itinerary'], summary: 'Reorder activities within a day', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Activities reordered' } } },
    },
    '/trips/{tripId}/itinerary/activities/{activityId}/move': {
      post: { tags: ['Itinerary'], summary: 'Move activity to another itinerary day', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Activity moved' } } },
    },
    '/trips/{tripId}/members': {
      get: { tags: ['Trip Collaboration'], summary: 'List trip members and pending invitations', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Members and invitations' } } },
    },
    '/trips/{tripId}/invitations': {
      post: { tags: ['Trip Collaboration'], summary: 'Invite registered user by email (OWNER only)', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Invitation sent' } } },
    },
    '/trips/invitations/mine': {
      get: { tags: ['Trip Collaboration'], summary: 'List pending trip invitations for current user', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Pending invitations' } } },
    },
    '/trips/invitations/{invitationId}/accept': {
      post: { tags: ['Trip Collaboration'], summary: 'Accept trip invitation by ID', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Invitation accepted' } } },
    },
    '/trips/invitations/{invitationId}/reject': {
      post: { tags: ['Trip Collaboration'], summary: 'Reject trip invitation by ID', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Invitation rejected' } } },
    },
    '/trips/invitations/accept-token': {
      post: { tags: ['Trip Collaboration'], summary: 'Accept trip invitation by token', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Invitation accepted' } } },
    },
    '/trips/{tripId}/comments': {
      get: { tags: ['Trip Comments'], summary: 'List trip collaboration comments', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Comments' } } },
      post: { tags: ['Trip Comments'], summary: 'Create trip comment or reply', security: [{ bearerAuth: [] }], responses: { 201: { description: 'Comment created' } } },
    },
    '/trips/{tripId}/comments/{commentId}': {
      patch: { tags: ['Trip Comments'], summary: 'Edit own trip comment', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Comment updated' } } },
      delete: { tags: ['Trip Comments'], summary: 'Delete own comment or moderate as OWNER', security: [{ bearerAuth: [] }], responses: { 200: { description: 'Comment deleted' } } },
    },
  },
};

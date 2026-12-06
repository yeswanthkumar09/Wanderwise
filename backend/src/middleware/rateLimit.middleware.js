import rateLimit from 'express-rate-limit';

function buildLimiter({ windowMs, max, code, message }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        success: false,
        error: {
          code,
          message,
        },
        ...(req.requestId ? { requestId: req.requestId } : {}),
      });
    },
  });
}

export function createAuthRateLimiters(overrides = {}) {
  const isTest = process.env.NODE_ENV === 'test';

  return {
    loginLimiter: buildLimiter({
      windowMs: overrides.loginWindowMs ?? 15 * 60 * 1000,
      max: overrides.loginMax ?? (isTest ? 50 : 10),
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many login attempts. Please try again later.',
    }),
    registerLimiter: buildLimiter({
      windowMs: overrides.registerWindowMs ?? 60 * 60 * 1000,
      max: overrides.registerMax ?? (isTest ? 50 : 10),
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many registration requests. Please try again later.',
    }),
    verificationLimiter: buildLimiter({
      windowMs: overrides.verificationWindowMs ?? 15 * 60 * 1000,
      max: overrides.verificationMax ?? (isTest ? 5 : 5),
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many verification requests. Please wait before trying again.',
    }),
    recoveryLimiter: buildLimiter({
      windowMs: overrides.recoveryWindowMs ?? 15 * 60 * 1000,
      max: overrides.recoveryMax ?? (isTest ? 5 : 5),
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many password recovery requests. Please try again later.',
    }),
    generalLimiter: buildLimiter({
      windowMs: overrides.generalWindowMs ?? 15 * 60 * 1000,
      max: overrides.generalMax ?? (isTest ? 1000 : 300),
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests from this client. Please slow down.',
    }),
  };
}

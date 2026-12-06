import { AppError } from '../utils/AppError.js';

/**
 * Validates req.body, req.query, and req.params against Zod schemas.
 */
export function validateRequest(schemas = {}) {
  return function zodValidationMiddleware(req, _res, next) {
    const issues = [];

    if (schemas.params) {
      const parsed = schemas.params.safeParse(req.params);
      if (!parsed.success) {
        issues.push(
          ...parsed.error.issues.map((i) => ({
            location: 'params',
            field: i.path.join('.') || 'params',
            message: i.message,
          }))
        );
      } else {
        req.params = parsed.data;
      }
    }

    if (schemas.query) {
      const parsed = schemas.query.safeParse(req.query);
      if (!parsed.success) {
        issues.push(
          ...parsed.error.issues.map((i) => ({
            location: 'query',
            field: i.path.join('.') || 'query',
            message: i.message,
          }))
        );
      } else {
        req.query = parsed.data;
      }
    }

    if (schemas.body) {
      const parsed = schemas.body.safeParse(req.body);
      if (!parsed.success) {
        issues.push(
          ...parsed.error.issues.map((i) => ({
            location: 'body',
            field: i.path.join('.') || 'body',
            message: i.message,
          }))
        );
      } else {
        req.body = parsed.data;
      }
    }

    if (issues.length > 0) {
      return next(
        new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', issues)
      );
    }

    return next();
  };
}

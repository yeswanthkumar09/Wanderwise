import { ZodError } from 'zod';
import { AppError } from '../utils/AppError.js';
import { logger } from '../utils/logger.js';

export function notFoundHandler(req, _res, next) {
  next(
    new AppError(
      404,
      'ROUTE_NOT_FOUND',
      `Endpoint ${req.method} ${req.originalUrl} does not exist`
    )
  );
}

export function errorHandler(err, req, res, _next) {
  const isProduction = process.env.NODE_ENV === 'production';
  const requestId = req.requestId;

  let statusCode = 500;
  let code = 'INTERNAL_SERVER_ERROR';
  let message = 'An unexpected error occurred';
  let details;

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    code = err.code;
    message = err.message;
    details = err.details;
  } else if (err instanceof ZodError) {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    message = 'Request validation failed';
    details = err.issues.map((issue) => ({
      field: issue.path.join('.') || 'body',
      message: issue.message,
    }));
  } else if (err?.type === 'entity.parse.failed') {
    statusCode = 400;
    code = 'INVALID_JSON';
    message = 'Malformed JSON request payload';
  } else if (err?.code === 11000) {
    statusCode = 409;
    code = 'DUPLICATE_RESOURCE';
    message = 'A resource with the supplied unique identifier already exists';
  } else if (err?.name === 'VersionError') {
    statusCode = 409;
    code = 'CONCURRENT_MODIFICATION';
    message = 'This record was modified by another request. Please refresh and try again.';
  } else if (err?.name === 'ValidationError') {
    statusCode = 400;
    code = 'DATABASE_VALIDATION_ERROR';
    message = 'Submitted data failed database schema validation';
  } else if (err?.name === 'CastError') {
    statusCode = 400;
    code = 'INVALID_IDENTIFIER';
    message = 'Malformed resource identifier';
  }

  if (statusCode >= 500) {
    logger.error(
      {
        requestId,
        method: req.method,
        path: req.originalUrl,
        errName: err?.name,
        errMessage: err?.message,
        ...(isProduction ? {} : { stack: err?.stack }),
      },
      'Unhandled server error'
    );
  } else {
    logger.warn(
      {
        requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode,
        code,
      },
      'Operational request error'
    );
  }

  const payload = {
    success: false,
    error: {
      code,
      message,
      ...(details ? { details } : {}),
    },
    ...(requestId ? { requestId } : {}),
  };

  if (!isProduction && statusCode >= 500 && err?.stack) {
    payload.error.debugStack = err.stack;
  }

  res.status(statusCode).json(payload);
}

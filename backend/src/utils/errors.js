export class AppError extends Error {
  constructor(statusCode, code, message, details = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const Errors = {
  validation: (message, details = null) =>
    new AppError(400, 'VALIDATION_ERROR', message, details),
  unauthorized: (message = 'Authentication required.') =>
    new AppError(401, 'UNAUTHORIZED', message),
  forbidden: (message = 'You do not have permission to perform this action.') =>
    new AppError(403, 'FORBIDDEN', message),
  notFound: (message = 'Requested resource was not found.') =>
    new AppError(404, 'NOT_FOUND', message),
  conflict: (message, details = null) =>
    new AppError(409, 'CONFLICT', message, details),
  internal: (message = 'An unexpected server error occurred.') =>
    new AppError(500, 'INTERNAL_ERROR', message)
};

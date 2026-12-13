// Errors the API sends to clients. Shape: { error: { code, message, details? } }
export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message, details) => new ApiError(400, "BAD_REQUEST", message, details);
export const validationError = (details, message = "Please correct the highlighted fields.") => new ApiError(400, "VALIDATION_ERROR", message, details);
export const unauthorized = (message = "Please sign in again.") => new ApiError(401, "UNAUTHORIZED", message);
export const forbidden = (message = "You do not have permission to do this.") => new ApiError(403, "FORBIDDEN", message);
export const notFound = (what = "Record") => new ApiError(404, "NOT_FOUND", `${what} not found.`);
export const conflict = (message, details) => new ApiError(409, "CONFLICT", message, details);
export const locked = (message) => new ApiError(423, "LOCKED", message);

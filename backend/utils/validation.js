const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const VALID_STATUSES = ['Pending', 'Completed'];

export class ValidationError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'ValidationError';
    this.statusCode = statusCode;
  }
}

export class NotFoundError extends Error {
  constructor(message) {
    super(message);
    this.name = 'NotFoundError';
    this.statusCode = 404;
  }
}

export function isValidUUID(value) {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export function assertValidUUID(value, fieldName = 'id') {
  if (!isValidUUID(value)) {
    throw new ValidationError(`Invalid ${fieldName}: must be a valid UUID.`);
  }
  return value.trim();
}

export function normalizeOptionalString(value) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function assertRequiredString(value, fieldName) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ValidationError(`${fieldName} is required and cannot be empty.`);
  }
  return value.trim();
}

export function validateOptionalEmail(email) {
  const normalized = normalizeOptionalString(email);
  if (normalized === undefined || normalized === null) {
    return normalized;
  }
  if (!EMAIL_REGEX.test(normalized)) {
    throw new ValidationError('Invalid email address format.');
  }
  return normalized;
}

/**
 * Validates and normalizes a date string to YYYY-MM-DD.
 * Accepts YYYY-MM-DD or an ISO-8601 date-time string.
 */
export function normalizeAndValidateDate(value, fieldName = 'due_date') {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ValidationError(`${fieldName} is required (format: YYYY-MM-DD).`);
  }

  const raw = value.trim();
  const datePartMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T)/);
  if (!datePartMatch) {
    throw new ValidationError(
      `Invalid ${fieldName} "${raw}". Use YYYY-MM-DD format (for example, 2026-12-20).`
    );
  }

  const year = Number(datePartMatch[1]);
  const month = Number(datePartMatch[2]);
  const day = Number(datePartMatch[3]);

  const parsed = new Date(Date.UTC(year, month - 1, day));
  const isValidCalendarDate =
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day;

  if (!isValidCalendarDate) {
    throw new ValidationError(`Invalid calendar date "${raw}" for ${fieldName}.`);
  }

  return `${datePartMatch[1]}-${datePartMatch[2]}-${datePartMatch[3]}`;
}

export function validateStatus(status, defaultStatus = 'Pending') {
  if (status === undefined || status === null || status === '') {
    return defaultStatus;
  }
  const normalized = String(status).trim();
  const matched = VALID_STATUSES.find(
    (allowed) => allowed.toLowerCase() === normalized.toLowerCase()
  );
  if (!matched) {
    throw new ValidationError(
      `Invalid status "${status}". Allowed values: ${VALID_STATUSES.join(', ')}.`
    );
  }
  return matched;
}

export function getTodayDateString() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isFollowupOverdue(followup, today = getTodayDateString()) {
  return (
    followup &&
    followup.status === 'Pending' &&
    typeof followup.due_date === 'string' &&
    followup.due_date < today
  );
}

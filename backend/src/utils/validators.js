import { Errors } from './errors.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const normalizeEmail = (value) => {
  if (typeof value !== 'string') return '';
  return value.trim().toLowerCase();
};

export const assertValidEmail = (value, fieldName = 'email') => {
  const email = normalizeEmail(value);
  if (!email || !EMAIL_REGEX.test(email)) {
    throw Errors.validation(`Please provide a valid ${fieldName}.`, { field: fieldName });
  }
  return email;
};

export const assertNonEmptyString = (value, fieldName, { min = 1, max = 200 } = {}) => {
  if (typeof value !== 'string') {
    throw Errors.validation(`${fieldName} is required.`, { field: fieldName });
  }
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw Errors.validation(
      `${fieldName} must be between ${min} and ${max} characters.`,
      { field: fieldName }
    );
  }
  return trimmed;
};

export const assertValidPassword = (value) => {
  if (typeof value !== 'string' || value.length < 8 || value.length > 128) {
    throw Errors.validation('Password must be between 8 and 128 characters.', {
      field: 'password'
    });
  }
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) {
    throw Errors.validation('Password must contain at least one letter and one number.', {
      field: 'password'
    });
  }
  return value;
};

/**
 * Normalizes Indian mobile numbers to +91XXXXXXXXXX when 10 digits or +91/91 prefixed.
 * Also supports international E.164 format (+[country][number]) for future expansion.
 */
export const normalizePhoneIN = (value) => {
  if (value === undefined || value === null || String(value).trim() === '') {
    return null;
  }
  const compact = String(value).replace(/[\s()-]/g, '');

  if (/^[6-9]\d{9}$/.test(compact)) {
    return `+91${compact}`;
  }
  if (/^91[6-9]\d{9}$/.test(compact)) {
    return `+${compact}`;
  }
  if (/^\+91[6-9]\d{9}$/.test(compact)) {
    return compact;
  }
  if (/^\+[1-9]\d{7,14}$/.test(compact)) {
    return compact;
  }

  throw Errors.validation(
    'Phone number must be a valid Indian (+91) 10-digit mobile number or international E.164 number.',
    { field: 'phone' }
  );
};

export const assertSafeHttpUrl = (value, fieldName = 'url') => {
  if (value === undefined || value === null || String(value).trim() === '') {
    return null;
  }
  try {
    const parsed = new URL(String(value).trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Invalid scheme');
    }
    return parsed.toString();
  } catch {
    throw Errors.validation(`${fieldName} must be a valid http or https URL.`, {
      field: fieldName
    });
  }
};

export const isValidUuid = (value) => typeof value === 'string' && UUID_REGEX.test(value);

export const assertOptionalString = (value, fieldName, { max = 1000 } = {}) => {
  if (value === undefined || value === null || String(value).trim() === '') {
    return null;
  }
  const trimmed = String(value).trim();
  if (trimmed.length > max) {
    throw Errors.validation(`${fieldName} must be at most ${max} characters.`, {
      field: fieldName
    });
  }
  return trimmed;
};

export const assertValidDate = (value, fieldName = 'weddingDate') => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    throw Errors.validation(`${fieldName} must be in YYYY-MM-DD format.`, {
      field: fieldName
    });
  }
  const parsed = new Date(`${value.trim()}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw Errors.validation(`${fieldName} is not a valid calendar date.`, {
      field: fieldName
    });
  }
  return value.trim();
};

export const assertIntegerInRange = (value, fieldName, { min, max }) => {
  const num = Number(value);
  if (!Number.isInteger(num) || num < min || num > max) {
    throw Errors.validation(
      `${fieldName} must be a whole number between ${min} and ${max}.`,
      { field: fieldName }
    );
  }
  return num;
};

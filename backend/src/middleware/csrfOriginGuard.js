import { env } from '../config/env.js';
import { Errors } from '../utils/errors.js';

const extractOrigin = (rawUrl) => {
  try {
    return new URL(rawUrl).origin;
  } catch {
    return null;
  }
};

/**
 * Protects cookie-authenticated state-changing endpoints against cross-site request forgery.
 * Verifies Origin (or Referer fallback) against allowlisted FRONTEND_URL when present.
 */
export const requireAllowedOriginForCookies = (req, _res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return next();
  }

  // Only enforce when browser sends Origin or Referer
  const originHeader = req.headers.origin;
  const refererHeader = req.headers.referer;

  if (!originHeader && !refererHeader) {
    return next();
  }

  const requestOrigin = originHeader
    ? extractOrigin(originHeader)
    : extractOrigin(refererHeader);

  if (!requestOrigin || !env.frontendUrls.includes(requestOrigin)) {
    return next(Errors.forbidden('Request origin is not permitted.'));
  }

  return next();
};

import rateLimit from 'express-rate-limit';

const buildLimitHandler = (message) => (_req, res) => {
  res.status(429).json({
    error: {
      code: 'RATE_LIMITED',
      message,
      details: null
    }
  });
};

export const createRateLimiters = () => {
  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    handler: buildLimitHandler('Too many requests. Please try again in a minute.')
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    handler: buildLimitHandler(
      'Too many authentication attempts. Please wait 15 minutes and try again.'
    )
  });

  const invitationLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 25,
    standardHeaders: true,
    legacyHeaders: false,
    handler: buildLimitHandler(
      'Too many invitation requests. Please wait a few minutes and try again.'
    )
  });

  return { apiLimiter, authLimiter, invitationLimiter };
};

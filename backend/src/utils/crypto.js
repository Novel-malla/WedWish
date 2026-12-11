import crypto from 'node:crypto';
import { env } from '../config/env.js';

export const generateSecureToken = (byteLength = 32) =>
  crypto.randomBytes(byteLength).toString('base64url');

export const hashToken = (rawToken) =>
  crypto.createHash('sha256').update(String(rawToken)).digest('hex');

export const generateInviteCode = (byteLength = 9) =>
  crypto.randomBytes(byteLength).toString('base64url'); // 12 URL-safe chars (~72 bits entropy)

export const getGuestCookieOptions = () => {
  const maxAgeMs = env.guestSessionDays * 24 * 60 * 60 * 1000;
  return {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: env.isProduction ? 'none' : 'lax',
    path: '/',
    maxAge: maxAgeMs
  };
};

export const getClearGuestCookieOptions = () => ({
  httpOnly: true,
  secure: env.isProduction,
  sameSite: env.isProduction ? 'none' : 'lax',
  path: '/'
});

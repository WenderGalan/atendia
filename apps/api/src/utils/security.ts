import { randomBytes, createHmac, timingSafeEqual, createHash } from 'node:crypto';
import { config } from '../config.js';
export function sign(value: string) {
  return createHmac('sha256', config.COOKIE_SECRET).update(value).digest('hex');
}
export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export function sessionToken(userId: string) {
  const expires = Date.now() + 7 * 86400000;
  const nonce = randomBytes(12).toString('hex');
  const data = `${userId}.${expires}.${nonce}`;
  return `${data}.${sign(data)}`;
}
export function tokenHash(token: string) {
  return createHash('sha256').update(token).digest('hex');
}
export function verifySession(token: string | undefined) {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 4) return null;
  const data = parts.slice(0, 3).join('.');
  if (!safeEqual(sign(data), parts[3]) || Number(parts[1]) < Date.now()) return null;
  return parts[0];
}

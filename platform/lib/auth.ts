import { createHash, randomBytes, scrypt as derive, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { cookies } from 'next/headers';
import { db } from './db';

const scrypt = promisify(derive);
export const cookieName = 'libsearch_session';
export const sessionSeconds = 60 * 60 * 24 * 7;
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const hash = await scrypt(password, salt, 64) as Buffer;
  return `${salt}:${hash.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':');
  const expected = Buffer.from(hash, 'hex');
  const actual = await scrypt(password, salt, 64) as Buffer;
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function newSession(userId: string) {
  const token = randomBytes(32).toString('hex');
  await db.session.create({ data: {
    id: digest(token), userId, expiresAt: new Date(Date.now() + sessionSeconds * 1000),
  } });
  return token;
}

export async function currentUser() {
  const token = (await cookies()).get(cookieName)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const row = await db.session.findUnique({
    where: { id: digest(token) },
    select: { expiresAt: true, user: { select: { id: true, name: true, email: true, role: true } } },
  });
  return row && row.expiresAt > new Date() ? row.user : null;
}

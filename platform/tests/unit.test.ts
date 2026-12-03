import { describe, expect, test } from 'vitest';
import { digest, hashPassword, verifyPassword } from '../lib/auth';
import { tr } from '../locales';

describe('account secrets', () => {
  test('salted password hashes verify their own password', async () => {
    const password = 'unguessable test phrase';
    const stored = await hashPassword(password);
    expect(stored).not.toContain(password);
    expect(await hashPassword(password)).not.toBe(stored);
    expect(await verifyPassword(password, stored)).toBe(true);
    expect(await verifyPassword('incorrect password', stored)).toBe(false);
  });
  test('session token digests are deterministic and not the original token', () => {
    expect(digest('opaque-token')).toMatch(/^[a-f0-9]{64}$/);
    expect(digest('opaque-token')).toBe(digest('opaque-token'));
    expect(digest('different-token')).not.toBe(digest('opaque-token'));
  });
});
test('supported locale choices', () => {
  expect(['kk','ru','en'].map(lang=>tr(lang as 'kk'|'ru'|'en','Кітап','Книга','Book'))).toEqual(['Кітап','Книга','Book']);
});

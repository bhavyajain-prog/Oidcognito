import crypto from 'node:crypto';
import { TTL } from '../config.ts';
import { getKeys } from './keys.ts';
import type { Realm } from './realm.ts';
import type { User } from '../types.ts';

const b64u = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
export const rand = () => crypto.randomBytes(24).toString('base64url');
export const refreshTokens = new Map<string, { realm: string; sub: string; aud: string; scope: string }>(); // in memory: restart = log in again

const sign = (slug: string, payload: object) => {
  const { privateKey, kid } = getKeys(slug);
  const data = `${b64u({ alg: 'RS256', typ: 'JWT', kid })}.${b64u(payload)}`;
  return `${data}.${crypto.sign('sha256', Buffer.from(data), privateKey).toString('base64url')}`;
};

export const verify = (slug: string, jwt: string): Record<string, unknown> | null => {
  const { publicKey } = getKeys(slug);
  const [h, p, s] = (jwt || '').split('.');
  if (!s || !crypto.verify('sha256', Buffer.from(`${h}.${p}`), publicKey, Buffer.from(s, 'base64url'))) return null;
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
  return payload.exp > Date.now() / 1000 ? payload : null;
};

// Claim shape lives here today; this is the seam where dialects plug in (see docs/DESIGN.md).
const userClaims = (u: User) => ({
  name: u.name, email: u.email, email_verified: true, preferred_username: u.email || u.sub,
  roles: u.roles || [], role: (u.roles || [])[0], ...u.claims, sub: u.sub,
});

export const issue = (realm: Realm, u: User, aud: string, scope: string, nonce?: string | null) => {
  const now = Math.floor(Date.now() / 1000);
  const base = { ...userClaims(u), iss: realm.issuer, aud, iat: now, exp: now + TTL, auth_time: now };
  const refresh = rand();
  refreshTokens.set(refresh, { realm: realm.slug, sub: u.sub, aud, scope });
  return {
    access_token: sign(realm.slug, { ...base, scope }), id_token: sign(realm.slug, nonce ? { ...base, nonce } : base),
    refresh_token: refresh, token_type: 'Bearer', expires_in: TTL, scope,
  };
};

// Full auth-code + PKCE flow against a real server process. Run: node --test
import { test, before, after } from 'node:test';
import assert from 'node:assert';
import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const PORT = 5999, BASE = `http://127.0.0.1:${PORT}`;
let proc: ChildProcess;
before(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oidc-'));
  proc = spawn('node', [path.join(import.meta.dirname, '..', 'src', 'server.ts')], { env: { ...process.env, PORT: String(PORT), DATA_DIR: dir }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { await fetch(BASE); return; } catch { await new Promise((r) => setTimeout(r, 100)); } }
});
after(() => proc.kill());

test('login as a chosen user, verify token, refresh, logout', async () => {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const cb = 'http://localhost:3000/cb';
  const auth = new URLSearchParams({ response_type: 'code', client_id: 'app', redirect_uri: cb, scope: 'openid', state: 's1', nonce: 'n1', code_challenge: challenge, code_challenge_method: 'S256' });

  const picker = await (await fetch(`${BASE}/authorize?${auth}`)).text();
  assert.match(picker, /Alice Admin/); assert.match(picker, /Carol Viewer/);

  auth.set('sub', 'alice');
  const r = await fetch(`${BASE}/pick?${auth}`, { redirect: 'manual' });
  const back = new URL(r.headers.get('location')!);
  assert.equal(back.origin + back.pathname, cb); assert.equal(back.searchParams.get('state'), 's1');

  const tok = (body: Record<string, string>) => fetch(`${BASE}/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
  const code = back.searchParams.get('code')!;
  assert.equal((await tok({ grant_type: 'authorization_code', code: 'nope', redirect_uri: cb })).status, 400);
  // wrong verifier burns the code; fetch a fresh one for the happy path
  assert.equal((await tok({ grant_type: 'authorization_code', code, redirect_uri: cb, code_verifier: 'wrong' })).status, 400);
  const r2 = await fetch(`${BASE}/pick?${auth}`, { redirect: 'manual' });
  const code2 = new URL(r2.headers.get('location')!).searchParams.get('code')!;
  const t = await (await tok({ grant_type: 'authorization_code', code: code2, redirect_uri: cb, code_verifier: verifier })).json();

  const jwk = (await (await fetch(`${BASE}/jwks`)).json()).keys[0];
  const [h, p, s] = t.id_token.split('.');
  assert.ok(crypto.verify('sha256', Buffer.from(`${h}.${p}`), crypto.createPublicKey({ key: jwk as crypto.JsonWebKey, format: 'jwk' }), Buffer.from(s, 'base64url')));
  const claims = JSON.parse(Buffer.from(p, 'base64url').toString());
  assert.deepEqual([claims.sub, claims.roles, claims.nonce, claims.aud, claims.iss], ['alice', ['admin'], 'n1', 'app', BASE]);

  const info = await (await fetch(`${BASE}/userinfo`, { headers: { authorization: `Bearer ${t.access_token}` } })).json();
  assert.equal(info.email, 'alice@example.test');

  const t2 = await (await tok({ grant_type: 'refresh_token', refresh_token: t.refresh_token })).json();
  assert.ok(t2.id_token);

  const lo = await fetch(`${BASE}/logout?post_logout_redirect_uri=${encodeURIComponent('http://localhost:3000/')}&state=x`, { redirect: 'manual' });
  assert.equal(lo.headers.get('location'), 'http://localhost:3000/?state=x');
});

test('prompt=none returns login_required', async () => {
  const q = new URLSearchParams({ response_type: 'code', client_id: 'app', redirect_uri: 'http://localhost:3000/cb', prompt: 'none', state: 'z' });
  const r = await fetch(`${BASE}/authorize?${q}`, { redirect: 'manual' });
  assert.match(r.headers.get('location')!, /error=login_required/);
});

test('realms: own users, own issuer, own key, slug-only names', async () => {
  const put = (p: string, body?: object) => fetch(`${BASE}${p}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  for (const bad of ['Shop', 'a_b', 'a--b', '-a', 'a-', 'x'.repeat(64), 'a.b']) assert.equal((await put(`/api/realms/${bad}`)).status, 400, bad);
  assert.equal((await put('/api/realms/shop-admin')).status, 200);
  assert.equal((await put('/api/realms/shop-admin/users/zed', { sub: 'zed', name: 'Zed Only', roles: ['owner'], claims: {} })).status, 200);
  assert.deepEqual(await (await fetch(`${BASE}/api/realms`)).json(), ['default', 'shop-admin']);

  const base = `${BASE}/realms/shop-admin`;
  const disc = await (await fetch(`${base}/.well-known/openid-configuration`)).json();
  assert.equal(disc.issuer, base);

  const q = new URLSearchParams({ response_type: 'code', client_id: 'app', redirect_uri: 'http://localhost:5173/cb', state: 's' });
  const picker = await (await fetch(`${base}/authorize?${q}`)).text();
  assert.match(picker, /Zed Only/); assert.doesNotMatch(picker, /Alice/);
  assert.match(await (await fetch(`${BASE}/authorize?${q}`)).text(), /Alice/); // default realm unchanged

  q.set('sub', 'zed');
  const code = new URL((await fetch(`${base}/pick?${q}`, { redirect: 'manual' })).headers.get('location')!).searchParams.get('code')!;
  const form = { 'content-type': 'application/x-www-form-urlencoded' };
  const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: 'http://localhost:5173/cb' });
  // a code from one realm is useless at another realm's token endpoint
  assert.equal((await fetch(`${BASE}/token`, { method: 'POST', headers: form, body })).status, 400);
  const code2 = new URL((await fetch(`${base}/pick?${q}`, { redirect: 'manual' })).headers.get('location')!).searchParams.get('code')!;
  body.set('code', code2);
  const t = await (await fetch(`${base}/token`, { method: 'POST', headers: form, body })).json();

  const [h, p, s] = t.id_token.split('.');
  const claims = JSON.parse(Buffer.from(p, 'base64url').toString());
  assert.deepEqual([claims.iss, claims.roles], [base, ['owner']]);
  const verifies = async (jwksUrl: string) => crypto.verify('sha256', Buffer.from(`${h}.${p}`),
    crypto.createPublicKey({ key: (await (await fetch(jwksUrl)).json()).keys[0], format: 'jwk' }), Buffer.from(s, 'base64url'));
  assert.ok(await verifies(`${base}/jwks`));
  assert.ok(!(await verifies(`${BASE}/jwks`))); // default realm's key must not validate it

  assert.equal((await fetch(`${BASE}/realms/nope/jwks`)).status, 404);
  assert.equal((await fetch(`${BASE}/realms/default/jwks`)).status, 404);
  assert.equal((await fetch(`${BASE}/api/realms/default`, { method: 'DELETE' })).status, 400);
  assert.equal((await fetch(`${BASE}/api/realms/shop-admin`, { method: 'DELETE' })).status, 200);
  assert.equal((await fetch(`${base}/jwks`)).status, 404);
});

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

// OIDC endpoints: discovery, jwks, authorize, pick, token, userinfo, logout. Returns true if it handled the request.
import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { send, html, redirect, readBody } from '../http.ts';
import { readUsers } from '../store/file.ts';
import { getKeys } from '../core/keys.ts';
import type { Realm } from '../core/realm.ts';
import { verify, issue, rand, refreshTokens } from '../core/tokens.ts';
import { page, pickerPage } from '../admin/ui.ts';

interface AuthCode {
  realm: string; sub: string; aud: string; redirect_uri: string; nonce: string | null;
  cc: string | null; ccm: string; scope: string; exp: number;
}
const codes = new Map<string, AuthCode>(); // in memory, single use, 60s
const tokenError = (res: ServerResponse, error: string) => { send(res, 400, { error }); return true; };

export default async (req: IncomingMessage, res: ServerResponse, url: URL, realm: Realm): Promise<boolean> => {
  const ISSUER = realm.issuer;
  const users = () => readUsers(realm.slug);
  const q = url.searchParams, p = url.pathname;

  if (p === '/.well-known/openid-configuration') {
    send(res, 200, {
      issuer: ISSUER, authorization_endpoint: `${ISSUER}/authorize`, token_endpoint: `${ISSUER}/token`,
      userinfo_endpoint: `${ISSUER}/userinfo`, jwks_uri: `${ISSUER}/jwks`, end_session_endpoint: `${ISSUER}/logout`,
      response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'],
      subject_types_supported: ['public'], id_token_signing_alg_values_supported: ['RS256'],
      code_challenge_methods_supported: ['S256', 'plain'], scopes_supported: ['openid', 'profile', 'email', 'offline_access'],
      token_endpoint_auth_methods_supported: ['none', 'client_secret_basic', 'client_secret_post'],
      claims_supported: ['sub', 'name', 'email', 'roles'],
    });
    return true;
  }
  if (p === '/jwks') { send(res, 200, getKeys(realm.slug).JWKS); return true; }

  if (p === '/authorize') {
    let target: URL;
    try { target = new URL(q.get('redirect_uri')!); } catch { html(res, page('Error', '<h1>Bad request</h1><p>Missing or invalid <code>redirect_uri</code>.</p>'), 400); return true; }
    if (q.get('response_type') !== 'code') target.searchParams.set('error', 'unsupported_response_type');
    else if (q.get('prompt') === 'none') { // silent renew: no session, so ask the app to log in interactively
      target.searchParams.set('error', 'login_required');
      if (q.get('state')) target.searchParams.set('state', q.get('state')!);
    } else { html(res, pickerPage(q, realm)); return true; }
    redirect(res, target);
    return true;
  }

  if (p === '/pick') {
    const u = users().find((x) => x.sub === q.get('sub'));
    let target: URL;
    try { target = new URL(q.get('redirect_uri')!); } catch { html(res, page('Error', '<h1>Bad redirect_uri</h1>'), 400); return true; }
    if (!u) { html(res, page('Error', '<h1>Unknown user</h1>'), 400); return true; }
    const code = rand();
    codes.set(code, {
      realm: realm.slug, sub: u.sub, aud: q.get('client_id') || 'mock-client', redirect_uri: q.get('redirect_uri')!, nonce: q.get('nonce'),
      cc: q.get('code_challenge'), ccm: q.get('code_challenge_method') || 'plain', scope: q.get('scope') || 'openid', exp: Date.now() + 60000,
    });
    target.searchParams.set('code', code);
    if (q.get('state')) target.searchParams.set('state', q.get('state')!);
    target.searchParams.set('iss', ISSUER);
    redirect(res, target);
    return true;
  }

  if (p === '/token' && req.method === 'POST') {
    const b = new URLSearchParams(await readBody(req));
    if (b.get('grant_type') === 'authorization_code') {
      const c = codes.get(b.get('code') ?? '');
      codes.delete(b.get('code') ?? ''); // single use
      if (!c || c.realm !== realm.slug || c.exp < Date.now() || c.redirect_uri !== b.get('redirect_uri')) return tokenError(res, 'invalid_grant');
      if (c.cc) {
        const v = b.get('code_verifier') || '';
        const expected = c.ccm === 'S256' ? crypto.createHash('sha256').update(v).digest('base64url') : v;
        if (expected !== c.cc) return tokenError(res, 'invalid_grant');
      }
      const u = users().find((x) => x.sub === c.sub);
      if (u) send(res, 200, issue(realm, u, c.aud, c.scope, c.nonce)); else tokenError(res, 'invalid_grant');
    } else if (b.get('grant_type') === 'refresh_token') {
      const r = refreshTokens.get(b.get('refresh_token') ?? '');
      const u = r && users().find((x) => x.sub === r.sub);
      if (!r || r.realm !== realm.slug || !u) return tokenError(res, 'invalid_grant');
      refreshTokens.delete(b.get('refresh_token')!); // rotate
      send(res, 200, issue(realm, u, r.aud, r.scope));
    } else tokenError(res, 'unsupported_grant_type');
    return true;
  }

  if (p === '/userinfo') {
    const c = verify(realm.slug, (req.headers.authorization || '').replace(/^Bearer /i, ''));
    if (!c) send(res, 401, { error: 'invalid_token' });
    else {
      const { iss, aud, iat, exp, auth_time, scope, nonce, ...info } = c;
      send(res, 200, info);
    }
    return true;
  }

  if (p === '/logout') { // no SSO session to kill: bounce back so the app's next login lands on the picker
    try {
      const t = new URL(q.get('post_logout_redirect_uri')!);
      if (q.get('state')) t.searchParams.set('state', q.get('state')!);
      redirect(res, t);
    } catch { redirect(res, '/'); }
    return true;
  }
  return false;
};

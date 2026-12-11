// Oidcognito: a mock OIDC provider for local dev. NOT for production: no passwords, anyone can be anyone.
import http from 'node:http';
import { PORT, ISSUER } from './config.ts';
import { send } from './http.ts';
import { realmOf } from './core/realm.ts';
import { realmExists } from './store/file.ts';
import oidc from './protocols/oidc.ts';
import admin from './admin/api.ts';

http.createServer(async (req, res) => {
  const url = new URL(req.url!, ISSUER);
  const isAdmin = url.pathname.startsWith('/api/') || url.pathname === '/';
  if (!isAdmin) res.setHeader('access-control-allow-origin', '*'); // SPAs call token/userinfo/jwks from the browser
  if (req.method === 'OPTIONS') {
    return send(res, 204, '', 'text/plain', { 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,OPTIONS' });
  }
  try {
    const m = url.pathname.match(/^\/realms\/([^/]+)(\/.*)?$/);
    if (m) { // /realms/<slug>/...: only that realm's OIDC endpoints ('default' lives at the bare URL)
      if (m[1] === 'default' || !realmExists(m[1])) return send(res, 404, { error: 'unknown realm' });
      const inner = new URL(url);
      inner.pathname = m[2] || '/';
      if (await oidc(req, res, inner, realmOf(m[1]))) return;
    } else if (await oidc(req, res, url, realmOf('default')) || await admin(req, res, url)) return;
    send(res, 404, { error: 'not_found' });
  } catch (e) {
    console.error(e);
    send(res, 500, { error: 'server_error' });
  }
}).listen(PORT, '0.0.0.0', () => console.log(`Oidcognito listening on :${PORT}, issuer ${ISSUER}`));

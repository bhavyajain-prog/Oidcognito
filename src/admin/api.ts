// Manager page + realm/user admin API. Same-origin only: server.ts adds no CORS header here.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { send, html, readBody } from '../http.ts';
import { readUsers, writeUsers, listRealms, createRealm, deleteRealm, realmExists, isSlug } from '../store/file.ts';
import { dropKeys } from '../core/keys.ts';
import { adminPage } from './ui.ts';
import type { User } from '../types.ts';

export default async (req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> => {
  const p = url.pathname;
  if (p === '/') { html(res, adminPage()); return true; }

  const m = p.match(/^\/api\/realms(?:\/([^/]+)(?:\/users(?:\/([^/]+))?)?)?$/);
  if (!m) return false;
  const slug = m[1] && decodeURIComponent(m[1]);
  const isUsers = p.includes('/users');

  if (!slug) { if (req.method === 'GET') { send(res, 200, listRealms()); return true; } return false; }

  if (!isUsers) { // /api/realms/:slug
    if (req.method === 'PUT') {
      if (!isSlug(slug)) send(res, 400, { error: 'slug must be lowercase letters, digits and single hyphens, max 63 characters' });
      else { createRealm(slug); send(res, 200, { slug }); }
      return true;
    }
    if (req.method === 'DELETE') {
      if (slug === 'default') send(res, 400, { error: 'the default realm cannot be deleted' });
      else if (!realmExists(slug)) send(res, 404, { error: 'unknown realm' });
      else { deleteRealm(slug); dropKeys(slug); send(res, 200, { ok: true }); }
      return true;
    }
    return false;
  }

  if (!realmExists(slug)) { send(res, 404, { error: 'unknown realm' }); return true; }
  const users = readUsers(slug);
  const sub = m[2] && decodeURIComponent(m[2]);
  if (req.method === 'GET' && !sub) { send(res, 200, users); return true; }
  if (req.method === 'DELETE' && sub) { writeUsers(slug, users.filter((u) => u.sub !== sub)); send(res, 200, { ok: true }); return true; }
  if (req.method === 'PUT' && sub) {
    let u: User;
    try { u = JSON.parse(await readBody(req)); } catch { send(res, 400, { error: 'invalid JSON' }); return true; }
    if (!sub.trim() || u?.sub !== sub) send(res, 400, { error: 'sub is required' });
    else if (!Array.isArray(u.roles) || typeof u.claims !== 'object' || u.claims === null) send(res, 400, { error: 'roles must be an array, claims an object' });
    else { writeUsers(slug, [...users.filter((x) => x.sub !== sub), u]); send(res, 200, u); }
    return true;
  }
  return false;
};

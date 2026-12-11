// Manager page + user admin API. Same-origin only: server.ts adds no CORS header here.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { send, html, readBody } from '../http.ts';
import { readUsers, writeUsers } from '../store/file.ts';
import { adminPage } from './ui.ts';
import type { User } from '../types.ts';

export default async (req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> => {
  const p = url.pathname;
  if (p === '/') { html(res, adminPage()); return true; }

  const m = p.match(/^\/api\/users(?:\/(.+))?$/);
  if (!m) return false;
  const users = readUsers();
  if (req.method === 'GET' && !m[1]) { send(res, 200, users); return true; }
  const sub = m[1] && decodeURIComponent(m[1]);
  if (req.method === 'DELETE' && sub) { writeUsers(users.filter((u) => u.sub !== sub)); send(res, 200, { ok: true }); return true; }
  if (req.method === 'PUT' && sub) {
    let u: User;
    try { u = JSON.parse(await readBody(req)); } catch { send(res, 400, { error: 'invalid JSON' }); return true; }
    if (!sub.trim() || u?.sub !== sub) send(res, 400, { error: 'sub is required' });
    else if (!Array.isArray(u.roles) || typeof u.claims !== 'object' || u.claims === null) send(res, 400, { error: 'roles must be an array, claims an object' });
    else { writeUsers([...users.filter((x) => x.sub !== sub), u]); send(res, 200, u); }
    return true;
  }
  return false;
};

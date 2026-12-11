import type { IncomingMessage, ServerResponse } from 'node:http';

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

export const send = (res: ServerResponse, code: number, body: unknown, type = 'application/json', headers: Record<string, string> = {}) => {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', ...headers });
  res.end(type === 'application/json' ? JSON.stringify(body) : (body as string));
};
export const html = (res: ServerResponse, body: string, code = 200) => send(res, code, body, 'text/html; charset=utf-8');
export const redirect = (res: ServerResponse, url: string | URL) => { res.writeHead(302, { location: String(url) }); res.end(); };
export const readBody = (req: IncomingMessage) =>
  new Promise<string>((resolve) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => resolve(b)); });

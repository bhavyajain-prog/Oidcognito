import path from 'node:path';

export const PORT = Number(process.env.PORT) || 5174;
export const DATA = process.env.DATA_DIR || path.join(import.meta.dirname, '..', 'data');
export const ISSUER = (process.env.ISSUER || `http://127.0.0.1:${PORT}`).replace(/\/$/, '');
export const TTL = Number(process.env.TOKEN_TTL) || 3600;

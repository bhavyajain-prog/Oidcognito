// File-backed store. Replace with sqlite later by keeping this same interface.
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../config.ts';
import type { User } from '../types.ts';

fs.mkdirSync(DATA, { recursive: true });
const usersFile = path.join(DATA, 'users.json');
const SEED: User[] = [
  { sub: 'alice', name: 'Alice Admin', email: 'alice@example.test', roles: ['admin'] },
  { sub: 'bob', name: 'Bob Editor', email: 'bob@example.test', roles: ['editor'] },
  { sub: 'carol', name: 'Carol Viewer', email: 'carol@example.test', roles: ['viewer'] },
];

export const writeUsers = (u: User[]) => fs.writeFileSync(usersFile, JSON.stringify(u, null, 2));
export const readUsers = (): User[] => JSON.parse(fs.readFileSync(usersFile, 'utf8'));
export const keyFile = path.join(DATA, 'key.pem');
if (!fs.existsSync(usersFile)) writeUsers(SEED);

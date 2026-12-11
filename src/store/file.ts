// File-backed store, one directory per realm: DATA/realms/<slug>/{users.json,key.pem}.
// Replace with sqlite later by keeping these exports.
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../config.ts';
import type { User } from '../types.ts';

const REALMS = path.join(DATA, 'realms');
const SEED: User[] = [
  { sub: 'alice', name: 'Alice Admin', email: 'alice@example.test', roles: ['admin'] },
  { sub: 'bob', name: 'Bob Editor', email: 'bob@example.test', roles: ['editor'] },
  { sub: 'carol', name: 'Carol Viewer', email: 'carol@example.test', roles: ['viewer'] },
];

// A realm name is its slug. The pattern also keeps it safe to use as a directory name.
export const isSlug = (s: string) => s.length <= 63 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s);
export const realmDir = (slug: string) => path.join(REALMS, slug);
const usersFile = (slug: string) => path.join(realmDir(slug), 'users.json');

export const realmExists = (slug: string) => isSlug(slug) && fs.existsSync(usersFile(slug));
export const listRealms = () => (fs.existsSync(REALMS) ? fs.readdirSync(REALMS).filter(realmExists).sort() : []);
export const createRealm = (slug: string, users: User[] = []) => {
  fs.mkdirSync(realmDir(slug), { recursive: true });
  if (!fs.existsSync(usersFile(slug))) fs.writeFileSync(usersFile(slug), JSON.stringify(users, null, 2));
};
export const deleteRealm = (slug: string) => fs.rmSync(realmDir(slug), { recursive: true, force: true });
export const readUsers = (slug: string): User[] => JSON.parse(fs.readFileSync(usersFile(slug), 'utf8'));
export const writeUsers = (slug: string, u: User[]) => fs.writeFileSync(usersFile(slug), JSON.stringify(u, null, 2));

// Startup: move the pre-realm layout (DATA/users.json, DATA/key.pem) into the default realm, else seed it.
if (!realmExists('default')) {
  const old = path.join(DATA, 'users.json');
  if (fs.existsSync(old)) {
    fs.mkdirSync(realmDir('default'), { recursive: true });
    fs.renameSync(old, usersFile('default'));
    if (fs.existsSync(path.join(DATA, 'key.pem'))) fs.renameSync(path.join(DATA, 'key.pem'), path.join(realmDir('default'), 'key.pem'));
  } else createRealm('default', SEED);
}

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { realmDir } from '../store/file.ts';

export interface Keys { privateKey: crypto.KeyObject; publicKey: crypto.KeyObject; kid: string; JWKS: { keys: object[] } }
const cache = new Map<string, Keys>();

// Each realm signs with its own key, so a token from one realm never verifies in another.
export const getKeys = (slug: string): Keys => {
  let k = cache.get(slug);
  if (k) return k;
  const file = path.join(realmDir(slug), 'key.pem');
  let privateKey: crypto.KeyObject;
  if (fs.existsSync(file)) privateKey = crypto.createPrivateKey(fs.readFileSync(file));
  else {
    privateKey = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
    fs.writeFileSync(file, privateKey.export({ type: 'pkcs8', format: 'pem' }));
  }
  const publicKey = crypto.createPublicKey(privateKey);
  const jwk = publicKey.export({ format: 'jwk' });
  const kid = crypto.createHash('sha256').update(jwk.n as string).digest('base64url').slice(0, 16);
  k = { privateKey, publicKey, kid, JWKS: { keys: [{ ...jwk, kid, use: 'sig', alg: 'RS256' }] } };
  cache.set(slug, k);
  return k;
};
export const dropKeys = (slug: string) => cache.delete(slug);

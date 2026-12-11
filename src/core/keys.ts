import crypto from 'node:crypto';
import fs from 'node:fs';
import { keyFile } from '../store/file.ts';

export let privateKey: crypto.KeyObject;
if (fs.existsSync(keyFile)) privateKey = crypto.createPrivateKey(fs.readFileSync(keyFile));
else {
  privateKey = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  fs.writeFileSync(keyFile, privateKey.export({ type: 'pkcs8', format: 'pem' }));
}
export const publicKey = crypto.createPublicKey(privateKey);
const jwk = publicKey.export({ format: 'jwk' });
export const kid = crypto.createHash('sha256').update(jwk.n as string).digest('base64url').slice(0, 16);
export const JWKS = { keys: [{ ...jwk, kid, use: 'sig', alg: 'RS256' }] };

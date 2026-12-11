import { ISSUER } from '../config.ts';

// `default` is served at the bare issuer URL; every other realm lives under /realms/<slug>.
export interface Realm { slug: string; issuer: string; base: string }
export const realmOf = (slug: string): Realm =>
  slug === 'default' ? { slug, issuer: ISSUER, base: '' } : { slug, issuer: `${ISSUER}/realms/${slug}`, base: `/realms/${slug}` };

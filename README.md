# Oidcognito

A mock OpenID Connect provider for **local development only**. Instead of logging out and back in with a different account every time you test another role, you click a user and you're in.

> No passwords, no real identity. Anyone can be anyone. Never expose it beyond localhost.

## Quick start

```bash
make up          # or: docker compose up -d --build
```

Open <http://127.0.0.1:5174> to manage users. Three are seeded: `alice` (admin), `bob` (editor), `carol` (viewer).

## Connect your app

Change one setting in your app: the OIDC issuer / authority.

| Setting | Value |
|---|---|
| Issuer / authority | `http://127.0.0.1:5174` (or your realm's issuer, see below) |
| Discovery | `http://127.0.0.1:5174/.well-known/openid-configuration` |
| Client ID | anything |
| Client secret | anything (ignored) |
| Flow | authorization code, PKCE supported |

When your app starts a login it lands on a page listing your test users. Click one to sign in. Sign out, and the next login shows the list again.

The user's roles are in the tokens as `roles` (array) and `role` (first role). Add any other claim per user in the manager page.

### Your backend is in another container?

The issuer URL must be the same for the browser and the backend. Easiest: run the backend on the host. Otherwise set `ISSUER` in [docker-compose.yml](docker-compose.yml) to a hostname both can resolve (e.g. `http://host.docker.internal:5174`).

## One realm per project

Each project gets its own realm: its own users, roles and signing key. A realm's name is a **slug** (lowercase letters, digits, single hyphens, max 63 chars, e.g. `shop-admin`), and it is also part of the issuer URL:

| Realm | Issuer |
|---|---|
| `default` (seeded with alice, bob, carol) | `http://127.0.0.1:5174` |
| `shop-admin` | `http://127.0.0.1:5174/realms/shop-admin` |

Create realms in the manager page. Point each app at its own issuer. Users persist in the Docker volume until `make reset`.

## Endpoints

Per realm (prefix `/realms/<slug>` except for `default`): `/.well-known/openid-configuration`, `/authorize`, `/token` (code + refresh), `/userinfo`, `/jwks`, `/logout`. Tokens are RS256 JWTs. The signing key and users persist in the Docker volume.

## Configuration

| Env var | Default | Meaning |
|---|---|---|
| `PORT` | `5174` | listen port |
| `ISSUER` | `http://127.0.0.1:$PORT` | issuer URL put in tokens and discovery |
| `TOKEN_TTL` | `3600` | token lifetime, seconds |
| `DATA_DIR` | `./data` (`/data` in Docker) | users and key storage |

## Commands

TypeScript runs directly on Node 24 (no build step). `npm install` is only needed for `npm run typecheck`.

`make help` lists them: `dev`, `test`, `check`, `up`, `down`, `logs`, `reset`.

## Layout

```
src/
  server.ts          http entry + routing
  config.ts          env vars
  http.ts            small response helpers
  core/              keys, tokens (claim shape lives here)
  protocols/oidc.ts  OIDC endpoints
  admin/             manager API + HTML pages
  store/file.ts      file-backed storage
test/                end-to-end tests
docs/DESIGN.md       roadmap: dev widget, realms, groups, Auth0/Cognito/Keycloak token shapes
```

See [CONTRIBUTING.md](CONTRIBUTING.md) to help out.

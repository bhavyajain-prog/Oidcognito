# Setup guide

Dev-only mock login: run one container, point your app's issuer at it, pick a test user at login.

## 1. Start Oidcognito

Needs Docker.

```bash
make up
```

Open <http://127.0.0.1:5174>. It lists the users and shows the issuer URL. Seeded: `alice` (admin), `bob` (editor), `carol` (viewer). Add your own with their roles, plus any extra claims as JSON (e.g. `{"tenant":"acme"}`).

Stop with `make down` (users are kept). Wipe everything with `make reset`.

## 2. Create a realm for your project

Each project has its own users, so give it its own realm. In the manager page, under **New realm**, enter a slug such as `shop-admin` (lowercase letters, digits, single hyphens). Pick the realm in the dropdown, add its users, and copy the **Issuer** shown there: `http://127.0.0.1:5174/realms/shop-admin`.

Skip this to use the seeded `default` realm at `http://127.0.0.1:5174`. Two apps that should have different users must use different realms.

## 3. Point your app at it

Only the issuer changes (your realm's issuer from step 2). Use the same hostname everywhere: `127.0.0.1`, not `localhost` in one place and `127.0.0.1` in another.

| Setting | Value |
|---|---|
| Issuer / authority | your realm's issuer, e.g. `http://127.0.0.1:5174/realms/shop-admin` |
| Client ID | anything |
| Client secret | anything, ignored |
| Flow | authorization code (PKCE is supported) |
| Redirect URI | your app's usual callback; any value is accepted |

### React with `oidc-client-ts` / `react-oidc-context`

```ts
const oidcConfig = {
  authority: 'http://127.0.0.1:5174/realms/shop-admin',
  client_id: 'my-app',
  redirect_uri: window.location.origin + '/callback',
  post_logout_redirect_uri: window.location.origin,
};
```

### Next.js with Auth.js

```ts
providers: [{
  id: 'oidcognito', name: 'Oidcognito', type: 'oidc',
  issuer: 'http://127.0.0.1:5174/realms/shop-admin',
  clientId: 'my-app', clientSecret: 'x',
}]
```

Auth.js needs a `profile` mapping if you want `roles` on the session; they arrive in the tokens as `roles` (array) and `role` (first role).

## 4. Your backend

It validates tokens against `<issuer>/jwks` and must expect that exact issuer (e.g. `http://127.0.0.1:5174/realms/shop-admin`). Audience is the client ID your frontend used.

- Backend on your machine: nothing more to do.
- Backend in another container: `127.0.0.1` there means itself. Set `ISSUER` in `docker-compose.yml` to a name both browser and backend can reach (e.g. `http://host.docker.internal:5174`), and use that URL everywhere.

## 5. Use it

1. Start login in your app. You land on a list of users with their roles.
2. Click one. You're signed in as them.
3. Sign out in your app. The next login shows the list again, so switching role is: sign out, click another user.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Wrong users in the picker | App points at the wrong realm's issuer |
| Backend rejects the token, "issuer mismatch" | App, backend and `ISSUER` don't use the exact same URL |
| Browser blocks calls to the issuer (CORS) | Calling `/` or `/api/*` from your app. Only the OIDC endpoints allow cross-origin |
| Can't reach it from a container | Use `host.docker.internal` (see step 4) |
| Roles missing in the app | Your library may not map the `roles` claim; read it from the ID or access token directly |
| Logged out after restarting the container | Refresh tokens are in memory; log in again (users and keys are kept) |

## Develop on Oidcognito itself

```bash
npm install   # only for the type-checker
make dev      # no Docker, runs on :5174
```

See [CONTRIBUTING.md](../CONTRIBUTING.md).

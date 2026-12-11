# Oidcognito: Low-Level Design

Mock identity provider for local dev. One container, many fake users, switch role in one click. Not for production.

## 1. Goals / non-goals

**Goals**
- The app under test changes almost nothing: point its issuer at us, optionally mount one widget.
- Switching user mid-session takes one click, without a manual logout and login.
- Grows toward realms, groups, roles and other providers' token shapes without a rewrite.

**Non-goals (for now)**
- Passwords, MFA, real security. Angular widget. SAML. Production use.

## 2. Components

```
┌─────────────────────────── dev's machine ───────────────────────────┐
│  App (React/Next)  ──mounts──▶ <Oidcognito/> widget (npm pkg)       │
│        │  OIDC redirects / token calls        │ switch-user calls   │
│        ▼                                      ▼                     │
│  ┌────────────────────── Oidcognito container :5174 ─────────────┐  │
│  │ protocols/  oidc (now) · oauth2 · saml (later)                 │  │
│  │ dialects/   standard · auth0 · cognito · keycloak (claim shape)│  │
│  │ core/       realms · users · groups · roles · tokens · keys    │  │
│  │ store/      file (now) → sqlite (later)                        │  │
│  │ admin/      REST API + manager UI + user picker                │  │
│  └────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
```

Layering rule: `protocols` and `admin` depend on `core`. `core` depends on nothing but `store`. A new provider flavour adds a dialect, not a new core.

## 3. Server module layout (target)

```
src/
  server.ts            # http bootstrap + router only
  core/
    keys.ts            # signing key per realm (persisted)
    tokens.ts          # sign/verify JWT; builds claims via a dialect
    realms.ts users.ts groups.ts roles.ts
  protocols/
    oidc/              # discovery, authorize, token, userinfo, logout, jwks
    oauth2/            # plain OAuth2 (no id_token), reuses core
  dialects/
    standard.ts auth0.ts cognito.ts keycloak.ts   # (user, realm) -> claims
  store/
    index.ts           # interface: get/list/put/delete per entity
    file.ts            # today's users.tson, generalized
  admin/
    api.ts             # /api/realms/:r/users ...
    ui/                # manager page + picker page
  widget-api/          # endpoints the widget calls (CORS-enabled)
```

Today everything lives in one `server.js` file (now already split, see README). Splitting into this layout is **Phase 1** and is a pure refactor, with the existing test as the safety net.

## 4. Data model

```
Realm  { id, name, dialect, tokenTtl, clients?: Client[] }
User   { id(sub), realm, name, email, groups: GroupId[], roles: RoleId[], claims: {} }
Group  { id, realm, name, roles: RoleId[] }          # user's effective roles = own + via groups
Role   { id, realm, name }
Client { id, realm, redirectUris?: string[] }        # optional; today any client_id is accepted
```

- Effective roles are computed at token time: `user.roles ∪ roles of user.groups`.
- Extra `claims` on a user are merged last, so any app-specific claim is still possible.
- Declarative seed file `oidcognito.config.yaml` (mounted) describes realms, roles, groups, users. The UI edits the same store. File is source of truth on startup if present.

## 5. Realms (built)

- A realm's name is its **slug**: `^[a-z0-9]+(-[a-z0-9]+)*$`, max 63 chars. No UUIDs or internal ids; the slug is the identity, the directory name and the issuer path.
- Storage: `DATA/realms/<slug>/{users.json,key.pem}`. The old flat layout is migrated into `default` on startup.
- Only `default` is undeletable; `/realms/default` does not exist (one issuer per realm).

- A `default` realm keeps today's bare `http://127.0.0.1:5174` working, so existing setups don't break.
- Use: model dev/staging tenants, or "app A vs app B", without separate containers.

## 6. Dialects (supporting "Auth0 etc.")

A dialect is one function: `(user, realm, effectiveRoles) -> claims`. It only changes the token shape, and the protocol stays OIDC.

| Dialect | Roles appear as |
|---|---|
| standard | `roles: [...]` |
| auth0 | namespaced claim, e.g. `https://<ns>/roles`, plus `permissions` |
| cognito | `cognito:groups`, `cognito:username` |
| keycloak | `realm_access.roles`, `resource_access.<client>.roles` |

The realm picks its dialect, so an app built for Auth0's claim shape works unchanged. Provider-specific URL layouts (e.g. Auth0's `/oauth/token`) are thin route aliases to the same handlers, added per dialect.

## 7. The dev widget (`@oidcognito/widget`)

**Packages**
- `widget-core`: framework-agnostic custom element `<oidcognito-widget>` (floating circle, user list). All logic lives here.
- `widget-react`: `<Oidcognito />` wrapper. Works in Vite/CRA React.
- `widget-next`: same wrapper marked `"use client"`, renders only when `NODE_ENV !== 'production'`.
- Angular later: wraps the same custom element, so no new logic.

**Single container:** the one Oidcognito container serves everything: OIDC endpoints, admin API, manager UI, picker and the widget bundle (`GET /widget.js`, built into the image). Nothing else to run. React/Next devs import the npm wrapper; any other stack can use `<script src="http://127.0.0.1:5174/widget.js">`.

**Usage:** `<Oidcognito />` once in `App.tsx` or the root layout. Props are optional: `issuer` (default `http://127.0.0.1:5174`), `realm`, `onSwitch`.

**Switch flow.** The widget cannot just replace tokens, because the app's auth library owns them. So:
1. Widget fetches the user list from `GET /widget-api/realms/:r/users` (CORS open for this route only).
2. User clicks "bob". Widget does a top-level navigation to `ISSUER/widget-api/switch?sub=bob&return=<current url>`.
3. Oidcognito sets a cookie on **its own origin** (first-party, so no third-party-cookie problems) recording "next login = bob", then redirects back.
4. The app signs out locally and signs in again. `/authorize` sees the cookie, skips the picker, and issues a code for bob.

**Step 4 is the weak point.** The app's own session (tokens in storage or a next-auth cookie) must be cleared and a new login started. The widget can't do that generically, so it uses **adapters**:
- `oidc-client-ts` / `react-oidc-context`: `removeUser()` then `signinRedirect()`.
- `next-auth` / Auth.js: `signOut({redirect:false})` then `signIn(provider)`.
- Fallback: an `onSwitch` prop where the dev supplies a one-liner.

So "import and add to App.tsx" works out of the box for the two common libraries, and needs a one-line prop otherwise. This should be validated early (Phase 2 spike) against a real React and a real Next app, before building more.

**Safety:** the widget renders nothing unless the issuer is reachable and the env is non-production.

## 8. Admin API (stable contract for the UI and the widget)

```
GET/PUT/DELETE  /api/realms/:r
GET/PUT/DELETE  /api/realms/:r/users/:id
GET/PUT/DELETE  /api/realms/:r/groups/:id
GET/PUT/DELETE  /api/realms/:r/roles/:id
GET             /widget-api/realms/:r/users        (CORS)
GET             /widget-api/switch                 (top-level nav)
```

Admin routes have no CORS header, so other websites can't drive them from a browser. The container binds to `127.0.0.1` only.

## 9. Phases

| # | Deliverable | Notes |
|---|---|---|
| 0 | **Done:** single-file OIDC server, picker, user manager, Docker, tests | Default realm only |
| 1 | Split into the layout in §3, add the store interface, no behaviour change | Existing tests must stay green |
| 2 | Widget spike: core + React wrapper + `oidc-client-ts` adapter, login-hint/cookie switch | Proves §7 before anything else |
| 3 | Next wrapper + Auth.js adapter, widget polish | |
| 4 | Roles and groups with effective-role computation, config file | |
| 5 | Realms (path-based issuers, per-realm keys) | |
| 6 | Dialects: auth0, cognito, keycloak | One per PR, each with a token-shape test |
| 7 | Plain OAuth2, Angular wrapper, sqlite store | Only if needed |

## 10. Testing

- Server: the end-to-end flow test (code, PKCE, refresh, logout), run per realm and per dialect.
- Widget core: DOM tests for list and click behaviour. Switch flow: manual check against sample React and Next apps (local only, not in CI).

## 11. Risks and open questions

- **Local-session clearing** (§7 step 4) decides how "zero-change" the widget really is.
- **Cookie host:** `localhost` and `127.0.0.1` are different hosts to the browser. The app and the issuer URL must use the same one, or the switch cookie won't be seen.
- **Backend in another container** needs the issuer URL to resolve the same way for browser and backend (e.g. run the backend on the host, or use `host.docker.internal`).
- Nobody has settled the dialect list or the Auth0 URL aliases yet. Check real Auth0 and Cognito token samples before implementing each.

# Contributing

## Setup

Needs Node 24+ (it runs `.ts` files natively, no build step) and Docker for the container. `npm install` only adds the type-checker.

```bash
make dev     # run on :5174
make test    # end-to-end tests
make check   # type-check (tsc)
```

## Ground rules

- **Dev-only.** Don't add anything that makes it look or behave like a production identity provider.
- **TypeScript, strict.** Use `.ts` import paths, and only erasable syntax (no `enum`, no parameter properties): Node strips types, it doesn't compile them. `make check` must be clean.
- **Zero runtime dependencies** unless there is a strong reason. Use Node's standard library.
- **The target app should need almost no change.** Prefer standard OIDC behaviour over custom options.
- Read [docs/DESIGN.md](docs/DESIGN.md) before adding features: realms, groups and provider dialects have a planned home.

## Where code goes

| Change | Place |
|---|---|
| New endpoint of a protocol | `src/protocols/<protocol>/` |
| Token claim shape | `src/core/tokens.ts` (dialects later) |
| Manager API / pages | `src/admin/` |
| Storage | `src/store/`, keep the same read/write interface |

Modules `protocols/` and `admin/` may depend on `core/` and `store/`; `core/` must not depend on them.

## Tests

Add a test in `test/` for every new endpoint or token claim. Tests start the real server and run the real login flow. `make test` and `make check` must pass before you open a PR.

## Commits and PRs

Commit title: `<type>(<module>): <brief title>`, with type one of `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `perf`, `ops`. Imperative, no trailing period, 72 characters max, e.g. `feat(oidc): add refresh token rotation`. Add a short body (what changed, why) for larger changes. Keep PRs small and focused.

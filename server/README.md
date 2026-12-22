# The MathCanvas server

The API Worker `mathcanvas-api` for classes ([`docs/phase3-plan.md`](../docs/phase3-plan.md), section 2). Nothing is deployed yet, and there is no way to sign in (step B2).

| Where                    | What                                                                           |
| ------------------------ | ------------------------------------------------------------------------------ |
| `src/index.ts`           | The deployed entry                                                             |
| `src/app.ts`             | What every request goes through: Origin, size, type, errors, headers, logs     |
| `src/sessions.ts`        | Sessions                                                                       |
| `src/access/`            | Who may do what: `rules.ts` decides, `load.ts` loads its facts from D1         |
| `migrations/`            | The database. Statements end with `;` at a line's end, with none inside one    |
| `test/`                  | Tests. `test/entry.ts` has made-up sign-in routes and is never deployed        |
| `../shared/`             | What crosses the network, used by the app and the server                       |
| `../functions/api/`      | The Pages Function that passes `/api/*` to the Worker over the `API` binding   |

## Run it on your computer

From the repository's root, after `npm ci`. No Cloudflare account is needed.

```sh
npx wrangler d1 migrations apply DB --local --config server/wrangler.jsonc --env=""
npx wrangler dev --config server/wrangler.jsonc --env=""
curl http://localhost:8787/api/health
```

To run the site in front of it, keep that running, then in a second terminal:

```sh
npm run build
npx wrangler pages dev dist --service API=mathcanvas-api
```

Without `--service`, `/api/*` answers 404 and the site works as usual.

## Tests

`npm test` runs them with everything else; `npx vitest run --project server` runs only these. They start workerd with a local D1 through miniflare and bundle the Worker with wrangler, offline, in about 20 seconds. (`@cloudflare/vitest-pool-workers` doesn't support this project's version of Vitest yet.)

## Before deploying (step B9)

The D1 databases, Durable Objects and R2 buckets must be created with the `us` jurisdiction, which can't be changed later (see the comments in `wrangler.jsonc`, which also has placeholder database ids).

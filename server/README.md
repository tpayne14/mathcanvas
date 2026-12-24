# The MathCanvas server

The API Worker `mathcanvas-api` for classes ([`docs/phase3-plan.md`](../docs/phase3-plan.md), section 2). Nothing is deployed yet. Teachers sign in with Google, by invitation only.

| Where                                                  | What                                                                                        |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| `src/index.ts`                                         | The deployed entry                                                                          |
| `src/app.ts`                                           | What every request goes through: Origin, size, type, errors, headers, logs                  |
| `src/routes/`                                          | The endpoints                                                                               |
| `src/auth/`                                            | Sign-in: the providers (as data), OpenID Connect through `oauth4webapi`, accounts           |
| `src/sessions.ts`                                      | Sessions                                                                                    |
| `src/boardRoom.ts`, `src/boardLog.ts`, `src/boards.ts` | A board's Durable Object, its list of updates, and limits and deleting                      |
| `src/deletion.ts`, `src/accessLog.ts`                  | Deleting a student or class, and the record of exports, deletions and (from B5) opened work |
| `src/access/`                                          | Who may do what: `rules.ts` decides, `load.ts` loads its facts from D1                      |
| `migrations/`                                          | The database. Statements end with `;` at a line's end, with none inside one                 |
| `test/`                                                | Tests. `test/provider.ts` is the made-up provider: it answers from outside the Worker       |
| `../shared/`                                           | What crosses the network, used by the app and the server                                    |
| `../functions/api/`                                    | The Pages Function that passes `/api/*` to the Worker over the `API` binding                |

## Signing in

The app sends the browser to `/api/auth/start?provider=google&return=/class` with a link or `location.assign`, never a form or `fetch`. It comes back to that page signed in, or with `?sign-in=not-invited`, `unverified-email`, `denied` or `failed`. The redirect address to register with Google is `https://<the site>/api/auth/callback/google`, one for each address the site is used at.

The Worker needs `GOOGLE_CLIENT_ID` and `OWNER_EMAILS` (variables) and `GOOGLE_CLIENT_SECRET` (a secret: `wrangler secret put GOOGLE_CLIENT_SECRET`). Locally, put all three in `server/.dev.vars`, which git ignores. Google allows `http://localhost:8788/api/auth/callback/google` as a redirect address for testing.

## Inviting the first person

Only invited addresses can make an account. There is no endpoint for the first invitation: whoever holds the Cloudflare account adds it to the database. It lasts 14 days, and gives the person a space of their own.

```sh
npx wrangler d1 execute DB --config server/wrangler.jsonc --env="" --remote --command \
  "INSERT INTO invitations (id, email, created_at, expires_at) VALUES (hex(randomblob(11)), lower('you@school.org'), unixepoch() * 1000, (unixepoch() + 14 * 86400) * 1000)"
```

For the preview use `--env=preview`, and on your computer `--local` in place of `--remote`. An address listed in `OWNER_EMAILS` can then invite others (`POST /api/invitations`), as a school's admin can into their school.

A school is added the same way, then its admin is invited into it:

```sh
npx wrangler d1 execute DB --config server/wrangler.jsonc --env="" --remote --command \
  "INSERT INTO organizations (id, kind, name, created_at) VALUES (hex(randomblob(11)), 'school', 'Hill High', unixepoch() * 1000);
   INSERT INTO invitations (id, email, organization_id, is_admin, created_at, expires_at) SELECT hex(randomblob(11)), lower('admin@school.org'), id, 1, unixepoch() * 1000, (unixepoch() + 14 * 86400) * 1000 FROM organizations WHERE name = 'Hill High'"
```

## Endpoints

Changing requests send JSON and the site's `Origin`. Errors are `{"error":{"code":…}}` with the codes in `shared/api.ts`; anything someone may not do is `404 not_found`. Edits send the `version` they were made from, and get `409 conflict` if it moved on. Lists are capped (200 students in a class, 30 staff, 20 case managers a student).

| Path under `/api`                                                                                                 | What                                                                            |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `auth/providers`, `auth/start`, `auth/callback/:provider`, `auth/me`, `auth/sign-out`, `auth/sign-out-everywhere` | Signing in and out                                                              |
| `invitations`, `invitations/:id/withdraw`                                                                         | Invitations                                                                     |
| `classes`, `classes/:id`, `classes/:id/end`, `classes/:id/export`                                                 | Classes (GET, POST, PATCH, DELETE)                                              |
| `organizations/:id/approval`                                                                                      | An individual teacher's confirmation                                            |
| `classes/:id/students`, `…/students/matches`, `…/students/:studentId`, `students/:id`                             | Students                                                                        |
| `classes/:id/staff`, `…/staff/:userId`, `students/:id/case-managers`, `…/:userId`                                 | People                                                                          |
| `organizations/:id/members`, `…/members/:userId`                                                                  | Who belongs to an organization, and removing someone (its admin)                |
| `join/card`, `join/code`, `join/class`, `join/waiting`                                                            | A student joining (no session needed)                                           |
| `student/me`, `student/notice`                                                                                    | A student's own, and confirming what teachers can see                           |
| `classes/:id/cards`, `…/students/:studentId/card`, `…/code`                                                       | Making and cancelling cards and personal codes                                  |
| `classes/:id/code`, `…/waiting`, `…/joins`, `students/:id/sign-out`                                               | The class code, letting people in, when each last joined, signing a student out |
| `boards`, `boards/:id`, `…/updates`, `…/pictures`, `…/pictures/:pictureId`                                        | A teacher's own boards                                                          |

## Joining, and what guessing it takes

Students have no password. A **card** carries 32 random bytes after the `#` of its address, so it reaches no log, and can't be guessed. A **personal code** is 8 of 31 symbols (no 0, O, 1, I or L): 852,891,037,441 codes. A **class code** is 6 of them: 887,503,681.

One address may try 120 cards or codes a minute (a school shares one, and a class joins at once). The limit is Cloudflare's: approximate, and counted in each of its locations separately.

| Guessing                                              | Chance a guess is right | One address for a whole day |
| ----------------------------------------------------- | ----------------------- | --------------------------- |
| Some student's personal code, with 1,000 codes in use | about 1 in 853 million  | about 1 in 4,900            |
| Some class's code, with 20 classes open               | about 1 in 44 million   | about 1 in 260              |

Someone with many addresses gets proportionally further: from 100 of them for a day, about 1 in 50 for a personal code. A right class code only puts a name in a teacher's waiting list. A right personal code signs in as that student, who has class work and a display name, and nothing else. If that isn't good enough, the next step is a limit across all addresses, or longer codes.

**What the stored hash of a personal code is worth.** Only the SHA-256 of a code is kept, but there are few enough 8-character codes that someone holding a copy of the database could try them all in minutes. The hash stops the codes being read at a glance, not more. What limits the harm: such a copy already holds what a code would reach; a code signs in only while the student has an open class; a teacher can replace or cancel any code and sign a student out everywhere; and no code signs in as a teacher. Card secrets are too long for this. A class code is kept as it is: it is shown to the whole room, closes within 8 hours and only asks to join.

## Boards saved online

A board here is a teacher's own: nobody else can reach it, and students' boards stay on their device.

- **Content.** Each board has a Durable Object (`BoardRoom`, in the `us` jurisdiction) holding its Yjs updates in order. The app makes an id for each update, so sending one again adds nothing. `GET …/updates?after=N` answers in pages, as bytes (`shared/boards.ts`). Past 200 updates they are merged into one, which loses nothing. Something that isn't a Yjs update is refused and nothing changes.
- **Pictures** are in a private R2 bucket and come only through the Worker: PNG, JPEG, GIF or WebP, told from their first bytes, never SVG. A picture is answered as kept only once it is in storage; sent again while the first is still on its way, it is stored by whichever finishes, and a `409` means send it again. Today the app keeps pictures inside the board (as `data:` addresses, SVG among them), so B5's app side has to send them here or leave them in the board.
- **Room.** 20 MB a board and 1 GB a teacher, pictures included, checked in the statement that takes the room. Past it, saving answers `full`; reading, renaming and deleting still work.
- **Deleting** removes the board from the database at once, with a note of what is still owed (its room and pictures) that is cleared right after, or by the daily run.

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

**To try classes without any setup,** `npm run dev:class` starts the built app, the Worker and a made-up sign-in provider at one address, with made-up people to sign in as ([`test/bench/`](test/bench/server.ts)). `npm run test:e2e-class` runs the browser tests of the class area against it.

## Tests

`npm test` runs them with everything else; `npx vitest run --project server` runs only these. They start workerd with a local D1 through miniflare and bundle the Worker with wrangler, offline, in about 20 seconds. (`@cloudflare/vitest-pool-workers` doesn't support this project's version of Vitest yet.)

## Before deploying (step B9)

The D1 databases, Durable Objects and R2 buckets must be created with the `us` jurisdiction, which can't be changed later (see the comments in `wrangler.jsonc`, which also has placeholder database ids).

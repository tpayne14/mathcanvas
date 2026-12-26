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
| `src/sockets.ts`                                       | What opening a live socket needs                                                            |
| `src/classRoom.ts`, `src/routes/live.ts`               | A class's Durable Object for the live screens, and its endpoints                            |
| `src/work.ts`, `src/historyLog.ts`                     | A student's work: loading it, what each side may see, and the history of its board          |
| `src/deletion.ts`, `src/accessLog.ts`                  | Deleting a student or class, and the record of exports, deletions and (from B5) opened work |
| `src/licenses.ts`, `src/yearEnd.ts`, `src/account.ts`  | What needs a license, the yearly deletion, and deleting an account                          |
| `src/access/`                                          | Who may do what: `rules.ts` decides, `load.ts` loads its facts from D1                      |
| `migrations/`                                          | The database. Statements end with `;` at a line's end, with none inside one                 |
| `test/`                                                | Tests. `test/provider.ts` is the made-up provider: it answers from outside the Worker       |
| `../shared/`                                           | What crosses the network, used by the app and the server                                    |
| `../functions/api/`                                    | The Pages Function that passes `/api/*` to the Worker over the `API` binding                |

## Signing in

The app sends the browser to `/api/auth/start?provider=google&return=/class` with a link or `location.assign`, never a form or `fetch`. It comes back to that page signed in, or with `?sign-in=not-invited`, `unverified-email`, `denied` or `failed`. The redirect address to register with Google is `https://<the site>/api/auth/callback/google`, one for each address the site is used at.

The Worker needs `GOOGLE_CLIENT_ID` and `OWNER_EMAILS` (variables) and `GOOGLE_CLIENT_SECRET` (a secret: `wrangler secret put GOOGLE_CLIENT_SECRET`). Locally, put all three in `server/.dev.vars`, which git ignores. Google allows `http://localhost:8788/api/auth/callback/google` as a redirect address for testing.

## Inviting the first person

Only invited addresses can make an account. There is no endpoint for the first invitation: whoever holds the Cloudflare account adds it to the database. On the preview, the deploy script does this for the addresses in `OWNER_EMAILS` ([`docs/hosting.md`](../docs/hosting.md), "Classes on the preview"). It lasts 14 days, and gives the person a space of their own. The daily run deletes an invitation, address and all, once it is used, withdrawn or expired.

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

## Looking at stored records

Only to fix a problem a school reports, carry out its request, keep the service secure or because the law requires it ([`docs/security-design.md`](../docs/security-design.md), section 0), and then only this way:

```sh
node server/scripts/operator-read.mjs --remote --organization=ID --class=ID --reason=problem \
  --sql="SELECT id, title FROM givens WHERE class_id = 'ID'"
```

`--reason` is `problem`, `request`, `security` or `legal`. It writes an `operator_access` line in the organization's access log (the school's admin reads it; with `--class`, the class's teachers too), and only if that line was written does it run the one `SELECT` and print the rows. It then prints what to tell the school; **send it**. Name the class whenever the look is at one class's records. Add `--env=preview` for the preview, `--local` in place of `--remote` on your computer.

What it doesn't do: it doesn't limit the query to that school or class, so ask only for what the problem needs; it reads the D1 database only (a board's content is in its Durable Object and pictures are in R2, which have no tool); and nothing stops whoever holds the Cloudflare account from reading any of it directly, with no line written. Deleting a class deletes its log lines, these among them.

## Endpoints

A teacher's or admin's session lasts 30 days, and ends sooner if nothing has used it for 14 (`STAFF_IDLE`; the last use is noted at most once an hour; an app left open and online keeps using it). A student's own device stays signed in until the class ends, a shared device 8 hours.

Changing requests send JSON and the site's `Origin`. A request that names a person (`?as=<id>`) is answered `signed_out` if the session is anyone else's: the app's queue of unsent changes always says whose they are. Errors are `{"error":{"code":…}}` with the codes in `shared/api.ts`; anything someone may not do is `404 not_found`. Edits send the `version` they were made from, and get `409 conflict` if it moved on. Lists are capped (200 students in a class, 30 staff, 20 case managers a student). A body may be 64 KB unless its route says more, and a larger one is read only for someone signed in.

| Path under `/api`                                                                                                 | What                                                                                         |
| ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `auth/providers`, `auth/start`, `auth/callback/:provider`, `auth/me`, `auth/sign-out`, `auth/sign-out-everywhere` | Signing in and out                                                                           |
| `me` (DELETE)                                                                                                     | Deleting one's own account (see below)                                                       |
| `licenses`, `organizations/:id/licenses`, `…/:licenseId`, `…/end`                                                 | Licenses (see Licenses)                                                                      |
| `classes/:id/reopen`, `classes/:id/access-log`, `organizations/:id/access-log`                                    | Reopening an ended class, and the access log (see below)                                     |
| `health`, `health/ready`                                                                                          | Is it up; and, after a deploy, can the storage be read and does the visitor's address arrive |
| `invitations`, `invitations/:id/withdraw`                                                                         | Invitations                                                                                  |
| `classes`, `classes/:id`, `classes/:id/end`, `classes/:id/export`, `classes/:id/students/:id/export`              | Classes (GET, POST, PATCH, DELETE); the two exports write the download to the access log     |
| `organizations/:id/approval`                                                                                      | An individual teacher's confirmation                                                         |
| `classes/:id/students`, `…/students/matches`, `…/students/:studentId`, `students/:id`                             | Students                                                                                     |
| `classes/:id/staff`, `…/staff/:userId`, `students/:id/case-managers`, `…/:userId`                                 | People                                                                                       |
| `organizations/:id/members`, `…/members/:userId`                                                                  | Who belongs to an organization, and removing someone (its admin)                             |
| `join/card`, `join/code`, `join/class`, `join/waiting`, `join/cancel`                                             | A student joining (no session needed)                                                        |
| `student/me`, `student/notice`                                                                                    | A student's own, and confirming what teachers can see                                        |
| `classes/:id/cards`, `…/students/:studentId/card`, `…/code`                                                       | Making and cancelling cards and personal codes                                               |
| `classes/:id/code`, `…/waiting`, `…/joins`, `students/:id/sign-out`                                               | The class code, letting people in, when each last joined, signing a student out              |
| `boards`, `boards/:id`, `…/updates`, `…/pictures`, `…/pictures/:pictureId`                                        | A teacher's own boards                                                                       |
| `assignments`, `assignments/:id` (GET, POST, PATCH, DELETE), `…/key`, `…/give`                                    | A teacher's own assignments, their keys, and giving one to a class                           |
| `assignments/:id/share` (POST, DELETE), `shared/copy`                                                             | Making and cancelling a share link, and taking a copy by one                                 |
| `classes/:id/given`, `given/:id` (GET, PATCH, DELETE), `…/key`, `…/correct`, `…/students`                         | What a class was given: where each student is, releasing, corrections                        |
| `student/work`, `student/supports`                                                                                | A student's list of work, and the supports that apply to it                                  |
| `work/:id`, `…/open`, `…/answers`, `…/hand-in`                                                                    | One student's work: seeing it, starting it, answering, handing in                            |
| `work/:id/updates`, `…/history`, `…/pictures`, `…/pictures/:pictureId` (`?layer=work\|marks\|help`)               | Its board, and the teacher's marks and help on it                                            |
| `boards/:id/live`, `work/:id/live` (`?layer=work\|marks\|help`)                                                   | A socket that says there is something new (see Live)                                         |
| `work/:id/marks`, `…/return`, `…/accept-late`                                                                     | Marking, sending back, counting what arrived after a test's time                             |
| `classes/:id/live` (a socket), `…/live/pause`, `…/tools`, `…/show`, `…/question`, `…/clear-stuck`                 | The class's room, for its teacher, co-teacher or aide                                        |
| `classes/:id/live/stuck`, `…/answer`                                                                              | A student, for themself                                                                      |
| `classes/:id/shown/updates?after=`                                                                                | What is shown to the class, read-only, naming nobody                                         |
| `classes/:id/shown/answers`                                                                                       | The shown work’s questions and latest answers, naming nobody                                 |
| `students/:id/profile` (GET, PUT)                                                                                 | Extra time, hints, calculator, fewer questions                                               |
| `students/:id/goals`, `…/:goalId`, `…/end`, `…/points`, `…/links`, `students/:id/goal-exports`                    | A student’s goals and their data (see Goals)                                                 |

## Goals

A student's goals and their data points ([`shared/goals.ts`](../shared/goals.ts)), for the class's teacher, co-teacher and aide and a linked case manager. **A student never gets any of it**, and neither does a school admin; refusals are `404 not_found`. Seeing is `goals.see`; adding, changing and removing a point `goals.add` (aides too); making, changing, ending and deleting a goal and linking questions `goals.change` (not an aide). What is readable about a goal or point is in one `body` field, so end-to-end encryption can replace it.

| Under `/api/students/:studentId`                        |                                                                                                                   |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `GET goals?from=&to=`                                   | Goals, each with its links and its points in that time (milliseconds, ends included)                              |
| `POST goals {body}`                                     | Make one (at most 50 a student)                                                                                   |
| `PATCH goals/:id {body, version}`                       | Change it; the kind of measure can't change once it has points or links (`409`)                                   |
| `POST goals/:id/end {version}`                          | End it: it stays, and questions give it no new points                                                             |
| `DELETE goals/:id`                                      | Delete it and its points                                                                                          |
| `POST goals/:id/points {at, body}`                      | A typed point                                                                                                     |
| `PATCH`, `DELETE goals/:id/points/:pointId`             | Change or remove one; a question's point takes only a note and the help given (`409`)                             |
| `POST`, `DELETE goals/:id/links {givenId, questionIds}` | Link or unlink questions given to this student, in a class whose work you may see; unlinking removes their points |
| `POST goal-exports`                                     | Called as a report or file is made, for the access log                                                            |

**Points from linked questions** (`server/src/goals.ts`) are brought up to date whenever the goals are read. A question counts once a teacher or aide has marked it (points, or done or not), or once the work is handed in or a test's time is up and the computer could check it. There is one point a goal, work and question; it follows the mark, and one someone removed isn't made again. Its value is points out of the question's points, or 1 or 0 out of 1. The time taken is known only for work of one question (first open to hand-in, less the class's pauses), so only such work gives a goal about time a point. A goal about help takes no links. When what was given is taken back, the points stay, without the work's ids.

Opening a student's goals is written to the access log (once an hour a person), as are each export and each deleted goal. Goals, links and points go with their student.

## Licenses

A school or an individual teacher's space needs a live license to make classes and to change them. There is no payment here: the app's owner switches one on by hand, and there is no screen for it yet.

| Under `/api`                                  |                                                                                |
| --------------------------------------------- | ------------------------------------------------------------------------------ |
| `GET licenses`                                | The owner: every organization (its id, name and kind) and its licenses         |
| `GET organizations/:id/licenses`              | The owner, or the organization's admin (who isn't sent the owner's note)       |
| `POST organizations/:id/licenses`             | The owner: `{startsOn, endsOn, note?}`, whole days, both included              |
| `PATCH organizations/:id/licenses/:licenseId` | The owner: the same body. One that was ended can't be changed (`409 conflict`) |
| `POST …/licenses/:licenseId/end`              | The owner: ends it now, or cancels one not yet started. The body is `{}`       |

**Live** means a license that wasn't ended covers today (the day in Hawaii, the last US state to finish it). `GET auth/me` says for each of one's organizations `license: {live, until}`: `until` is the last day of the unbroken run of licenses (a renewal that follows on counts), or the last day that was covered, or `null`.

The first license of a site is switched on like the first invitation (below), if not through the endpoints:

```sh
npx wrangler d1 execute DB --config server/wrangler.jsonc --env="" --remote --command \
  "INSERT INTO licenses (id, organization_id, starts_on, ends_on, made_by, made_at) SELECT hex(randomblob(11)), id, '2026-12-01', '2027-06-30', 'by-hand', unixepoch() * 1000 FROM organizations WHERE name = 'Hill High'"
```

(A space of one's own is named after its teacher. For the preview, `--env=preview`.)

### Without a live license

No license yet and one that has ended are the same: no new classes, and the classes there are can be read, downloaded and deleted, not changed. The answer is `409 license_ended`, given only to someone who could otherwise have done it, so it says nothing to anyone else. It is checked in one place, `requireAccess` ([`src/http.ts`](src/http.ts)): every route that isn't a `GET` or `DELETE` and asks about a class or a student is refused unless it says `worksUnlicensed`. [`test/licenses.test.ts`](test/licenses.test.ts) lists every changing route as refused or open, so a new one fails it until someone has said which.

**Refused:**

| Under `/api`                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------- |
| `POST classes`, `PATCH classes/:id`, `POST classes/:id/end`, `…/reopen`                                                               |
| `POST classes/:id/students`, `…/students/matches`, `PATCH students/:id`, `PUT students/:id/profile`                                   |
| `POST classes/:id/staff`, `POST students/:id/case-managers`                                                                           |
| `POST classes/:id/cards`, `…/students/:studentId/card`, `…/code`, `POST classes/:id/code`, `…/waiting/:requestId`, `POST join/class`  |
| `POST assignments/:id/give`, `PATCH given/:id`, `POST given/:id/correct`, `…/students`                                                |
| `POST work/:id/open` (the first time: opening what was opened before only reads), `…/answers`, `…/hand-in`, `…/updates`, `…/pictures` |
| `PUT work/:id/marks`, `POST work/:id/return`, `…/accept-late`                                                                         |
| `POST classes/:id/live/pause`, `…/tools`, `…/question`, `…/clear-stuck`, `…/show`, `…/stuck`, `…/answer`                              |
| `POST students/:id/goals`, `PATCH …/:goalId`, `POST …/end`, `…/points`, `PATCH …/points/:pointId`, `POST …/links`                     |

**Still works:** everything read (lists, work, keys, goals, `export`, the access logs), every `DELETE` (deleting, cancelling a card, code or share link, taking someone's access away), signing in and out, a student signing in by card or code and confirming the notice, signing a student out, `goal-exports`, invitations, the approval, licenses, and a teacher's own boards and assignments (they aren't a class's). A device holding a student's work that is refused keeps it, as after any failure.

## Keeping and deleting

A class belongs to the school year it was made in (from 1 July, by the date in UTC) and is deleted on **31 August** after that year (`classes.delete_on`, [`src/yearEnd.ts`](src/yearEnd.ts)). The Worker's daily run deletes each class whose day has come, as deleting it by hand does: everything in it, and the goals and records of students then in no class. Each class goes in one batch, so a run that stops or fails part way leaves the rest whole for the next day; 500 a run at most. The rooms and pictures are cleared from `board_cleanups`, retried until done. There is no archive.

`GET auth/me` lists, from 1 August, `deletions: [{classId, name, deleteOn}]`: the classes one teaches or co-teaches that go on the coming 31 August. The screens make the warnings from it ([`src/class/logic/keeping.ts`](../src/class/logic/keeping.ts)).

A class that was ended can be **reopened** by its teacher or co-teacher (`POST classes/:id/reopen {version}`), with a live license, until the day it is deleted. A last day that has passed is cleared.

## The access log

Who opened a student's work or goals, exported or deleted, when a license was switched on, changed or ended (`license_on`, `license_change`, `license_end`: the app's owner, who has no name there unless they belong to the organization), and when an account was deleted (`account_delete`, one line in each organization it belonged to, naming no one). Ids only in the table; the license and account lines are in the organization's log, not a class's. Newest first, `?limit=` 1 to 100 (50), and `?before=` the last page's `next`.

| Under `/api`                       |                                                                                                      |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `GET classes/:id/access-log`       | The class's teacher and co-teacher: the class's lines and its students' goals', with their names     |
| `GET organizations/:id/access-log` | The admin: all of the organization's, with no class or student named (an admin doesn't see students) |

A line is `{id, at, actor: {kind, name}, action, target: {kind, name}, classId}`, in codes for the screens to word ([`shared/accessLog.ts`](../shared/accessLog.ts)). An actor is `staff` (named only if they belong or belonged to the organization), `deleted` (a deleted account) or `system` (the yearly deletion). A target that no longer exists has no name.

## Deleting an account

`DELETE /api/me`, from the site's own pages, for the signed-in adult ([`src/account.ts`](src/account.ts)). Refused, changing nothing:

- `409 last_teacher`: they are the only teacher or co-teacher of a class that isn't due for deletion.
- `409 last_admin`: they are the only admin of a school, or of a space of their own that still has such a class (a co-teacher's) or another member (remove them first).

Otherwise, in one batch: their boards and assignments (rooms and pictures after), share links, sessions, memberships, case links and invitations. A space of their own goes with them, with its licenses and access log, only if it holds nothing of anyone else's: where someone else's board or assignment is left (a member since removed), the space stays without them. Nothing of another person's is ever deleted. Classes, given assignments, students' work, marks and goals stay. Their access log lines keep the action, with the actor as a deleted account. Elsewhere a random id of theirs remains on what they gave or made, naming no one.

## Live

Two addresses open a WebSocket: `boards/:id/live`, and `work/:id/live?layer=work|marks|help`. **No content travels over one.** It says only `{"seq": n}` after an update is kept in that board's (or layer's) room, and the device fetches it over `…/updates`, under the same rules as always. The one thing it may send is `{"type":"ping"}`, answered `{"type":"pong"}`; anything else closes it (1008).

To open one: an `Upgrade: websocket` GET, a signed-in session, an `Origin` that is the site's own (a socket isn't covered by `SameSite`), and the right to read that board or layer; a student's `marks` only once they may see them. Anything else is `404 not_found` (no session: `401`). Every socket is closed after an hour, so the checks run again, and when its board is deleted; a socket that outlives someone's right to read gives away only that something changed. The room hibernates with them, keeping ids and the time each opened, and nothing about a socket is logged beyond the request's own line.

## Joining, and what guessing it takes

Students have no password. A **card** carries 32 random bytes after the `#` of its address, so it reaches no log, and can't be guessed. A mark before them (`o.` own, `s.` shared) lets the page ask "Is this your own device?" before using an own-device card. The server goes by its own record: a sign-in is a shared one (8 hours) if the card is a shared card, or unless the device is said to be the student's own. A **personal code** is 8 of 31 symbols (no 0, O, 1, I or L): 852,891,037,441 codes. A **class code** is 6 of them: 887,503,681.

One address may try 120 cards or codes a minute (a school shares one, and a class joins at once). The limit is Cloudflare's: approximate, and counted in each of its locations separately. An IPv6 address is counted by its first 64 bits ([`src/address.ts`](src/address.ts)), as are the limits on signing in and on share links.

| Guessing                                              | Chance a guess is right | One address for a whole day |
| ----------------------------------------------------- | ----------------------- | --------------------------- |
| Some student's personal code, with 1,000 codes in use | about 1 in 853 million  | about 1 in 4,900            |
| Some class's code, with 20 classes open               | about 1 in 44 million   | about 1 in 260              |

Someone with many addresses gets proportionally further: from 100 of them for a day, about 1 in 50 for a personal code. A right class code only puts a name in a teacher's waiting list. A right personal code signs in as that student, who has class work and a display name, and nothing else. If that isn't good enough, the next step is a limit across all addresses, or longer codes.

**What the stored hash of a personal code is worth.** Only the SHA-256 of a code is kept, but there are few enough 8-character codes that someone holding a copy of the database could try them all in minutes. The hash stops the codes being read at a glance, not more. What limits the harm: such a copy already holds what a code would reach; a code signs in only while the student has an open class; a teacher can replace or cancel any code and sign a student out everywhere; and no code signs in as a teacher. Card secrets are too long for this. A class code is kept as it is: it is shown to the whole room, closes within 8 hours and only asks to join.

A browser waiting to be let in holds a cookie for that request. Signing in by card or personal code, signing out, and "stop waiting" (`join/cancel`) drop the request, so on a shared device a later yes can't sign the next person in as whoever walked away.

## Boards saved online

A board here is a teacher's own: nobody else can reach it, and students' boards stay on their device.

- **Content.** Each board has a Durable Object (`BoardRoom`, in the `us` jurisdiction) holding its Yjs updates in order. The app makes an id for each update, so sending one again adds nothing. `GET …/updates?after=N` answers in pages, as bytes (`shared/boards.ts`). Past 200 updates they are merged into one, which loses nothing. Something that isn't a Yjs update is refused and nothing changes.
- **Pictures** are in a private R2 bucket and come only through the Worker: PNG, JPEG, GIF or WebP, told from their first bytes, never SVG; anything else is `415` and isn't kept, and one is at most 20 MB. They aren't scanned for viruses; they are served to be saved, never run, and aren't cached. A picture is answered as kept only once it is in storage; sent again while the first is still on its way, it is stored by whichever finishes, and a `409` means send it again. Today the app keeps pictures inside the board (as `data:` addresses, SVG among them), so B5's app side has to send them here or leave them in the board.
- **Room.** 20 MB a board and 1 GB a teacher, pictures included, checked in the statement that takes the room. Past it, saving answers `full`; reading, renaming and deleting still work.
- **Deleting** removes the board from the database at once, with a note of what is still owed (its room and pictures) that is cleared right after, or by the daily run.

## Assignments and students' work

**An assignment** belongs to the teacher who made it, as a board does: only they see or change it. Its board is one of their boards (`boardId`: saved and read with the boards' endpoints, not listed among "My boards", and deleted only with the assignment). Deleting an assignment (`DELETE /api/assignments/:id`) deletes the original and leaves what was given in place, work and all. With `{withGiven: true}` what was given goes too, but only for someone who may delete class work (`class.delete`) in every one of those classes; otherwise it is refused and nothing changes. The questions ([`shared/questions.ts`](../shared/questions.ts)) hold only what a student may see, each under an id the app makes and keeps; the board's object for a question carries that id. What is right is in a key kept in a table of its own, read by `GET …/key` alone. **The app must never write a key into the board** (Q2): the server copies the board as it is and can't tell an answer from any other text.

**Giving it** freezes a copy: title, settings, questions, key, board and pictures. The copy must fit in the room it will count toward, the class's teacher's (or a co-teacher's where there is no teacher), not the giver's, or the answer is `409 full`. Later edits don't change work already given out. The board is copied as it looks now: built through a document that discards deleted content, so nothing erased or written over reaches a student (the names of removed map entries, which the app makes itself, are all that remain of them). Each student gets a work with a random seed. A student with "fewer questions" on their profile leaves out every other one, unless the teacher says which.

**A correction** is sent on purpose: `POST /api/given/:id/correct` with the questions and keys that replace those of the same id (the same kind of question). Answers already in are checked again with it. A mark a teacher typed is kept apart and never overwritten.

**Sharing a copy.** The assignment's maker can make a link (`POST /api/assignments/:id/share`), `https://<site>/class/copy#<token>`: 32 random bytes after the `#`, so it reaches no log. It is answered once; only its SHA-256 is kept. One link of an assignment works at a time: a new one cancels the one before, and `DELETE` cancels. `GET /api/assignments/:id` says whether one is working (`shared`), never what it is. A signed-in teacher or aide of any organization, never a student, sends the token in the body of `POST /api/shared/copy` with `organizationId`, one of their own, and gets an assignment of their own: title (+ " (copy)"), settings, questions, key, board (erased content discarded) and pictures, counted in their room (`409 full`). Crossing organizations is meant: it is the maker's own teaching material. Nothing about students, what was given out, marks or the maker goes with it. A wrong or cancelled token, or one whose maker has left the organization it was made in, is `404 not_found`; an address may try 120 times a minute. The app keeps the token in the tab's `sessionStorage` only until it is used.

**Held back.** A test, and anything checked later, keeps its key on the server until the teacher releases it (`PATCH /api/given/:id {released: true}`, for the whole class at once). A student may know only once it is released **and** they have handed in or their test's time has run out, so someone who was away doesn't get it. Until then their view says `key: "held"`: no key, verdicts, points, teacher's comments or pen marks (work sent back shows the comments and pen). Practice checked right away sends the key with the work. The server always checks again itself.

**Answers** are entries with ids the device makes (`{id, questionId, answer, check, deviceAt, n}`), sent with `sentAt`, the device's clock at sending. Sending one again adds nothing, and the result is the same in any order: it is worked out from the set of entries ([`shared/marking.ts`](../shared/marking.ts)). Checked right away: the first `tries` checks count, in the order the student made them; once right, it stays right; handing in checks an unchecked answer while a try is left. Unless a try is right, one that couldn't be read keeps the question at "look", with the best share so far. Checked later: the latest answer counts.

**What doesn't count** (it is kept, and the teacher sees it):

- After a hand-in that locks the work (every test; practice when the teacher chose): anything the server didn't have then. **A hand-in carries every answer the device hasn't had confirmed**, so nothing made before it is lost. A later hand-in adds nothing.
- A test's time runs on the server's clock from the first open (`POST …/open`), times the student's extra time, plus 30 seconds. What reaches the server after that doesn't count, whatever the device says, until the teacher accepts it (`…/accept-late`), with the device's times beside it. More extra time given while a test runs counts; less takes nothing away.
- **The clock stops while the class is paused**, and the time paused is added back. Each pause is a row in `class_pauses` (`ended_at` NULL while it runs; written by the class's room when it pauses and resumes, so the two can't differ for long, and D1 is the record). A test's end is worked out in one place (`deadlineOf` in `src/work.ts`, by `endAfterPauses` in `src/pauses.ts`): a pause counts from the later of its start and the first open, only if it begins before the end as it then stands (the 30 seconds come after), and while one runs the end moves with the clock, so the work doesn't lock by time. Ending a class ends its pause; deleting it deletes the pauses. A due date is not moved. Offline, the device counts by its own clock, standing still while it knows the class is paused.
- After a due date that the teacher chose to lock: what was made after it. What was made before (finished offline) is taken and marked.
- While a key is held back: what reaches the server after the student could see it (the later of the release, and the first hand-in or the test's time running out), even if made before and sent late. What a first hand-in carries counts. Not after the teacher has since sent the work back, or accepted late answers. Changes to the board from then on are kept and marked late.

A work takes 200 hand-ins at most (`409 limit`); the list of what was handed in is kept only where handing in locks the work. The times sent with a board change (`deviceAt`, `sentAt`) are whole numbers of milliseconds, or it is `400 bad_request`.

`offline` marks work sent two minutes or more after it was made; `late` marks a first hand-in after the due date.

**The work's board** is a room of its own, begun from the given board at the first look. Students write in the `work` layer. Teachers, co-teachers and aides have two layers over it, each a room of its own, that a student never writes: `help` (what is written on the board in a live lesson; the student reads it at once, rebuilt as below, and nothing more is taken from anyone once the work locks) and `marks`, which students read once they may know the answers, and only as it is now: it is rebuilt without anything erased or written over. Staff and the history keep everything. Every change keeps who made it. After a lock, the student's changes made before it still arrive (marked late in the history), and nothing else is taken (`409 locked`). The room counts toward the 1 GB of the class's teacher, or of its co-teacher if it has no teacher (a class keeps one of the two, so students' work always counts toward someone's limit); a full teacher never stops answers or handing in.

**History.** Unlike a teacher's board, a student's is never merged: each change keeps its place, the server's time and the device's. Changes by one person within 5 seconds of each other (by both clocks) are joined, for at most 20 seconds or 64 KB, and every 200 entries a snapshot is kept for opening quickly. Measured with the app's own document code: a 70-minute assignment with 800 pen strokes and 20 typed equations made 1,185 changes, kept as 131 entries of 1.28 MB, the same bytes as merged, so about 15 such assignments fit under one board's 20 MB. The snapshot is a second copy, not counted.

**The class grid** (`GET /api/given/:id`) reads answers only for work whose kept result is out of date. Measured on a computer (workerd and a local D1), 36 students with 20 questions and 100 answers each: about 10 ms with results kept, 70 ms working them all out; with 2,000 answers each, 15 ms and 300 ms.

**Opening a student's work** (its view, board or history) by a teacher or aide writes one access log line an hour.

## The class's room

One Durable Object per class (`ClassRoom`, in `us`), for the live screens. **No content travels over its socket**, only the class's state and pokes (`{workId, seq}` for a board, `answers` with a work's id when its answers arrive; both to staff only); content is read over HTTP by the usual rules. Messages are checked by [`shared/live.ts`](../shared/live.ts) on both ends. Who may: the rules' `live.run` (the class's teacher, co-teacher or aide; not a case manager or an admin) and `live.join` (a student, for themself), both only while the class is open. The socket also needs the site's own `Origin`.

- **A socket** takes only `{"type":"ping"}` and `{"type":"visible","here":…}`; anything else closes it (1008). It is closed after an hour, or when the sign-in runs out if that is sooner, so the sign-in and the rules are checked again on the next one. A person has at most five.
- **A right that ends closes the socket at once** (1008, [`src/liveRooms.ts`](src/liveRooms.ts)): a staff member taken out of the class or the organization, a student taken out of the class or deleted, any sign-out (their own, everywhere, a teacher's, another person signing in on their browser), and the class ending or being deleted. A new route that ends a right calls it too. Signing out on one device closes that person's sockets on their others, which open again.
- **In storage:** the pause and its words (plain text, 200 characters; when each pause began and ended is in D1, `class_pauses`), the tools (calculator and hints only; access supports can't be switched off), what is shown (a board id of the teacher's own, or a work id), and the quick question (never a key). Deleting the class empties it.
- **Never in storage:** who is here or away, who is stuck (both kept on the student's socket, and gone with it) and the answers to the quick question (in memory; the room stays awake while it holds any, and forgets them when nobody is connected). The student's device says stuck and its answer again after reconnecting.
- **Students are told:** the pause and words, the tools, the question, whether something is shown, since when, and whether it is a board or a student’s work (never which or whose), and whether they themself are marked stuck. Never anyone else's presence, stuck or answer. **Staff are told** everything, students by id.
- **What is shown** is read at `…/shown/updates`, only while shown, rebuilt without anything erased or written over. `…/shown/answers` gives a shown work's questions (with no points or made-up numbers' rules) and latest answers, and never a key, verdict or comment. Staff reading a student's work this way is logged as opening it. When it changes, everyone is sent `{"type":"shown","seq":…}`: for a student's work by the wall's pokes (its board and its answers), for a teacher's board by saving to it (`live_shown` in D1 lists which classes are shown which board).

## Checking answers

[`shared/checking.ts`](../shared/checking.ts) is the same on the device and the server. Math is compared by [`shared/mathCompare.ts`](../shared/mathCompare.ts): its own bounded reader of plain text and LaTeX, then the shape of what was written and numbers tried in it. **"Wrong" is said only with a witness**, a value where the two plainly disagree; anything it can't read or settle is "look" (needs a look by the teacher). `form: "exact"` wants the same writing (order of a sum or product aside); `tolerance` allows decimals to be that far off.

There is no computer algebra on the server: the app's Compute Engine is 6.1 MB minified (1.9 MB gzipped) and took about 0.4 s to start in workerd, against the Worker's whole bundle of 0.5 MB (114 KB gzipped) with this comparison. An ordinary check takes a few milliseconds; a comparison and a student's whole work each have a fixed budget (about a second of CPU at the very worst), past which it is "look". The free plan's 10 ms of CPU a request would not be enough for the worst case: the paid plan (plan section 4) is.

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

## What it connects to, logs and uses for secrets

**Connections.** The Worker calls one outside service, Google's sign-in (the fixed issuer `https://accounts.google.com` and the token and key addresses it publishes), over HTTPS, without following redirects. It reaches D1, R2 and the Durable Objects through Cloudflare bindings, and is reached only through the Pages service binding. Nobody can give it an address to call. The browser is told to reach this site only (`connect-src 'self'`); voice input and online read-aloud voices are the browser's own ([`docs/hosting.md`](../docs/hosting.md)).

**Logs.** Two, and no others. Cloudflare Workers Logs, kept for as long as the account's plan keeps them: one line a request (`method`, the route's pattern, `status`, `ms`; `event` for how a sign-in ended or that the access rules refused, `error` for the kind of an unexpected failure), and a line when a cleanup, a merge, a snapshot or the yearly deletion fails. Cloudflare stamps each with the time in UTC. They hold no names, ids, addresses, codes, cookies or content, and whoever can sign in to the Cloudflare account can read them. The access log in D1 (below) says who opened, exported or deleted what.

**Secrets and cryptography.** One secret, `GOOGLE_CLIENT_SECRET`, a Worker secret. No cryptography of our own, and no keys of our own: TLS and encryption at rest are Cloudflare's; random ids, tokens and codes come from `crypto.getRandomValues`; SHA-256 (Web Crypto) is kept of session, card, code and share tokens; Google's ID tokens are checked against Google's published keys by `oauth4webapi`.

## Tests

`npm test` runs them with everything else; `npx vitest run --project server` runs only these. They start workerd with a local D1 through miniflare and bundle the Worker with wrangler, offline, in about 20 seconds. (`@cloudflare/vitest-pool-workers` doesn't support this project's version of Vitest yet.)

## Before deploying (step B9)

The D1 databases, Durable Objects and R2 buckets must be created with the `us` jurisdiction, which can't be changed later (see the comments in `wrangler.jsonc`, which also has placeholder database ids).

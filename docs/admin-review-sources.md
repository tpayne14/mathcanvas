# Where each statement in admin-review.md is true

For whoever changes [`admin-review.md`](admin-review.md) (shown in the app at `/class/about-for-schools`): each statement and the file and line that make it true. Line numbers as of 26 December 2026. Change both files together. Statements that rest on a vendor, a design document or something being absent say so.

## Status and what it does

- Draft, no lawyer has checked it: `src/class/screens/Approval.tsx:87`, `docs/admin-review.md:3`
- Classes aren't in use with real students; production has no server or database yet: `server/wrangler.jsonc:1`, `server/wrangler.jsonc:9`
- The school has to approve first (a single teacher confirms it before making a class; a school account is not asked in the app): `server/src/access/rules.ts:196`, `server/src/access/rules.ts:193`
- The board alone needs no account and sends nothing to our server: `src/main.tsx:38`, `e2e/no-license.spec.ts:54`
- Class work is sent to and stored on the server: `server/migrations/0007_assignments.sql:100`, `server/src/routes/work.ts:387`
- Teachers sign in with Google (the only provider offered): `server/src/auth/providers.ts:24`, `server/src/auth/providers.ts:4`
- Students join by QR card, personal code or class code; no account, email or password: `server/migrations/0004_joining.sql:6`, `server/migrations/0004_joining.sql:16`, `server/migrations/0004_joining.sql:24`, `server/migrations/0001_base.sql:20`

## Stored about students

- A display name is the only identifier; no email, birthday, address, photo, voice, location or diagnosis field: `server/migrations/0001_base.sql:97`, `server/migrations/0007_assignments.sql:137`
- Class list: `server/migrations/0001_base.sql:106`
- Hashes of card secret and personal code; when made, used, last joined and how; name while waiting: `server/migrations/0004_joining.sql:9`, `server/migrations/0004_joining.sql:18`, `server/migrations/0004_joining.sql:52`, `server/migrations/0004_joining.sql:32`
- Notice confirmed: wording and time: `server/migrations/0004_joining.sql:59`
- Sign-in: token hash, end, shared device: `server/migrations/0001_base.sql:134`
- Given work: order and numbers, left out, opened, returned, handed in, extra time, computer result: `server/migrations/0007_assignments.sql:65`
- Answers and hand-ins, with who entered them: `server/migrations/0007_assignments.sql:100`, `server/migrations/0007_assignments.sql:114`
- Work board, pictures, history with time and author; marks and help layers beside it: `server/src/historyLog.ts:2`, `server/migrations/0007_assignments.sql:89`, `server/src/routes/work.ts:186`
- Marks: `server/migrations/0007_assignments.sql:126`
- Supports: `server/migrations/0007_assignments.sql:138`
- Goals, data points, links (free text in `body`): `server/migrations/0012_goals.sql:6`, `server/migrations/0012_goals.sql:36`, `server/migrations/0012_goals.sql:22`, `shared/goals.ts:45`
- Case manager links: `server/migrations/0001_base.sql:120`
- Live lesson storage: `server/src/classRoom.ts:5`, `server/src/classRoom.ts:6`, `server/migrations/0010_class_pauses.sql:3`, `server/migrations/0009_live_shown.sql:3`

## Stored about staff

- Name, email, Google's account number: `server/migrations/0001_base.sql:21`
- Membership, admin, class roles: `server/migrations/0001_base.sql:31`, `server/migrations/0001_base.sql:82`
- Invitations: `server/migrations/0001_base.sql:43`
- Approval confirmation: `server/migrations/0003_classes.sql:9`
- Sessions as hashes: `server/src/sessions.ts:3`
- Boards, pictures, assignments, answer keys, share links: `server/migrations/0005_boards.sql:6`, `server/migrations/0005_boards.sql:21`, `server/migrations/0007_assignments.sql:7`, `server/migrations/0007_assignments.sql:23`, `server/migrations/0008_shares.sql:3`
- School name, license dates and note: `server/migrations/0001_base.sql:13`, `server/migrations/0013_licenses.sql:7`

## Keeping

- 31 August ending the school year; from 1 July counts for the coming year: `server/src/yearEnd.ts:17`, `server/migrations/0001_base.sql:66`
- Daily run; may finish a day later (the date used is UTC-10 and the run is 09:23 UTC): `server/wrangler.jsonc:50`, `server/src/access/dates.ts:5`, `server/src/yearEnd.ts:27`
- What goes with a class; students in no other class go, with goals: `server/src/deletion.ts:24`, `server/src/deletion.ts:41`, `server/migrations/0012_goals.sql:3`, `server/migrations/0007_assignments.sql:150`, `server/src/boards.ts:95`
- Warnings from 1 August and 24 August, in the app only: `server/src/yearEnd.ts:45`, `src/class/logic/keeping.ts:14`, `src/class/screens/keeping/Warning.tsx:17`
- No email is sent: `src/class/screens/School.tsx:132`
- Teacher boards, accounts, school records and licenses have no time limit (the daily run clears only expired or unused sessions, sign-ins, join requests, class codes, spent invitations and ended classes): `server/src/cleanup.ts:4`, `server/src/index.ts:14`
- Invitations deleted by the daily run once accepted, withdrawn or expired: `server/src/cleanup.ts:16`
- Sessions: 30 days, 8 hours shared, students until their classes end: `server/src/sessions.ts:13`, `server/src/sessions.ts:14`, `server/src/studentAccess.ts:14`
- Staff sessions (not students') also end after 14 days unused; the last use is noted at most once an hour: `server/src/sessions.ts:16`, `server/src/sessions.ts:97`, `server/src/sessions.ts:102`, `server/src/cleanup.ts:7`
- An open page that checks for changes counts as use (any signed-in request reads the session; pages poll only while visible): `server/src/sessions.ts:102`, `src/class/logic/boards/open.ts:67`, `src/class/logic/poll.ts:23`
- Class code 8 hours, join request 30 minutes, sign-in 10 minutes, invitation 14 days: `server/src/routes/cards.ts:16`, `server/src/routes/join.ts:26`, `server/src/routes/auth.ts:23`, `shared/auth.ts:12`
- Access log: no time limit; lines go with a class or student; a deletion line without id stays: `server/src/deletion.ts:10`, `server/src/deletion.ts:39`, `server/migrations/0003_classes.sql:17`
- Backups up to 30 days (**design statement, not checkable in code**): `docs/security-design.md:49`
- Server log fields; no per-request Cloudflare logs: `server/src/app.ts:70`, `server/wrangler.jsonc:24`
- IP addresses not stored by MathCanvas; given to Cloudflare's limiter: `server/src/routes/auth.ts:37`, `server/wrangler.jsonc:30`

## Who can read

- One rules file, enforced by the server: `server/src/access/rules.ts:2`
- Student: own work; marks when released; help; shown work without a name: `server/src/access/rules.ts:235`, `server/src/routes/work.ts:395`, `shared/live.ts:20`
- Teachers and co-teachers: `server/src/access/rules.ts:249`, `server/src/access/rules.ts:266`
- Aides: see, live lessons, write (recorded), add goal data; not change goals or class: `server/src/access/rules.ts:240`, `server/src/access/rules.ts:243`, `server/src/access/rules.ts:279`
- Case managers: `server/src/access/rules.ts:276`, `server/src/access/rules.ts:278`, `server/src/access/rules.ts:257`
- School admin: teachers, license, log without class or student names; no work or goals: `server/src/access/rules.ts:204`, `server/src/routes/accessLog.ts:3`
- Nothing crosses organizations or between students: `server/test/access.test.ts:88`, `server/src/access/rules.ts:213`
- Server reads everything; not end-to-end; operator can technically read: `docs/security-design.md:38`, `docs/security-design.md:39`
- Encrypted in transit (HTTPS-only cookies, HSTS on the server's answers); at rest by Cloudflare (**the host's statement, not checkable in code**): `shared/api.ts:53`, `server/src/sessions.ts:133`, `docs/security-design.md:38`
- Operator's rule for looking (**a promise of conduct, not enforced**): `docs/security-design.md:39`
- The tool writes an `operator_access` line with a reason before it reads, then tells the operator to tell the school (telling is done by hand): `server/scripts/operator-read.mjs:56`, `server/scripts/operator-read.mjs:79`, `server/scripts/operator-read.mjs:69`
- Who reads the line (the school's admin; the class's teachers when the look names a class): `server/src/routes/accessLog.ts:87`, `server/src/routes/accessLog.ts:105`, `server/README.md:58`
- The tool reads the database only, and nothing prevents reading around it: `server/scripts/operator-read.mjs:99`, `server/README.md:60`
- Log: opening work or goals (once an hour), download of a class or one student's record, reports, deletions, licenses, accounts, operator looks: `server/migrations/0016_log_operator.sql:10`, `server/src/routes/work.ts:77`, `server/src/routes/goals.ts:153`, `server/src/routes/classes.ts:230`, `server/src/routes/classes.ts:256`, `server/src/routes/goals.ts:386`, `server/migrations/0014_log_licenses.sql:10`
- Not logged: class lists, marks table, supports: `server/src/routes/given.ts:100`, `server/src/routes/profiles.ts:30`

## Where

- `us` jurisdiction for rooms and pictures: `server/src/rooms.ts:18`, `server/wrangler.jsonc:48`
- The database gets it at creation; production not created (the test copy's deploy script checks it): `server/wrangler.jsonc:5`, `scripts/deploy-api.mjs:186`
- Processing is not limited: nothing in the configuration restricts it (an absence); limits are counted per Cloudflare location: `server/README.md:202`

## Vendors

- Cloudflare hosts site, server and data: `server/wrangler.jsonc:13`, `functions/api/[[path]].ts:2`
- Google: basic sign-in only: `server/src/auth/oidc.ts:41`, `server/src/auth/accounts.ts:23`
- Voice input sends speech to the browser maker; only after the button or shortcut: `src/voice/recognition.ts:9`, `src/voice/voice.ts:701`, `src/class/screens/questions/AnswerBody.tsx:124`
- Read aloud picks the most natural voice by default, which can be online: `src/audio/speech.ts:28`, `src/audio/speech.ts:60`, `src/audio/speech.ts:103`, `src/ui/SettingsDialog.tsx:644`
- GitHub: source and tests; no student data: `.github/workflows/ci.yml:1`, `SECURITY.md:17`
- No email, no payments in the app (no such code or dependency): `src/class/screens/School.tsx:132`, `package.json:27`

## Security

- Rules tested with random requests: `server/test/access.test.ts:73`, `server/test/http.access.test.ts:703`
- Cookies; only hashes stored: `server/src/sessions.ts:2`, `server/src/sessions.ts:39`
- Origin check: `server/src/app.ts:183`
- Rate limits: `server/wrangler.jsonc:32`, `server/wrangler.jsonc:31`
- Shared device cleared on sign-out; unsent work kept: `src/persistence/studentDevice.ts:7`, `src/class/logic/student.ts:270`
- Scripts from this site only; Trusted Types: `public/_headers:10`, `src/security/trustedTypes.ts:92`, `src/main.tsx:30`
- No third-party scripts, ads, analytics, tracking or AI service (no such dependency; the policy allows no other site): `package.json:27`, `public/_headers:10`
- No passwords; no home-made cryptography: `server/src/auth/oidc.ts:2`, `docs/security-design.md:22`
- No penetration test yet: `docs/security-design.md:61`
- Own ASVS check written, with open items; privacy policy, terms, agreement and incident plan are unreviewed drafts: `docs/asvs-check.md:1`, `docs/asvs-check.md:7`, `docs/legal/README.md:1`
- End-to-end encryption designed, not built: `docs/security-design.md:3`

## Accessibility

- Design rules: `docs/design-system.md:22`, `CLAUDE.md:40`
- Features: `src/ui/SettingsDialog.tsx:442`, `src/ui/SettingsDialog.tsx:516`, `src/audio/speech.ts:9`, `src/main.tsx:3`
- Contrast tests; browser checks: `src/design/tokens.test.ts:7`, `e2e-class/helpers.ts:128`, `scripts/check-overlap.mjs:6`
- No outside audit or VPAT (**an absence: none is in the repository**).

## Rights

- No parent sign-in, no student download or delete: `server/src/access/rules.ts:12`, `server/src/access/rules.ts:269`
- Teacher sees and prints or exports a goals report: `src/class/screens/goals/ReportBuilder.tsx:61`
- Class download and one student's record, contents (no history): `src/class/logic/classDownload.ts:2`
- One student's record: who may (teacher or co-teacher), and it is logged: `server/src/routes/classes.ts:248`, `server/src/access/rules.ts:264`
- Rename; change goals and data: `server/src/routes/students.ts:115`, `server/src/routes/goals.ts:234`
- Delete a student (teacher of all their classes), with everything: `server/src/access/rules.ts:269`, `server/src/deletion.ts:8`, `src/class/screens/Students.tsx:196`
- Delete own account, with its two conditions: `server/src/account.ts:2`

## Contact

- Contact is a placeholder: `src/class/screens/licenseWords.ts:9`
- Private vulnerability reporting (**whether it is switched on in GitHub's settings is not checkable in code**): `SECURITY.md:5`

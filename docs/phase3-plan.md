# Phase 3 plan: classes, assignments, live screens and progress reports

**Written:** 22 December 2026, from the owner's answers to [`phase3-questions.md`](phase3-questions.md) (section 1 lists them). An Opus session plans and reviews; Sonnet subagents build, one step each, following the per-step checks in [`pm/sonnet-handoff.md`](pm/sonnet-handoff.md) (sections 1 and 2).

**Read first:** `CLAUDE.md`, this file, section 0 of [`security-design.md`](security-design.md) and [`design-system.md`](design-system.md).

## 1. What was decided (22 December 2026)

**Free and paid**

- Everything in the app on 22 December 2026 is free, and so are later math and access tools. Classroom features are paid. All the code stays public, in this repository, under the AGPL.
- Schools, districts and individual teachers can buy. Per teacher per year (about $50 to $120), plus a flat school price. Card checkout from the start, and invoices and contracts for schools and districts.
- An individual teacher must confirm their school or district has approved MathCanvas before using classes with students. The app gives them a printable document with everything an administrator needs to review it.
- A demo class with made-up students is free for everyone. There is no trial with real students.
- Without a license, the Class button opens a short page that explains the paid version. Nothing else on the board changes.
- When a license ends, classes are read-only and downloadable until they are deleted on 31 August.
- A paid teacher's boards are all saved online automatically, up to a limit (section 4).

**People**

- Teachers sign in with Google first, then Microsoft. Passkeys come once the final web address is settled. During the pilot, only people the owner invites can make an account.
- A student joins with a personal QR card, a short personal code, or a class code. These are equal choices; none is presented as the backup. QR cards are scanned inside MathCanvas. A student stays signed in on their own device; on a shared device (decided 23 November) the reusable card is used each time.
- Names: anything the teacher types, with a suggestion to use a first name and last initial. Class lists are typed, pasted, uploaded as CSV (the dialog shows a small example of the layout) or imported from Google Classroom (built last: it needs Google's review).
- Roles: co-teacher (everything), aide (sees work and helps, can't change the class), case manager (sees only the students linked to them).
- A student is one person across classes, shared by that student's teachers in the same school.
- Families get what the teacher prints or downloads.

**The class page**

- A full page, and a small quiet panel over the board. Both only for signed-in teacher accounts. The page opens on a grid of students and assignments.
- Marks are done or not yet, with points if the teacher wants them. CSV download now; Google Classroom, Canvas and Aeries in Phase 6.
- Teachers mostly use a computer. It must still work on a tablet and phone.
- Teachers see class work only. A student's own boards stay on their device, and students are told once, when they join, that teachers can see class work at any time.

**Assignments**

- An assignment is a board with question boxes on it. A switch, for the student or the teacher, shows one question at a time.
- All eight question types: number or equation, multiple choice, graph or points, step by step, table, match or sort, geometry, open answer (write, draw or dictate).
- Questions are added on the board from the + menu, and also in a form that makes the board.
- The teacher picks when answers are checked (starting at right away) and the number of tries (starting at unlimited).
- Practice answers are on the student's device. Anything checked after handing in keeps its answers off the device.
- Partial credit is a teacher's switch: right lines of a step-by-step, right cells of a table, right points of a graph.
- An assignment can be made a **test**: shuffled choices, different numbers in generated questions, a time limit, locked once handed in.
- Per student: fewer questions and different supports. Extra time and every other support live on the student's profile and apply to every assignment by themselves. Only the teacher sets extra time, fewer questions, hints and calculator. The student can always change theme, text size, button size, read aloud, voice, switch and dwell too.
- A due date marks work late; the teacher chooses whether it also locks. The teacher chooses whether handed-in work can be changed (never for a test).
- With no internet, work carries on and is kept on the device for as long as it takes, days included, then sent.
- Students open MathCanvas on their assignments, with a button to their own boards.
- A teacher shares an assignment first by a link that gives another teacher a copy. The public library for every MathCanvas teacher opens after the pilot, with a Report button and the owner able to take things down. A small Algebra 1 set comes drafted for the owner to correct; more lessons near the end of the planned development.

**Live screens**

- See every board live, pause all, show the teacher's board, open and help on one board (on a layer of the teacher's own, never in the student's work), choose tools, "I'm stuck", show work without a name, quick question.
- Tools a teacher can switch off are math tools (calculator, hints). Access supports always stay.
- Everything the teacher placed is locked unless they unlock it. A paused screen is the student's own board, dimmed, with a message; read aloud and access settings still work.
- Students aren't shown a sign when a teacher is looking at their board. A teacher's marks are kept apart from the student's work. An aide can write for a student, with a record of who wrote what.
- A quiet sidebar shows which students aren't on MathCanvas right now.

**Goals and reports**

- "Goals" for any student. No screen or report says IEP. One switch when making a report formats and words it as an IEP report; the switch isn't saved.
- Data comes from questions linked to a goal and from what the teacher types in. Measures: percent correct, so many out of so many, help needed, rubric points, time taken.
- A report can hold: start, now and target; a graph with the goal line; supports used; comments; samples of work; every data point; common mistakes. Sentences are filled in from the numbers with fixed wording (no AI) and edited by the teacher.
- Output: PDF or print, text to paste, Word, CSV. Any dates, with buttons for this quarter and this year. Every teacher and aide in the class sees the goals, and a linked case manager.

**Feedback, data and the pilot**

- Pinned comments, pen marks and stickers first. Replay holds every change made in an assignment. A student answers by fixing the work. No email; notices are in the app.
- A class is deleted on the 31 August that ends its school year, with warnings 30 and 7 days before (1 and 24 August), and its goals and reports are deleted with it. A class made from 1 July on belongs to the next school year, so it isn't deleted weeks after it was made. There is no archive. Teachers download the reports and anything else they need to keep; the warnings say so and link to the downloads.
- The pilot is the owner's own classes this spring, with students 13 and over. It needs the school's written approval, the privacy documents and our own security checks (OWASP ASVS level 2). The LLC and insurance come before any money is taken and before any other school. An outside security test (a penetration test of the app) is done only when a school or district asks for one. Until the pilot: made-up students only, on the `redesign` preview.

## 2. How it's built

**One address.** The app stays on Cloudflare Pages. A small Pages Function passes `/api/*` to a separate Worker, `mathcanvas-api`, over a service binding, so the page still talks only to its own address and `connect-src 'self'` stays. The Pages preview uses `mathcanvas-api-preview` with its own storage. Production has no binding until the owner says so, and the app then shows the free version only.

**Storage, all created with the `us` jurisdiction** (it can't be changed later):

| What                                                 | Where                                            |
| ---------------------------------------------------- | ------------------------------------------------ |
| Accounts, classes, people, assignments, marks, goals | D1                                               |
| A board's live content and its changes (Yjs updates) | One SQLite Durable Object per board, `BoardRoom` |
| Pictures, finished replays, boards idle for 30 days  | R2, private, only ever read through the Worker   |
| Clean-ups (deletions, warnings, moving idle boards)  | A daily scheduled run of the Worker              |

**Why a room per board from the start:** offline work, replay and live screens all need the same thing, a list of Yjs updates in order. HTTP carries them in stages B and C; WebSockets, with hibernation, carry them in stage D. Nothing is stored twice.

**Code layout**

- `server/`: the Worker. Its own `tsconfig` and `wrangler.jsonc`, inside this npm package, so lint, format, typecheck and tests cover it. No imports from `src/ui`.
- `server/src/access/`: the access rules (section 3), the only place that decides who may do what.
- `shared/`: types and checks for what crosses the network, used by both sides. Every request and response body is checked on arrival, by hand-written checks like `src/doc/validate.ts`.
- `src/class/`: everything classes add to the app. Loaded on demand, so the free app downloads none of it.

**Rules for all of it**

- **The free app never needs the server.** With no account it sends no request to `/api`. An e2e test holds this.
- **Signing in:** OpenID Connect with a maintained library (`oauth4webapi`, MIT), code flow with PKCE, state and nonce. Scopes `openid email profile` only. Store the provider's subject id, email and name.
- **Sessions:** 32 random bytes from `crypto.getRandomValues` in a `__Host-` cookie: `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`. Only the SHA-256 of it is stored. The short-lived sign-in state cookie is `SameSite=Lax`, because it must survive the return from Google. Teachers: 30 days. Students on their own device: until the class ends. Shared device: 8 hours, and wiped on sign-out. Work not sent yet is the one exception: it stays on the device, opened only by that student's card, until it has been sent.
- **Changing requests** need a matching `Origin` header as well as the cookie.
- **Limits on guessing:** personal and class codes are rate limited by address and by class. Codes use letters and digits that can't be confused. A class code only asks to join; a teacher lets the student in. QR links keep the secret after the `#`, so it reaches no log. A card for a student's own device works once, and the teacher makes a new one in one click; only a shared-device card is reusable (23 November).
- **Logs** hold no names, codes, cookies or content.
- **No test shortcut can ship.** The made-up sign-in used by tests lives in its own entry file, which the deployed Worker never imports; a test checks the built bundle.
- **New packages** are pinned, with a license that fits the AGPL. Anything large, or that handles security beyond those named here, goes to the owner.

## 3. Who may do what

Everyone belongs to an **organization**: a school, or one individual teacher's own space. Students, classes and goals never cross organizations.

| Can                                  | Teacher, co-teacher | Aide          | Case manager         | Student        | School admin |
| ------------------------------------ | ------------------- | ------------- | -------------------- | -------------- | ------------ |
| See the class list                   | Yes                 | Yes           | Linked students only | Only themself  | No           |
| Change the class, people or profiles | Yes                 | No            | No                   | No             | No           |
| Make, give and mark assignments      | Yes                 | No            | No                   | No             | No           |
| See a student's class work           | Yes                 | Yes           | Linked students      | Their own      | No           |
| Write marks or help on a board       | Yes                 | Yes, recorded | No                   | Their own work | No           |
| Get an answer key kept back          | Yes                 | Yes           | No                   | Never          | No           |
| See goals and reports                | Yes                 | Yes           | Linked students      | No             | No           |
| Add data to a goal                   | Yes                 | Yes           | Linked students      | No             | No           |
| Add and remove teachers, the license | No                  | No            | No                   | No             | Yes          |

- No row matching means no. Refusals look the same as "not found", so an id can't be tested for.
- Also (settled while building B2 and B3; the rules are in [`rules.ts`](../server/src/access/rules.ts)):
  - **Make a class:** any staff member of a school, who becomes its teacher. In a space of one's own, only its teacher, after confirming their school's approval.
  - **See a class** (name and dates): its staff, and a case manager of one of its students.
  - **Delete a class, download its list, see and remove its staff:** its teacher or co-teacher, ended or not. A class always keeps a teacher or co-teacher.
  - **Delete a student entirely:** only someone who teaches every class the student is in. Nobody is taken out of their only class; they are deleted instead.
  - **Add a student to a second class, or suggest them as a match:** only someone who already teaches them.
  - **Invite:** the app's owner (any organization, or a new space), or an organization's admin.
  - **Let students join** (cards, codes, the class code, letting someone in, when each last joined): the teacher or co-teacher of an open class. **Sign a student out everywhere:** the teacher or co-teacher of any class they're in.
  - **A student** is signed in only while they have an open class, and reaches nothing but their own name and the notice until they have confirmed what teachers can see.
  - **A board saved online** is its owner's alone, while they belong to its organization: nobody else reads or changes it. Any member can make one.
  - **Remove someone from an organization:** its admin (the table's "add and remove teachers"). Their class roles and case links there end with it, and being invited back doesn't bring them back. Refused if it would leave no admin, or a class not yet deleted with no teacher or co-teacher.
  - **An assignment** is its maker's alone, as their board is; giving it needs to be that teacher and a teacher or co-teacher of the class. **What a class was given** is seen by whoever sees the class (its key: not a case manager), and changed, corrected, released or taken back by the class's teacher or co-teacher.
  - **Marks** are typed by teachers, co-teachers and aides, each recorded with who. Sending work back and counting what arrived after a test's time are the teacher's and co-teacher's.
  - **A student's work** is reached by its student and by those who may see it (`work.see`, `work.write`). The student reaches inside it only after opening it, never its history.
  - **A student's supports** are set by a teacher or co-teacher, and read by the class's staff and case manager. The student reads only extra time, hints and calculator.
  - **While an answer key is held back**, nothing a student can fetch says what is right: no key, verdict, points, comment or pen mark. A student may know only once the teacher has released it and they have handed in, or their test's time has run out. An answer that arrives after they could know doesn't count, unless the teacher has since sent the work back or accepted late answers.
  - **A locked work** (handed in where that locks it, a test's time up, or a locking due date) takes nothing made afterwards, from the student or anyone. What a test receives after its time, by the server's clock, is kept and doesn't count until the teacher says so.
  - **Deleting an assignment** deletes the maker's original; what was given stays with its classes. Deleting that too must be asked for, and needs the right to delete class work (`class.delete`) in every one of those classes.
- **Property tests** (fast-check) build random organizations, classes and people, then try every action as everyone, and compare against a second, simple statement of this table. No request may cross an organization, and no student may reach another student.
- A goal belongs to the student, not to one class: it goes when the student's last class is deleted.
- Deleting a student deletes everything about them, goals and reports included.
- Goals, marks and names are kept in their own tables with the readable part in one field, so end-to-end encryption can later replace that field.
- Opening a student's work, exporting and deleting are written to an access log (who, what, when) the teacher can read.

## 4. Limits and cost

- **1 GB of boards per teacher, 20 MB per board.** A warning at 80%. When full, boards still open and still save on the device; they stop being saved online until something is removed. Never lose work.
- **Why:** stored as idle boards in R2 at $0.015 per GB a month ([Cloudflare, December 2026](https://developers.cloudflare.com/r2/pricing/), rising to $0.0185 in 2027), a full teacher costs about 2 cents a month. If every byte sat in live rooms, at $0.20 per GB, it is 20 cents. Both are small beside $50 a year.
- **Workers Paid is $5 a month** ([pricing](https://developers.cloudflare.com/workers/platform/pricing/)). The free plan is enough to build and test on. Move to paid before real students: it keeps 30 days of database history rather than 7. Deleted data therefore stays recoverable by us for up to 30 days, and the privacy documents must say so.

## 5. The steps

Each step leaves `redesign` working, is hidden without the server, and passes every check in the handoff. Every new screen is tested with keyboard only, axe in every theme, and the overlap check (section 6).

### Stage A: see it first

- **A1. The clickable prototype** of classes: `docs/prototype/classes-prototype.html`. Brief in section 7.
- **A2. The owner's review,** and the changes from it. Screens in stages B to E are built after this; server work doesn't wait.

### Stage B: accounts, classes, joining (3.1, 3.2 in part, 3.8)

- **B1. The server's base.** `server/`, `shared/`, D1 migrations for organizations, people, classes, memberships, students, case links, sessions and the access log; the access rules and their property tests; `/api/health`; error shapes; Origin check; CI. Nothing deployed, no sign-in.
- **B2. Google sign-in** (then Microsoft, same code), sessions, invitations, sign-out everywhere, and a made-up provider for tests.
- **B3. Classes and people:** make a class, type, paste or CSV list with its example, co-teachers, aides, case managers. The school-approval confirmation, recorded with its date.
- **B4. Students join:** card, personal code, class code with letting in; the scanner (`camera=(self)`, frames never leave the device or get kept); printing cards; shared devices; the once-only notice of what teachers can see. A student already signed in who enters another class's code asks to join as themselves, so one student stays one person across teachers without a name being shown to a teacher who doesn't teach them yet.
- **B5. Boards online:** many boards rather than one, a My boards page, `BoardRoom`, saving over HTTP, offline queue, the limits. The board already on the device stays, and is added after the teacher is told once.
- **B6. The class page and the panel,** the page for people without a license, and the demo class (made in the browser, never sent).
- **B7. Student profiles:** supports that apply everywhere by themselves, extra time included. Only the teacher sets extra time, hints and calculator (and fewer questions, in C5); the student can always change theme, text size, button size, read aloud, voice, switch and dwell.
- **B8. Keeping and deleting:** deletion on 31 August, goals and reports included, warnings that say to download what must be kept and link to the downloads, one-click delete, exports, the access log's page, read-only after a license ends.
- **B9. On the preview:** the owner's Cloudflare and Google setup, written step by step in `docs/hosting.md`; deploy; try it with made-up students. The Pages Function (`functions/api/`) already ships with the site: checked with `wrangler pages dev` (4.152.0, as CI uses), it takes only `/api/*`, so `public/_headers` still applies to everything else. B9 adds the `API` service binding in the Pages project's settings (Preview only), creates the storage with `--jurisdiction us`, fills in the database ids and deploys the Worker with the repository's own wrangler (the one CI uses for Pages is older than the Worker's compatibility date). Check there that `CF-Connecting-IP` reaches the Worker through the binding: without it every visitor shares one rate limit.

### Stage C: assignments (3.4 to 3.7, 3.10)

- **C1. The question object** on the board and in the + menu: number or equation, multiple choice. Locks a student can't undo (3.10).
- **C2. Checking:** right away or later, tries, points, partial credit, keys kept off the device.
- **C3. Graph or points, table, step by step.** **C4. Match or sort, geometry, open answer.**
- **C5. Giving an assignment:** to a class or some students, fewer questions, due dates, late and locking. A copy for each student.
- **C6. Doing it:** the student's home, one question at a time, handing in, days offline.
- **C7. The grid, marking and CSV.** **C8. Feedback:** comments, pen, stickers; fix and hand in again.
- **C9. Tests:** time limit with extra time from the profile, shuffled choices, generated numbers, lock.
- **C10. Replay.** **C11. Sharing by a link that gives a copy, and the Algebra 1 set.** (The public library, with Report and take-down, comes after the pilot.) **C12. The form** that makes a board. **C13. Check of the stage.**

A time limit is judged by the server's clock when online. Offline, the device's own elapsed time is used and the work is marked "finished offline" for the teacher to judge.

### Stage D: live screens (moved up from Phase 4)

- **D1. Live boards** over WebSockets, and the wall of boards. **D2. Pause, show mine, tools.** **D3. Help on one board,** aide writing recorded. **D4. I'm stuck, who is away** (live only, never stored). **D5. Quick question, showing work without a name.** **D6. Check of the stage,** with 35 made-up students.

### Stage E: goals and reports (moved up from 6.4)

- **E1. Goals and data.** **E2. The report,** its wording and the graph. **E3. Print, paste, Word, CSV,** and the IEP switch. **E4. Check of the stage.**

### Stage F: money (3.3)

- **F1. Licenses,** switched on by hand (the pilot uses this). **F2. School admins.** **F3. Card checkout** on the payment company's own page, so no third-party script loads here and no student data is involved. **F4. Invoices and contracts.** F3 needs the LLC and a payment account.

### Stage G: papers and safety (3.0), alongside the rest

The pilot needs the school's written approval, G2's privacy documents and G3. The LLC and insurance come before any money is taken and before any other school. An outside security test (a penetration test of the app) is done only when a school or district asks for one.

- **G1. The administrator's review document:** what it does, what is stored and for how long, who can read it (plainly: the server can), where, who the vendors are, security, accessibility, contact. Printable from the app.
- **G2. Drafts for a lawyer:** privacy policy, terms, the data-privacy agreement, retention policy, incident plan. Marked as drafts until reviewed.
- **G3. Security check** against OWASP ASVS level 2.

**Order:** A1 and B1 together, then B2 to B5 while the owner reviews A1, with G1 alongside, then B6 onward in order.

## 6. The overlap check

The owner's instruction: nothing may ever be blocked or overlapping, at any text size. Every new screen, and the prototype, gets a test that opens each state at:

- widths 360, 768, 1024 and 1366 px, and 1366 by 600 (a Chromebook with the browser's bars);
- text at 100%, 150% and 200%; Compact, Accessible and Largest buttons;
- and fails if any two visible controls or pieces of text overlap, any text is cut off, anything is off the screen without a way to scroll to it, the page scrolls sideways, or a control's middle is covered by something else (`elementFromPoint`).

Panels meant to float (the class panel, menus) may cover the board, never another control. The names in tests are long ones: "Maximiliano-Alexander V.", and an assignment title of 60 characters.

## 7. Brief for the prototype (A1)

One self-contained HTML fragment, in the style and with the tokens of `docs/prototype/ui-prototype.html` (its colors, sizes, type, Aa menu settings and icons), so both look like one product. It imitates; it saves nothing and contacts nothing. Everything works by keyboard. Made-up names only.

Someone opening it lands on the teacher's class page, with a plain way to switch between "Teacher" and "Student" and to jump to any screen.

1. **Class page:** the grid of students and assignments (12 students, 5 assignments), with filter and marks in words and shapes as well as color; tabs for Work, Students, Live and Goals; class switcher.
2. **Students:** list, adding by typing, pasting or CSV with its example, cards and codes with equal weight, a student's profile of supports.
3. **Make an assignment:** a board with question boxes, the + menu's Questions group, a question's settings; assignment settings, with the Test switch and what it adds; giving it out; and the form version.
4. **Review a student's work:** the board, marks, points, comments, stickers, replay.
5. **Live:** the wall of boards, pause, show mine, tools, one board opened, who is stuck, the quiet list of who is away, a quick question.
6. **Goals and a report:** a goal, its data, the report builder and the page it prints, with the IEP switch off to start.
7. **The class panel over a board:** small and quiet.
8. **Student:** joining (scan, personal code, class code), home, doing an assignment, one question at a time, a test with time left, paused, returned work, no internet.
9. **Without a license:** the page the Class button opens, the demo class, the school-approval step with the document to print, and My boards with the storage limit.

**Quiet first:** each screen has one main action. What's rarely used sits in a menu. No dashboards of numbers nobody asked for.

## 8. Progress

- 22 December 2026: plan written.
- 22 December 2026: the owner answered the last five questions; they are in section 1.
- 22 December 2026: A1 built, [`classes-prototype.html`](prototype/classes-prototype.html), with the answers of section 1 and not yet published or reviewed (A2). `node scripts/check-classes-prototype.mjs` runs section 6's overlap check ([`check-overlap.mjs`](../scripts/check-overlap.mjs), for later screens too), axe and a keyboard pass over every screen.
- 22 December 2026: A1's board screens rebuilt on the real board's layout (a canvas with question boxes placed on it, the app's corners and dock, chrome that folds away as room runs out), with people in the class and the read-only class added; for the owner's review (A2). The overlap check now also moves to everything on a canvas and requires it to show uncovered.
- 22 December 2026: **B1 built** ([`server/README.md`](../server/README.md)): the Worker, shared types, migrations, access rules with property tests (pure and over a local D1), sessions, request checks, the Pages Function and the e2e check that the free app sends nothing to `/api`. Nothing deployed, no sign-in.
- 22 December 2026: **B2 built**: Google sign-in (code flow with PKCE, the ID token's signature checked), invitations, sign-out everywhere, rate limits, tested on the deployed bundle against a made-up provider. Microsoft is left for later: its tokens don't say an address is verified, and its issuer differs per school ([`providers.ts`](../server/src/auth/providers.ts)). Nothing deployed, no screens.
- 22 December 2026: **B3, server side, built**: classes (make, rename, end, delete), students (added singly or from a list, renamed, taken out, deleted), co-teachers, aides and case managers, the approval confirmation, class list CSV (reading and writing, [`roster.ts`](../shared/roster.ts)), deletion that leaves nothing behind, and every endpoint tried by everyone in property tests. Nothing deployed; the screens wait for A2.
- 22 December 2026: B2 and the server side of B3 reviewed by the planning session: sign-in, invitations, access rules, lists and deletion read line by line, no hole found. Two follow-ups: removing someone from an organization (built with B4, before real use), and the address check in B9.
- 22 December 2026: **Removing someone from an organization built** (server side), B2's follow-up.
- 22 December 2026: **B4, server side, built**: QR cards (one's own works once, a shared one again), personal codes, class codes with letting in, a signed-in student joining another class as themselves, sign-out by a teacher, the last-joined list, the once-only notice, rate limits and a daily clean-up. Nothing deployed, no screens.
- 22 December 2026: **B5, server side, built**: teachers' own boards in D1, one Durable Object per board for its Yjs updates, pictures in private R2, the 20 MB and 1 GB limits, and deletion that is finished by a daily run if it stops part way. Nothing deployed; the app's queue and pages wait for A2.
- 24 December 2026: **A2 done:** the owner approved the prototype. Function comes first and is tested; the owner will design a new interface later with Claude Design. The remaining steps are regrouped in [`pm/phase3-handoff.md`](pm/phase3-handoff.md), which also says how another session or account carries on.
- 24 December 2026: **The preview asks for its own statement** ("I will use only made-up students here") in place of the school's approval, records it under its own name, and shows "Test site: made-up students only" on its class pages. The server decides from its own setting; without it the statement is the school's approval.
- 24 December 2026: B4, B5 (server side) and removing a member reviewed line by line by the planning session: no hole found. Two corrections went into Q1: student work keeps its full history for replay (teachers' boards may merge theirs), and a picture counts as kept only once it is stored. For K1: what becomes of the boards of someone removed from an organization, which are kept but can't be reached.
- 24 December 2026: **Q1 built** (the server side of C1 to C5, C9's time limits and locks, and B7's profiles; no screens): the eight question types, keys and settings in `shared/`, checking with its own comparison in place of the Compute Engine (too big for the Worker), assignments, giving, students' work and its history, marks and supports. Nothing deployed. Details in [`server/README.md`](../server/README.md). Choices made while building, for the owner or a later step to change: a released key is shown to the whole class at once, and answers changed afterwards in practice still count; after a test's time, answers wait for the teacher rather than counting; a teacher's mark shows to the student once they may know the answers, or with work sent back; a test can't be sent back.
- 24 December 2026: **The first screens built** (step F1 of the [handoff](pm/phase3-handoff.md): the screens of B2, B3 and part of B6): `/class` with sign-in, the school-approval step, classes, students, people, schools and invitations, a "Classes" item in the board's menu, a bench that runs all of it on one computer (`npm run dev:class`) and browser tests against it. Nothing deployed.
- 24 December 2026: **Q1 corrected** after the planner's review: a given board carries nothing erased from the original; a released key reaches only students who have handed in or run out of time, and answers sent after that don't count; deleting an assignment leaves what was given; hand-ins are capped; board times are checked; an unreadable try still waits for the teacher; the class grid reads answers only where it must.
- 24 December 2026: **Joining built** (step F2 of the [handoff](pm/phase3-handoff.md): the screens of B4): QR cards to print, personal codes, the class code and its waiting list; the student's pages at `/join`, with the camera allowed there only, the notice and a home page; a shared device cleared on sign-out. QR codes are made and read with `qr` 0.7.2 (MIT or Apache-2.0). Two server changes: a waiting request is dropped when its browser stops waiting, signs in another way or signs out, and `student/me` names the student's classes after the notice. Nothing deployed.
- 24 December 2026: **The question box built** (step Q2a of the [handoff](pm/phase3-handoff.md): C1, C3, C4 and C12's parts, on the device only): a box on the board that holds only a frame and a question's id, the eight types being made, answered, looked at and printed, editing with "Try it", and the student's locks (3.10). A student now reads the teacher's marks without anything erased. No screen of the app reaches the box until Q2b. Choices made while building, for the owner or a later step to change: a box keeps the size it is given and scrolls inside when its writing needs more room, and opens larger in a dialog; boxes are named "Question 1" and on, and can't be renamed; a question's edits are kept by Save and dropped by Cancel, and Ctrl+Z doesn't undo them; a board picture that is copied or saved shows a box as "A question from a class assignment", and only printing shows the question.
- 24 December 2026: **An own-device card asks whose device it is** before signing anyone in; "No, it's shared" gives a shared sign-in. A card's link now marks its kind after the `#`; the server goes by its own record.
- 24 December 2026: **B9 built, not yet run** (step P1 of the [handoff](pm/phase3-handoff.md)): CI's `api-preview` job puts the classes server on the `redesign` preview once the owner sets `CLASSES_PREVIEW` to `on`; storage in the `us` jurisdiction, production never written to; the owner's steps in [`hosting.md`](hosting.md). The first invitation is written by the deploy, for the addresses in `OWNER_EMAILS`.
- 24 December 2026: **Boards online built** (step F3 of the [handoff](pm/phase3-handoff.md): the app's side of B5): My boards, a board at its own address that keeps working if the internet drops and sends its changes when it can (opening the page itself still needs the internet: the app has no offline copy of its pages yet), and a queue students' work will use too. The board already on a device is never uploaded unless its teacher asks. Pictures stay inside the board. Choices made while building, for the owner or a later step to change: the warning on the board is a small button ("Not sent" or "Not saved") that opens the whole of it; a change the server can't take is set aside and the whole board sent once in its place. Nothing deployed.
- 24 December 2026: **Pictures kept apart from the board: not now** (the planner, reviewing F3). They stay inside the board, so the format doesn't change (20 MB of changes a board, 1 GB a teacher). The proposal, if the limits ever pinch: for pictures over about 1 MB, a picture id on the image object with a small placeholder as its `src` so older versions show something (how they treat the extra field is not checked), uploaded to the pictures endpoint before the change that refers to it, a copy kept on the device, and the data put back inline on export.
- 25 December 2026: **Making and giving an assignment built** (step Q2b of the [handoff](pm/phase3-handoff.md): C5, C12 and B7's teacher part): assignments on the board (with the + menu's Questions) or as a form, settings and Test, giving to a class or some students with fewer questions, what was given, and supports on a student. A change made in two places is shown both ways for the teacher to choose. Choices made while building, for the owner or a later step to change: a due date means the end of that day on the teacher's device; a question deleted on the board is kept and listed as "Not on the board" until put back or deleted; supports offer 1, 1.25, 1.5, 2 and 3 times the time. A data-loss bug in the queue of boards saved online (F3) was found and fixed: an edit made while the one before it was being written was dropped. Nothing deployed.

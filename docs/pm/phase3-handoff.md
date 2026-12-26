# Phase 3: function first, and how to pick it up

**Written:** 24 December 2026. **Read this first** if you are a Claude session, on any account, that the owner asked to carry on with Phase 3.

## 1. Where things stand

Keep this section true: it is changed in the same push as the work it describes.

| Step                                        | State                      | Notes                                                                                                                                                          |
| ------------------------------------------- | -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Server: sign-in, classes, joining, boards   | Done                       | B1 to B5, server side ([`server/README.md`](../../server/README.md)). CI green on `213de98`.                                                                   |
| F1. Full-stack test bench, sign-in, classes | Done                       | `npm run dev:class` to try it, `npm run test:e2e-class` for its browser tests. Nothing deployed.                                                               |
| Q1. Questions, checking and their server    | Done                       | Server and `shared/` only, no screens. Endpoints in [`server/README.md`](../../server/README.md).                                                              |
| F2. Joining                                 | Done                       | Cards, codes, the class code, the student's pages at `/join`. Browser tests in `e2e-class/`. Nothing deployed.                                                 |
| Q2a. The question box                       | Done                       | On the device only; no screen of the app reaches it yet (Q2b). Try it with `npm run dev:class`, then `/e2e-class/page/questions.html?view=board&state=answer`. |
| P1. On the preview, and a card correction   | Built; waits for the owner | Nothing is deployed until the owner does the steps in [`hosting.md`](../hosting.md), "Classes on the preview".                                                 |
| F3. Boards online                           | Done                       | My boards and boards saved online at `/class/board/:id`. Pictures stay inside the board. Nothing deployed.                                                     |
| Q2b. Making and giving an assignment        | Done                       | `/class/assignments`, the assignment's board and form, settings, giving, the class's Work tab, supports. Nothing deployed.                                     |
| Q3. Doing an assignment                     | Done                       | The student's home and `/join/work/:id`, browser tests in `e2e-class/`. Nothing deployed. See section 4, Q3.                                                   |
| Q4. Marking and feedback                    | Done                       | The grid, marking, the teacher's layer and stickers, replay, sharing a copy, the Algebra 1 drafts. Nothing deployed.                                           |
| O1. Opens with no internet                  | Done                       | A service worker keeps the built app, never `/api` ([`hosting.md`](../hosting.md), "Opening with no internet"). `npm run test:e2e-offline`.                    |
| L1a. Board pokes                            | Done                       | Live sockets for boards and work: a change is on another screen within a moment. Nothing deployed.                                                             |
| L1b. The class's room                       | Done                       | Server and `src/class/logic/live/`, no screens: [`server/README.md`](../../server/README.md), "The class's room". Nothing deployed.                            |
| L2b. A student in a live lesson             | Built                      | Paused, tools off, what is shown, the quick question and "I'm stuck" (`src/class/logic/live/rooms.ts`, `screens/student/`; `e2e-class/live-student.spec.ts`).  |
| Everything after them                       | Not started                | Section 4: L2a, the teacher's live screens.                                                                                                                    |

**Unfinished pieces** (what is half done, on which files, and the very next thing to do):

- Q3 is done (25 December 2026); what it left for the steps after it is under Q3 in section 4.
- P1's follow-ups (claimed on the board): CI finishing again with the browser tests in shards is done (green with deploy at d3f1e08). In order from here: (1) the preview's own approval step: done (`TEST_SITE` in server/wrangler.jsonc's preview part; the teacher's online board screen doesn't carry the test-site line); (2) the flaky "a teacher ending the sign-in clears the device": done, a race in the test and not the app (Sign out was pressed while the notice was giving way to the student's page, so none was sent); (3) section 4's loose end (the board at 1366x768, 200% text, Largest buttons): done (out of room, the top row and bottom controls become scrolling trays); then step O1 (opens with no internet).
- Q4 is done (25 December 2026); what it built and left is under Q4 in section 4. O1 (opens with no internet) and L1a (board pokes) are done (26 December 2026). L1b (the class's room) is done too, and L2b, the student's side of L2. Left of L2: the teacher's Live tab (L2a). Left of L2b: showing a student's work shows their board, not what they typed into the question boxes (the server gives no answers there); a calculator already on a board stays usable when the class turns calculators off; the students' own boards at `/` don't join a class.

**Waiting on the owner:** the Google and Cloudflare setup for classes on the preview ([`hosting.md`](../hosting.md), "Classes on the preview"). It holds up trying classes online, not the building.

## 2. What the owner decided on 24 December 2026

- The [classes prototype](../prototype/classes-prototype.html) is approved for what it does.
- **Function first.** The owner will design a new, modern interface later with Claude Design. Build everything working and tested now, and don't polish looks.
- An Opus session plans and reviews; Sonnet subagents build. (A limit of two builders at once was written here by mistake: the owner made no such rule, 25 December 2026. Run as many as the work allows, but two builders must not change the same files.)
- Two Claude accounts work on this project. Either must be able to carry on from the repository alone.

## 3. Rules for every step

**Function and looks kept apart, so the new design replaces only the looks**

- `src/class/logic/`: everything that isn't looks: calling the API, state, saving, waiting to send, checking. No React components, no CSS and no wording for the screen. It has unit tests.
- `src/class/screens/`: thin components that show that state and call its functions. They use the parts in `src/ui/base` and the tokens, and nothing fancier. No calculation, `fetch` or storage here.
- Browser tests find things by role and name, not by class, position or picture, so they survive the new design.
- Follow the prototype for which screens exist, what is on them and their words, not for exact looks.
- Still required, whatever the looks: keyboard, screen reader, targets of 44 px, nothing under 14 px, color never the only cue, and no overlapping or cut-off element at any text size (`scripts/check-overlap.mjs`, plan section 6). These are the owner's standing instructions.

**Never lose the thread**

1. Claim the step on the board and push the claim before starting.
2. Work in small pieces that each leave the branch working. Commit **and push** each one, at least about every 45 minutes. A session can stop without warning, and only what is pushed survives.
3. In the same push, update section 1 here: the step's state and, if it isn't finished, the "Unfinished pieces" line: what works, what doesn't, the next thing to do.
4. Something half built may be pushed if lint, types and tests pass and nobody can reach it from the app. Never push a failing build.
5. A claim with no commit for 6 hours may be taken over.

**Checks**

- For each piece: `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, and the browser tests it touches.
- For each finished step: the whole browser suite in CI on the pushed commit, and a try of the real thing in a browser, start to finish.
- Security-sensitive pieces are reviewed line by line by the planning session before the next step builds on them. Break each protection once on purpose and see a test fail.
- The free app sends nothing to `/api` and downloads none of `src/class/`.
- Everything in the plan's section 1 (decisions), section 2 (how it's built) and section 3 (who may do what) holds. No cryptography of our own. Made-up names only.

**Two accounts**

- The published pages (teacher roadmap, prototypes) belong to the first account, and the other can't update them. It changes the files in `docs/` as usual and adds a line under "To republish" below.
- A conversation's memory, scratch files and running subagents don't carry over. Nothing that matters may live only there.

**To republish** (by the account that owns the pages): the teacher page, `docs/roadmap-teachers.html`, to https://claude.ai/artifact/UJRHxAXYuovsUPzeN93r8L (changed 25 December 2026 for Q3 and Q4: "Built and tested so far" in Phase 3, the number line's "Building", both dates). The prototypes haven't changed.

## 4. The steps, in order

Each is one builder's job. Where two are side by side, they touch different files. The letters in brackets are the plan's steps.

### F1. Full-stack test bench, sign-in, classes (B2, B3, B6)

1. **The bench.** One command, `npm run dev:class`, starts the built app, the Worker with local storage, and the made-up sign-in provider behind one address, with a made-up teacher already invited. A second Playwright config runs `e2e-class/` against it, in CI too. It uses `server/test/entry.ts` and `server/test/provider.ts`; none of it may reach the deployed bundle.
2. **The class area.** `/class` and `/join` load `src/class/` on demand from `src/main.tsx`; every other address loads the board as today. Without a server the area says plainly that classes aren't available here.
3. **The API client.** Typed, with every answer checked by `shared/`, one error shape, version conflicts, "signed out" and "no internet" told apart.
4. **Screens:** sign in and out (each refusal explained), the school-approval step, the list of classes, making, renaming, ending and deleting one.
5. **People:** the student list; adding by typing, pasting and CSV with its example; possible matches; rename, take out, delete; co-teachers, aides, case managers; invitations; members of a school.

**What F1 left for the steps after it**

- Screens live in `src/class/screens/`, their state and calls in `src/class/logic/`, answers from the server are checked in [`shared/replies.ts`](../../shared/replies.ts). `/join` shows "isn't ready yet": F2 replaces it (`src/class/logic/router.ts`, `screens/ClassApp.tsx`).
- A browser test gets made-up people of its own from `e2e-class/helpers.ts`, and `checkScreen` runs axe in every theme and the layout check. A row's actions are a dialog, not a menu, and long names and addresses go in `NameField`: both for the layout check.
- The class area applies theme, text size, button size, font, profiles, dwell and switch scanning. A box a student types in carries `data-text-entry`, so dwell, scanning and the big keyboard reach it.

### F2. Joining (B4)

Making, printing and cancelling cards; personal codes; the class code and its waiting list. For the student: scanning inside the app (`camera=(self)` in `_headers`; frames never leave the device or are kept), the two codes, waiting, the once-only notice, the home page. Shared devices: signing out wipes everything except work not sent yet. A QR library to make codes and one to read them: small, AGPL-compatible, pinned.

**What F2 left for the steps after it**

- Anything kept on a device for a student goes under `studentStorageName(id, …)` ([`src/persistence/studentDevice.ts`](../../src/persistence/studentDevice.ts)): localStorage and sessionStorage keys, IndexedDB names, cache names. Signing out removes it all. **F3:** work not sent yet goes under `studentStorageName(id, UNSENT + …)`, which is kept and must only be opened for that student. A test for that belongs with F3.
- The student's page is `/join` (`src/class/screens/student/`, `logic/student.ts`), and it must stay under `/join`: the camera is allowed only to pages loaded from there ([`public/_headers`](../../public/_headers)). Its work list is empty words so far (Q3).
- "Classes" is in the board's menu only in a build with `VITE_CLASSES=on`: the bench, its tests and the `redesign` preview.

### F3. Boards online (B5)

1. **Many boards on the device,** instead of the one called `current`, which stays and keeps working.
2. **The queue:** changes go to the device first, then to the server in order, each with its own id. It survives closing the tab, days offline, signing out, two tabs, and answers such as `full`. A property test: any mix of edits, failures, retries and restarts ends with the same board on both sides, and nothing lost.
3. **My boards,** used and free room, the 80% warning, full; adding the device's old board after telling the teacher once.
4. A picture too large to stay inside the board goes to the pictures endpoint.

F3's queue is written so students' work uses it too (Q3).

**What F3 built, and what it left for the steps after it**

- **The queue** ([`src/class/logic/sync/`](../../src/class/logic/sync/sync.ts)) knows nothing of boards. `createSync({ board, names, doc, transport, ...browserParts() })`. A change is written on the device before it is called kept, and leaves the queue only after the server says it has it. **A change to it must keep its property tests passing** (`sync/property.test.ts`, `server/test/sync.test.ts`).
- **Q2b:** `openBoard(userId, boardId)` ([`logic/boards/open.ts`](../../src/class/logic/boards/open.ts)) gives the workspace, and `App` takes it with a `keeper` (where the work is, a small warning button, its own menu items). `newBoard(userId, organizationId, name, content)` makes one from content. An assignment's board isn't listed in My boards (the server leaves it out), and is saved and read with the same endpoints.
- **Q3:** `transportTo({ path: "work/<id>", as: studentId, clocks: true })` with `names: studentNames(studentId)`: the queue of unsent changes stays when a shared device is cleared and only that student's code opens it; the copy of the board goes. `sync/student.test.ts` covers it. Q3 still has to call `sendWaiting` when the student is signed in again, `lockTeachersWork(true)` on every opening, and say what `locked` means (handed in). **Q3 must clear `locked`:** `problem === "locked"` stops `drain` for good, and a successful pull doesn't clear it, so work a teacher sends back would never be sent again without reopening the board. A student's screens must not use the teacher's `rememberMe`.
- **Every request says whose it is** (`?as=`); the server refuses one that doesn't match the sign-in. Keep that on new update routes.
- **Not done** (opening and reloading with no internet was done after it, step O1; F3's own tests block `/api` only): pictures kept apart from the board (they are inside it, so a board holds at most 20 MB of changes, pictures included); changes from elsewhere arrive on opening, on coming back and every 30 seconds, and, since L1a, at once over a live socket; nothing has run against Cloudflare.

**What Q2b built, and what it left for the steps after it**

- **The logic** is [`src/class/logic/assignments/`](../../src/class/logic/assignments/open.ts). `openAssignment(userId, id)` gives the board (F3's queue), the question set and the saved record; the board's screen, the form and the give screen all use it. Title, settings, questions and keys are kept in `localStorage` under the teacher's id and saved with a version; two different edits of one thing become a **clash** that stops saving until the teacher chooses. The property test (`assignments.test.ts`) holds that nothing a teacher saved is lost; keep it passing.
- **What is given is what the server has.** `notReady` (`give.ts`) refuses until questions and board are saved online and every question has one box and a key. The server itself doesn't check boxes against questions.
- **`studentsMayChange`** is a new optional field on board objects (never on a question box); `teacherLock.ts` honors it. Q3 must call `lockTeachersWork(true)` on every opening, as Q2a said.
- **Q3:** the student's supports are read with `GET /api/student/supports`. A student's board must not use `openAssignment` (that is the teacher's); it needs `studentNames` and `transportTo` on `work/<id>` (see F3 above), and must clear `locked`.
- **Q4:** the Work tab ([`Work.tsx`](../../src/class/screens/assignments/Work.tsx)) lists what was given and has due date, release, correction, add students and take back; the grid of students and their marks goes beside it (`GET /api/given/:id`, `parseGivenDetail` reads only names and states so far).
- **Not done:** no "Share a copy" link (C11); a question's edits in the editor aren't undone by Ctrl+Z; removing a question in the form deletes its content after asking. (The class-area pages now load with no internet: step O1.)

### Q1. Questions, checking and their server (C1 to C5), beside F1

1. **The model** in `shared/`: the eight question types, their answers, their keys, and the settings (when checked, tries, points, partial credit, due, locks, changes after handing in, test). Checked on arrival like everything else.
2. **Checking** in `shared/`: pure functions, used by the device (practice) and the server (checked later, and tests). Equal forms count as equal where the teacher allows it. Partial credit for steps, tables and graph points. Property tests.
3. **The database and endpoints:** assignments, giving one to a class or some students, a copy for each student, each student's answers, tries, times, handing in, marks, comments. A key that is held back never goes to a student's device, in any answer or error, or inside the board: a test looks for it in everything a student can get.
4. **The student's board** is a `BoardRoom` of its own. The student and the class's staff reach it through the access rules' `work.see` and `work.write`; an aide's writing is recorded.
5. **Due, late, locked, time limits** by the server's clock. Work finished offline is marked so.

### Q2a. The question box (C1, C3, C4, C12's parts), beside F2

Everything about showing, answering and editing one question, on the device only. It doesn't need online boards.

1. **First, a small server fix** (its own commit): a student reading the `marks` layer (`GET /api/work/:id/updates?layer=marks`) gets every update, so a comment or answer a teacher wrote there and erased still reaches the device. Give students that layer as it is now, rebuilt through a document that throws deleted content away, as `boardContent` does. Staff and the history keep everything. A test plants erased text and looks for it in the bytes.
2. **The board object** `question` in `src/doc/`: a frame (place, size, page) and the question's id. **Nothing else:** no text, choices, settings, answers or key, because the numbers differ between students and a key must never be on a board. What to show comes from outside, by id. It goes through validation, commands, clipboard, sync, outline, reading order, describing, voice names, key hints (`src/ui/hints.ts`), print and export, as every object does. Copying one asks its source for a new id and a copy of its content.
3. **A slot, so the free app stays free.** `src/canvas` and `src/doc` know only the frame. What is inside is given to the canvas by whoever opens it (the class area). Without one, the box reads "A question from a class assignment" and is otherwise an ordinary object. The free app's + menu doesn't offer questions and downloads none of `src/class/`.
4. **The source of questions**, `src/class/logic/questions/`: a store of `Question` and `Key` by id (`shared/questions.ts`), kept apart, with add, change, copy, remove, reorder, and undo that agrees with the board's (removing a box and undoing brings its content back). It can hand over `{questions, keys}` in reading order for saving. No server calls yet: Q2b connects it.
5. **All eight types, in four states**, `src/class/screens/questions/`: being made, being answered, being looked at (with verdicts and parts right or wrong, in words and shapes as well as color), and printed. The answer goes out as `shared/questions.ts`'s `Answer`; where it is kept isn't this step's business. Math entry, the graph, tables and geometry reuse the app's own parts. An open answer can be typed or dictated; drawing is done on the board beside it.
6. **Editing a question**: its text, choices, points, right answer, form (equal or exact), tolerance, and made-up numbers (`[[a]]`) with a preview. A key that can't be read by `shared/mathRead.ts` is refused while it is being typed, with the reason. "Try it" checks an answer with `shared/checking.ts`.
7. **Locks:** in the student's state nothing the teacher placed can be moved, changed, deleted or unlocked, by mouse, keys, voice, paste, undo or the outline (3.10).
8. A page on the test bench only, showing every type in every state, for the browser tests: every type answered by keyboard alone, by touch, with a screen reader's names checked, axe in every theme, and the overlap check at every text and button size.

**What Q2a left for the steps after it**

- **Connecting it:** make a set (`createQuestionSet`, `src/class/logic/questions/set.ts`), give the board its slot (`setQuestionSlot(createQuestionSlot(set))`, `src/class/screens/questions/slot.tsx`), and set it back to null on leaving. `e2e-class/page/questions.tsx` does all of it.
- **Q2b, adding a question:** `newDraft` and `build` (`draft.ts`) make the question and key, `set.add` keeps them, and `createQuestionBox` puts the box on the board. The + menu's Questions group and a dialog for a question that doesn't exist yet aren't built: the editor edits one that is in the set.
- **Q2b, saving:** `forSaving(set.getState(), boardQuestions(doc))` (`saving.ts`). Boxes are named "Question N" as they are added, not renumbered when they move.
- **Q2b must deal with `byStudent`:** a student's locks take everything without that mark as the teacher's (and every question box). The app adds the mark to whatever is placed in Student mode, which is its default, so a teacher's assignment board must be edited without it, or have it taken off before it is saved or given. Otherwise students can move what the teacher drew.
- **Q2b, "unless they unlock it"** (plan, section 1): there is no field yet for a teacher to leave one object free for students.
- **Q3:** `createQuestionSet({ mode: "answer", questions, keys, answers, results, used, check, partial, tries })`, with no keys while they are held back. Answers come out of `set.getState().answers` (subscribe to send them). After loading the board, call `actions.lockTeachersWork(true)`: it is view state, so every time the board opens. The locks are the device's; the server doesn't check them.

### Q2b. Making and giving an assignment (after F3)

The list of a teacher's assignments; opening one as a board with the question source connected and saved with its version; the + menu's Questions; the form that makes the same board; settings; the Test switch; giving it to a class or some students, with who gets fewer questions and which; corrections; adding a student later; deleting (what was given stays, unless asked: `withGiven`). Reply parsers for these endpoints in `shared/`. The server can't tell when a teacher types the answer on the board itself, so say plainly in the settings that students see everything on the board.

### Q3. Doing an assignment (C6, C9)

The student's home; the board with its questions; one at a time; checking right away or later; tries; handing in; days offline; tests with their clock, shuffled choices and generated numbers; supports from the student's profile applied by themselves (B7: the profile's screen and server parts too).

**How it is built (planned 25 December 2026).** The server side is done (Q1: `student/work`, `work/:id`, `…/open`, `…/answers`, `…/hand-in`, `student/supports`; the server draws each student's numbers and order). The teacher's side of B7 (the supports form, `Supports.tsx`) is done in Q2b. Q3 is the device's side, in four pieces; Q3a and Q3b side by side, then Q3c, then Q3d.

- **Q3a. Replies, endpoints and the answers' outbox.** Reply parsers in `shared/replies.ts` for the list, the student's view (with `unknown`) and the supports. The student's calls in `logic/endpoints.ts`, each with `?as=<studentId>`. `logic/work/answers.ts`: every answer is an entry with its own id kept on the device under `studentStorageName(id, UNSENT + …)` (it stays through a shared device's clearing, and only that student opens it), sent in order, removed only once the server has it; a hand-in is queued too, with its id, and carries every entry not yet confirmed. A property test: any mix of answers, checks, hand-ins, failures, duplicates and restarts ends with the server holding every entry once. Sending what waits when the student signs in again (`sendWaiting` for boards, and the answers).
- **Q3b. The queue's lock, the clock and the view.** The queue (`sync.ts`) gets a way to clear `locked` (work sent back), keeping its property tests. `logic/work/timer.ts`: a test's time from the server's `timeLeft`, carried on by the device's own clock when offline, and the moment it runs out. `logic/work/view.ts`: from the student's view (and answers not yet confirmed) to the question set's start (`mode`, keys and results only when the key isn't held, `check`, `tries`, `used`), which questions exist in reading order, and one-at-a-time's place.
- **Q3c. Opening a work.** `logic/work/open.ts`: `openWork(studentId, workId)` fetches the view (a copy is kept on the device, cleared on sign-out, so an open page carries on offline), calls `open` once, makes the question set, opens the board with `studentNames` and `transportTo({ path: "work/<id>", as, clocks: true })`, calls `lockTeachersWork(true)` every time, sends answers as they settle (a check at once), hands in, and runs out the clock (handing in by itself). A student's board never uses `openAssignment` or the teacher's `rememberMe`.
- **Q3d. The screens and browser tests.** The student's home lists the work (title, due, a test's minutes with extra time, where it stands, marks once they may be known) with "My own boards"; the work's page at `/join/work/:id` (it must stay under `/join`): the board with its questions, saved / no internet / handed in, the time left (hide and show), one at a time with Previous and Next, Calculator and hints only where the profile allows, Hand in (asking first), Hand in again for work sent back, and My work. Its key hint in `src/ui/hints.ts`. Browser tests on the bench: practice checked right away, tries, a test with its clock and extra time, offline and back, handed in and locked, sent back, keyboard only, axe in every theme, the overlap check.

**What Q3 built, and what it left for the steps after it.** Q3a to Q3d are done: the replies, the answers' outbox, the clock and view, `openWork`, the student's home and the work's board at `/join/work/:id`, with browser tests in `e2e-class/student-work.spec.ts` and `student-work-more.spec.ts` (practice, hand in, a test and its clock, offline, one at a time, keyboard only, work sent back and handed in again, the calculator and hints in a test).

- **The calculator in a test.** `keeper.hideAdd` containing `"calculator"` (a test whose profile has no calculator) now does three things in `src/App.tsx` and `src/voice/boardCommands.ts`: the + menu has no row, the menu's add path refuses (`addFromMenu`), and voice and the command box ("add a calculator", "calculate 3 times 4" when there is none to use) are refused with "Your teacher turned the calculator off for this test." (`BoardContext.noCalculator`). A calculator the teacher put on the board stays and can be used: placing it is the teacher's choice. Not stopped: a student copying and pasting or duplicating a calculator that is there (it is the teacher's own object, and the copy is no new tool), and the free app is unchanged (no keeper, nothing refused).
- **Hints in a test.** `keeper.hints: false` (a test whose profile has no hints; practice always has them) reaches the board through `ClassRulesProvider` in `src/ui/classRules.tsx`. Then the step-by-step solving gives no hint (the Hint button is gone; saying "hint" says the teacher turned them off), the X-box's Hint button and its context-bar action are gone, and "x box hint" by voice or the command box is refused with "Your teacher turned hints off for this test.". There are no other hints on a student's board (the question box has none yet). Browser tests cover the X-box; the step-by-step hint is covered by the same flag but not by a browser test of its own.
- **Sent back.** Tested end to end: handed in with changes locked, the teacher's `POST /api/work/:id/return`, the student's board unlocks, "Sent back to fix", a change works, "Hand in again" asks first. A change a student made while locked can't exist (a locked board is read-only), so none arrives.
- **Left, for Q4 and L2:** "I'm stuck" (the prototype's chip), question hints (Q2a has none to show), and the teacher's side of reviewing returned work.

### Q4. Marking and feedback (C7, C8, C10, C11)

The grid of students and assignments; reviewing; marks and points; comments, pen and stickers kept apart from the student's work; fix and hand in again; replay; CSV; a link that gives a copy; a small Algebra 1 set for the owner to correct.

**How it is built (planned 25 December 2026).** The server has nearly all of it (Q1): `GET /api/given/:id` (each student's `workId`, status, mark, late, offline, after time), the staff's view of one work (`GET /api/work/:id`), `PUT …/marks` (done, points and a comment, per question or for the whole, recorded with who), `…/return`, `…/accept-late`, the `marks` layer of a work's board (`?layer=marks`, written by staff, read by the student once they may see it) and `…/history`. Missing: a way for the canvas to show one board over another, stickers, and the link that gives a copy. Four pieces, in order:

- **Q4a. The grid and marks.** Reply parsers for the given detail in full and the staff's view of a work. The class's Work tab opens on a grid of students and what was given: where each stands, the mark (done or not yet, points of so many), and late, offline, after time and "needs a look" in words and shapes. A cell opens the student's marks: per question and for the whole, done or not yet, points and a comment; send back to fix (not a test); count what came after a test's time. CSV of the grid, made on the device. Logic in `src/class/logic/marking/`, screens in `src/class/screens/marking/`.
- **Q4b. The student's board, with the teacher's layer over it.** The canvas takes a second document drawn under or over the one being edited, which nothing can select or change (`src/canvas`, `src/doc`; the free app passes none). The teacher's review page (`/class/work/:id`) edits the `marks` layer (pen, pinned comments as notes) over the student's `work` layer, read-only, with the question boxes in "look" mode showing answers, verdicts and the teacher's marks. The student's work board shows the `marks` layer over theirs once they may see it.
- **Q4c. Stickers and replay.** A sticker object (a few fixed kinds with words, e.g. "Good effort", "Well done", a star), through validation, commands, outline, describing, voice, hints, print and export as every object does; offered only on the marks layer. Replay: `…/history` stepped through, rebuilding the board read-only, with play, pause, a slider and the time of each change.
- **Q4d. Sharing a copy and the Algebra 1 set.** The server's share link (a random token after `#`, made and cancelled by the assignment's maker; opening it signed in as a teacher makes a copy of the assignment for them, questions and keys and board; nothing about students), its screens, and a small Algebra 1 set drafted for the owner to correct (content only, marked as a draft).

**What Q4 built, and what it left for the steps after it.** **Q4a is done:** the class's Work tab has the grid of students and what was given, with CSV made on the device, and a cell opens one student's marking at `/class/:classId/work/:workId` (marks per question and whole, comments, send back, count what came after a test's time). Logic in `src/class/logic/marking/` (`grid.ts`, `csv.ts`, `watch.ts`, `editor.ts`, `open.ts`), screens in `src/class/screens/marking/`, parsers `parseGivenDetail` and `parseStaffWork` in `shared/replies.ts`, browser tests `e2e-class/marking.spec.ts`. No server changes. Marks save by themselves about a second after typing stops, and nothing is kept on the device (the owner's choice, 25 December 2026); leaving the page with marks not saved asks first (`logic/leave.ts`, `screens/LeaveGuard.tsx`). **Q4b is done:** "Open their board" on the marking page goes to `/class/:classId/work/:workId/board`, where the teacher's pen, notes, shapes and text are the work's `marks` layer (`logic/marking/board.ts`, queued as `marks-<workId>`; `screens/marking/ReviewBoard.tsx`) over the student's board, which is only read (`logic/sync/reader.ts`); the student sees the marks over theirs once the server gives them (`openWork`). The canvas draws `overlay` above the board and out of reach (`canvas/svg/reference.ts`), and the List names what is in it. Browser tests `e2e-class/marks-layer.spec.ts`. No server changes. Left: a question card on the teacher's board can't be scrolled (it is out of reach; all of it is on the marking page). **Q4c, stickers, are done** (`sticker` objects in `src/doc/stickers.ts`, offered only by the marking board through its keeper, with browser tests in `marks-layer.spec.ts`). **Q4c's replay is done:** `/class/:classId/work/:workId/replay` ("Replay their work" on the marking page and in the review board's menu) steps through the kept history of the student's board (`logic/marking/replay.ts`, `openReplay.ts`; `screens/marking/Replay.tsx`; `e2e-class/replay.spec.ts`), showing not the marks drawn on the board. **Q4d is done:** "Share a copy" on an assignment's settings makes a link another teacher opens at `/class/copy#<token>` for their own copy (`server/src/routes/shares.ts`, migration `0008_shares.sql`, `logic/shareLink.ts`, browser tests `e2e-class/share.spec.ts`), and "Start from a ready-made set" on the assignments list adds one of eight Algebra 1 drafts ([`algebra-set-draft.md`](../algebra-set-draft.md), for the owner to correct). A copy's due date is cleared (it is the maker's class's). **Q4's loose ends are done (26 December 2026):** the Read button and voice "read board" say the teacher's marks and, on the review board, the student's locked work (`textForSeen`); printing and Copy picture hold what is drawn with the board (`pictured`, `canvas/svg/reference.ts`; a blank worksheet leaves the marks out); replay shows each answer as it was at its step (the server keeps every answer with its time and the teacher's view already carries them, so no server change); the marking page and the review board look again on coming back and every 30 seconds without touching what is typed; and a quiet mark (`screens/marking/SaveMark.tsx`) says whether the latest marks are saved, saving or not (on the marking page in a column of its own that stays on screen while scrolling), read out only on trouble and recovery (so the marking page's status line is no longer read at each save). Left: replay doesn't replay the teacher's marks (the typed marks shown in it are as they are now); Save file holds only one's own board, not the marks; the Algebra 1 set waits for the owner's corrections; the new migration (`0008_shares.sql`) is applied on deploying.

### L1. Live server, then L2. Live screens (D1 to D6)

WebSockets with hibernation in `BoardRoom` and one room per class: the wall, pause, show mine, tools (math only, never access supports), help on one board, I'm stuck, who is away (never stored), quick question, showing work without a name. Tried with 35 made-up students.

**The plan (26 December 2026).** The one rule that shapes it: **content never travels over a WebSocket.** A socket only says "there is something new" (a poke: which board or work, which layer, the latest number); the device then fetches it over HTTP, through the same routes and access rules as now. So every rule that holds today (who may read, marks held back, locks, the access log, a sign-in that has ended) keeps holding with nothing copied into the sockets, and a socket that outlives someone's right to read gives away only that something changed. Writes stay HTTP too (the queue, locks, room limits and history are unchanged). The class's live state (pause, tools, what is shown, the quick question) is small and not about any student, except who is stuck or away, which is never stored.

- **Every socket:** opened by `GET` with `Upgrade: websocket` on the Worker, which checks the sign-in, the `Origin` header (it must be the site's own: a socket is not covered by `SameSite`, so this is what stops another site opening one with the cookie) and the access rule, then hands it to the Durable Object, which accepts it with hibernation (`ctx.acceptWebSocket`, tags, `serializeAttachment` for who it is: ids only). The server closes every socket after an hour; the device opens a new one, so the checks run again. Messages are small JSON, parsed by `shared/` parsers on both ends; anything else closes the socket. Nothing a socket carries goes to logs. The device falls back to today's 30-second look when a socket can't open (and keeps the look on coming back, as now).
- **L1a. Board pokes.** `GET /api/boards/:id/live`, `GET /api/work/:workId/live?as=&layer=work|marks`: the same rule as reading that board's or layer's updates (for a student's marks layer, only once they may see marks; the socket is opened when they may, and closed when the work is taken back). `BoardRoom` keeps the sockets, and every append, by HTTP from anyone, sends `{ "seq": n }` to the room's sockets for that layer. The device's queue (`src/class/logic/sync/`) pulls when poked (at most every 250 ms per board, never two pulls at once), so a teacher's board on two devices, a student's work seen by the teacher, and the teacher's marks seen by the student all arrive within a moment. Opening a student's work over and over doesn't fill the access log (it is already written at most once in `LOG_AGAIN_AFTER`; keep that). Tests: server (sockets in miniflare: refused without sign-in, with a wrong `Origin`, for another student's work, for marks still held back; a poke arrives after an append by HTTP; closing after an hour with a test clock), the queue's poke handling (property tests still pass), and a browser test: two pages, a change on one shows on the other in under two seconds with the 30-second look switched off.
  - **Built (L1a).** As above, with these differences: a student's marks have a room of their own, so a poke for one layer can't reach the other's sockets; the 30-second look is unchanged while a socket is open (it is what is left when one dies without saying so); the device sends no ping (the room answers one); closing for the hour is an alarm, and on the next update; a deleted board closes its sockets. The bench passes the upgrade itself (it has no Vite proxy), and `connect-src 'self'` already covers the site's own `wss:`, so no header changed. **For L2:** marks typed on the marking page (not drawn) are in the database, not the board, so they aren't poked. Every open socket is one request; nothing limits how many one person opens to their own boards.
- **L1b. The class's room.** A new Durable Object class `ClassRoom` (a `v2` migration in `server/wrangler.jsonc`, `us` jurisdiction like `roomFor`), one per class. `GET /api/classes/:classId/live` opens a socket: the class's teacher, co-teacher or aide (not a case manager, not an admin), or one of its students (signed in, the class open). What it keeps in its own storage: `paused` (with the teacher's words), `tools` (`calculator`, `hints`: off for everyone, on top of each student's supports; access supports can't be switched off, and the parser doesn't accept them), `shown` (nothing; the teacher's own board, by id; or one student's work, by id, shown without a name), and the `question` (a quick question: one of the question types of `shared/questions.ts`, with no key). What it keeps only in memory, never in storage: which students have a socket open and whether their page is showing (`here`, `away`), who is stuck (cleared when they say so, when the teacher clears it, or when their socket goes), and the answers to the quick question. Changes by HTTP (`POST /api/classes/:classId/live/pause`, `.../tools`, `.../show`, `.../question`, `.../stuck`, `.../answer`, each with the access rule: the first four the class's teacher, co-teacher or aide; `stuck` and `answer` only a student of the class, for themself), and the room tells the sockets. **A student is told only:** paused and its words, tools, whether something is shown (not whose), and the question; never anyone else's presence, stuck or answer. **Staff are told** all of it, with students by id (names come from the class list they already have). Pokes for the wall: when a student's work in the class gets a change (the `POST /api/work/:workId/updates` route, after appending), the Worker pokes the class's room with `{ workId, seq }`, which goes to staff sockets only, so the wall needs one socket, not one per student. **What is shown is read through the class:** `GET /api/classes/:classId/shown/updates` and `.../shown/live` read the shown board for anyone in the class while it is shown (the access rule asks the room), never naming whose work it is; nothing shown can be written by students. Pause and tools are applied by the device (the paused page is the student's own board, dimmed, with read aloud and access settings still working, as the plan says); the server doesn't refuse a paused student's writes, so work made offline isn't lost. Access rules: new actions in `server/src/access/rules.ts` (`live.join`, `live.run`, `live.help`) with rows in the second statement of the table and the property tests. Tests: server (each rule, crossing organizations, a student never told about another, nothing stuck or present in storage after the sockets close (read the room's storage), the hour's close, 35 students and 3 staff on one room with pokes arriving in order), and the device's logic in `src/class/logic/live/` (a store of the room's state, parsers, reconnecting with backoff, and `here`/`away` from the page's visibility), with unit tests. No screens.
- **L2. Live screens** (after L1a and L1b): the class's Live tab (the wall of boards drawn small and live, with names; who is stuck first; the quiet list of who is away; pause, show mine, show this without a name, tools, a quick question and its answers), opening one board to help (the help is recorded as the teacher's or aide's in the history, as now), and the student's side (the paused page, the shown board read-only, the quick question, "I'm stuck"). Browser tests with 35 made-up students on the bench. Key hints for each new mode.

**Where L1b differs from the plan above** (built 26 December 2026):

- Actions are `live.run` (staff; also needs the class open) and `live.join` (a student, for themself). There is no `live.help`.
- Stuck and here/away are on the socket's attachment (ids, role, two booleans, the hour's end), not in the object's memory, which hibernation would empty. Answers are in memory, and the room holds itself awake while it has any. The device says both again after a reconnect.
- A student is also told their own stuck (so that the teacher clearing it shows), and `shown` as the time since something was shown, so a change of what is shown can be told. More endpoints than listed: `…/live/clear-stuck`; `stuck` and `answer` answer `409` when the student has no socket or the question has changed.
- No `GET …/shown/live`: the class's socket says `shown` when what is shown changes, and `…/shown/updates` is read again. A teacher's shown board is listed in D1 (`live_shown`, migration 0009) so that saving to it can poke.
- A shown board or work is served as it is now, without anything erased, to staff too. Pictures kept apart from a board would not reach the class (the app keeps them inside it).
- A route that ends someone's right to a class closes their sockets (`server/src/liveRooms.ts`): a new such route must too. One opened in the instant between the check and the removal lasts until its hour ends.
- The bench passes socket upgrades; `e2e-class/page/live.html` shows what the live store holds until L2 has screens.

### R1. Goals and reports (E1 to E4)

As in the plan. The IEP wording only through the unsaved switch.

### K1. Keeping, deleting and licenses (B6, B7, B8, F1, F2)

The warnings of 1 and 24 August, deletion on 31 August, downloads, the access log's page, reopening a class, deleting an account; licenses switched on by hand and read-only after one ends; the page without a license; the demo class made in the browser; the panel over the board.

### P1. On the preview (B9)

**Built (24 December 2026); nothing has run against Google or Cloudflare.** CI's `api-preview` job ([`scripts/deploy-api.mjs`](../../scripts/deploy-api.mjs)) makes the storage, deploys the Worker and binds it to the Pages preview, only with the repository variable `CLASSES_PREVIEW` set to `on`. The owner's steps are in [`hosting.md`](../hosting.md).

**Once the owner has switched it on:** read the run's `api-preview` job and the "Check the preview's server" step, fix what they find, then try everything there with made-up students, and again after each later step. Unproven until then: the token's four permissions are enough for wrangler; the free plan accepts the rate-limit bindings; visitors' addresses arrive through the binding (the check tests it); the CPU limit in real use.

### S1. Papers and safety (G1 to G3)

The administrator's document, the drafts for a lawyer, and the check against OWASP ASVS level 2. Before the pilot.

### Loose end: the largest sizes

Done: where the floating rows run out of room they become two trays that wrap and scroll up and down, with the Board panel between them (`src/ui/shell/useCramped.ts`); `e2e/largest-sizes.spec.ts` runs the layout check on the board at the plan's sizes.

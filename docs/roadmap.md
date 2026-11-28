# MathCanvas roadmap

MathCanvas should give every math class, from counting to calculus, what it needs, and it should be built first for students who find it hard to write, draw or read math. This roadmap puts in order the ideas from the November 2026 brainstorm. Each phase ends with testing by real teachers and students, and what they say can reorder everything after it.

Sizes are rough: **S** is days, **M** is a couple of weeks, **L** is a month or more. Statuses are **Done**, **In progress**, **Next** and **Planned**.

**Last updated:** 28 November 2026. **Where we are:** Phase 0. The big decisions are made (see Decisions below), the first UI prototype is up for testing and has had its first round of feedback, and the full security and privacy design is written ([`docs/security-design.md`](security-design.md)), approved by the owner, and waiting for an independent cryptographer's review. The design system (0.2) and the license (0.6) are done, the board runs on Yjs (0.4), and the new canvas (1.0) is built (behind `?canvas=svg`), and all redesign work happens on the shared `redesign` branch.

### Keeping this roadmap current

This roadmap has two companions, and all three are updated with every development:

- **[The teacher page](https://claude.ai/artifact/UJRHxAXYuovsUPzeN93r8L)** (`docs/roadmap-teachers.html`) explains the roadmap in plain words for teachers.
- **[The UI prototype](https://claude.ai/artifact/GGC7wwHPSYTxHm3QDhzZ3D)** (`docs/prototype/ui-prototype.html`) is a clickable sketch of the Phase 1 design.

When an item starts, finishes, changes or moves, update its status here and on the teacher page in the same change, update both "Last updated" dates, and republish the teacher page to the same link. When something lands in the app, add it to the teacher page's "What MathCanvas can do today". `CLAUDE.md` says the same, so coding sessions keep to it.

---

## Decisions

Made by the owner. Build to them, and ask before reopening one.

| Date        | Decision                                                        | What it means                                                                                                                                                                                                                                                                                                                          |
| ----------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 23 Nov 2026 | **End-to-end encryption**                                       | Student names, work and settings are readable only by the student and their teachers. See the appendix.                                                                                                                                                                                                                                |
| 23 Nov 2026 | **Edit everything in place**                                    | Separate editors only when the work needs the whole screen, and then as a zoom on the board (Guiding rule 1).                                                                                                                                                                                                                          |
| 23 Nov 2026 | **Our own canvas**                                              | MathCanvas replaces Excalidraw with its own SVG canvas (0.5, built in 1.0).                                                                                                                                                                                                                                                            |
| 23 Nov 2026 | **Motor and writing needs first**                               | Students who find writing or fine movement hard come first (Guiding rule 3, Phase 2's first group). Vision, dyslexia and dyscalculia supports follow.                                                                                                                                                                                  |
| 23 Nov 2026 | **The owner runs the prototype tests**                          | The owner, a teacher, recruits and runs the sessions (0.3), with parent consent for students.                                                                                                                                                                                                                                          |
| 23 Nov 2026 | **"MathCanvas" stays the working name**                         | The owner will settle the final name.                                                                                                                                                                                                                                                                                                  |
| 23 Nov 2026 | **An LLC runs MathCanvas**                                      | It signs agreements with schools and districts, holds the insurance, and is the privacy contact (3.0).                                                                                                                                                                                                                                 |
| 23 Nov 2026 | **School licenses, with free limited individual use**           | Schools and districts buy licenses. Individual teachers and students use it free, with limits. Money comes from licenses, never from data or ads.                                                                                                                                                                                      |
| 23 Nov 2026 | **School and district admin accounts, and our own agreement**   | Admins sign MathCanvas's data-privacy agreement, add teachers and hold the school recovery key (3.0, 3.2).                                                                                                                                                                                                                             |
| 23 Nov 2026 | **US only for now, built to the strictest rules**               | Launch in the US, but meet the GDPR and the strictest US state student-privacy laws, so expanding later needs no rebuild (appendix).                                                                                                                                                                                                   |
| 23 Nov 2026 | **AGPL-3.0-or-later license**                                   | The code is open under the GNU Affero General Public License, version 3 or any later version (0.6, done).                                                                                                                                                                                                                              |
| 23 Nov 2026 | **Yjs for syncing**                                             | The board syncs between devices with Yjs (0.4).                                                                                                                                                                                                                                                                                        |
| 23 Nov 2026 | **Cloudflare for hosting**                                      | The server runs on Cloudflare, which already hosts the app (Phase 3, appendix).                                                                                                                                                                                                                                                        |
| 23 Nov 2026 | **School Chromebooks and iPads first**                          | Phones are supported too (Guiding rule 3).                                                                                                                                                                                                                                                                                             |
| 23 Nov 2026 | **OpenMLS for MLS**                                             | The audited MLS library, chosen in 0.1: compiled to WebAssembly, version 0.9.0 or later, with its browser build tested by us (`docs/security-design.md`, section 9).                                                                                                                                                                   |
| 23 Nov 2026 | **The school recovery key can hand a class over**               | When a teacher can't hand over their classes (they left suddenly, or are on long leave), the admin uses it to add the new teacher. It's announced to the class's spaces and logged, because the school owns the records.                                                                                                               |
| 23 Nov 2026 | **Reusable cards for shared iPad carts**                        | On devices the teacher marks as shared, a reusable card signs a student in for the session and the device is wiped when they finish. The teacher can cancel a card in one click.                                                                                                                                                       |
| 23 Nov 2026 | **Button size is a setting**                                    | Compact (36 px), Standard (44), Large (56) or Largest (64), in Settings. The current UI keeps Compact as its default; the new UI never goes below 44 px (`docs/design-system.md`).                                                                                                                                                     |
| 23 Nov 2026 | **One branch for the redesign**                                 | Every Claude session works on the shared `redesign` branch until Phase 1 is merged into `main`. `main` stays the test link and gets the redesign by pull request when the owner asks (`CLAUDE.md`).                                                                                                                                    |
| 23 Nov 2026 | **A project manager keeps development moving**                  | A Claude session checks in every hour, works through the roadmap on `redesign`, and asks the owner only for decisions and about blockers. Its playbook and board are in `docs/pm/`.                                                                                                                                                    |
| 24 Nov 2026 | **Start the new canvas before the prototype tests**             | The canvas (1.0) is built now; the rest of Phase 1 (1.1 to 1.7) waits for the prototype tests (0.3), since they could change it and the canvas underneath is unlikely to change.                                                                                                                                                       |
| 27 Nov 2026 | **Arrows stay joined to shapes, and the board file saves it**   | An arrow drawn to a shape follows it when the shape moves, and stays joined after a reload. Built on the new canvas, before Excalidraw goes in 1.8.                                                                                                                                                                                    |
| 27 Nov 2026 | **Trusted Types with a second allowlist for MathLive's editor** | On the new board the page requires Trusted Types. Equations keep the strict allowlist; what MathLive's editor writes gets its own, with only the elements and attributes the editor uses, and still no scripts, event handlers or links. A change to the security design (section 8, item 2), so the cryptographer's review covers it. |
| 28 Nov 2026 | **The new board's last Excalidraw-only features now**           | Copy as picture, pictures pasted or dropped, frames drawn on the board and the clipboard come to MathCanvas's own board now, ahead of 1.1 to 1.7 (which wait for the prototype tests): the board-only part of 1.8. Removing Excalidraw still waits for 1.8's turn.                                                                     |

**Still open:**

- The final name, before the teacher page is shared widely.
- The free tier's limits (for example, how many classes or students), before Phase 3.

---

## Guiding rules

These apply to every phase.

### 1. Do it where it is

- **Every object is edited on the board, in place.** Click it to select it, and its tools appear beside it. Double-click, Enter or start typing to edit it there. Text, equations and graphs already work this way. Everything new must too.
- **Nothing opens a separate editor unless it really must.** A full-screen editor is allowed only when the work truly needs the whole screen. Even then it should feel like zooming in on the object, not leaving the board (see "Focus in place" below).
- **One contextual bar instead of panels.** A single bar sits next to whatever is selected and shows only what that object can do. It replaces the style bar, most of the details panel and the separate editors' top bars. The same bar is reachable by keyboard and voice.
- **Keep the outline and details panel as the accessible view.** They stay first-class for screen readers, switch users and anyone who wants exact typed values. But they are optional, not something everyone has to use to edit.
- **One way to ask for anything.** A "What do you want to do?" box (typed or spoken) runs any command: "graph y = 2x + 1", "add a number line", "solve this step by step". It uses the voice commands we already have.

### 2. Collect as little as possible, protect everything

- **No student accounts with email or passwords.** Students join a class with a code or a printed QR card. The only thing stored about a student is a display name the teacher chooses (a first name or nickname is enough).
- **No birthdays, emails, addresses, photos, voice recordings, location or device fingerprints. No analytics, ads or third-party scripts.** Nothing is sold or shared. Nothing is used to train AI.
- **Accommodations are settings, not labels.** "Read-aloud on, hints on, larger text" is stored, but never "has an IEP" or a disability. Even so, the settings are treated as sensitive.
- **Local-first stays.** The app keeps working fully with no account and offline. Classes are an optional layer on top.
- **Everything can be deleted.** Data is deleted automatically at the end of the school year unless the teacher keeps it. A teacher can delete a student or class in one click. A student or parent can export their own work.

### 3. Motor and writing needs come first

- **Nothing needs precise pointing, dragging, double-taps or quick timing.** Every action works with a switch, eye gaze or a head pointer, voice, or a keyboard alone.
- **Big targets by default,** with a larger mode on top.
- **School Chromebooks and iPads first,** and phones supported, held either way up.

---

## Phase 0: Decisions and foundations

**Status: In progress.** Nothing in this phase is visible to students, but every later phase depends on it.

| #   | Item                                                                                                                                                                                                       | Size         | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Why now                                                                                                                                                |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0.1 | **Security and privacy design** (see the appendix): what's stored, where, who can read it, the encryption, retention, threat model.                                                                        | M            | **In progress:** end-to-end encryption decided, and the full design is written in [`docs/security-design.md`](security-design.md): the threat model, every key and where it lives, how keys reach the right people, recovery for each kind of loss, and OpenMLS recommended as the MLS library. It also lists what today's app must change before classes. The owner approved it and answered its questions on 23 November 2026. Waiting for review by an independent cryptographer: the request for quotes is ready for the owner to send ([`docs/security-review-request.md`](security-review-request.md)). | Every teacher feature is built on it, and it's very hard to change after launch.                                                                       |
| 0.2 | **Design system:** colors, themes (light, dark, high contrast, dyslexia font), spacing, sizes (at least 44 px, bigger by default since motor needs come first), and accessible base components.            | M            | **Done** (23 November 2026): the tokens, the rules and their automatic checks are in [`docs/design-system.md`](design-system.md) and `src/design/tokens.css`, and the prototype follows them. The base components are in `src/ui/base/`: button, toggle button, tool button, button group, segmented control, switch, field, menu, dialog and drawer, with unit and axe tests. The new UI (Phase 1) builds on them.                                                                                                                                                                                           | The new UI and every new feature use it.                                                                                                               |
| 0.3 | **Prototype the new UI:** the contextual bar, focus in place, steps on the board, the command box, course workspaces, teacher and student modes. Test it with 3–5 special-education teachers and students. | M            | **In progress:** the [clickable prototype](https://claude.ai/artifact/GGC7wwHPSYTxHm3QDhzZ3D) is up. First feedback (from a phone) taken in: a Done button that never moves while editing a shape, a layout for phones held sideways, pinch to zoom. Testing with teachers and students not started; the owner, a teacher, recruits and runs the sessions, and the session plan is ready ([`docs/prototype-testing.md`](prototype-testing.md)).                                                                                                                                                               | It's cheaper to change a prototype than code.                                                                                                          |
| 0.4 | **Make the document syncable:** move the command log and document to Yjs. Keep local saving through IndexedDB.                                                                                             | L            | **Done** (23 November 2026, **decided:** Yjs): the board's document and undo run on Yjs ([`docs/yjs-plan.md`](yjs-plan.md)). Undo takes back only your own changes; boards save as compacted Yjs updates in IndexedDB, and two tabs on one device stay in step. Boards saved by today's app move over on first load. Syncing between devices comes with the server in Phase 3.                                                                                                                                                                                                                                | Live class, sharing and offline sync all need it. Doing it before the UI rewrite avoids doing it twice.                                                |
| 0.5 | **Decide the canvas:** keep Excalidraw behind the adapter, or move to our own SVG canvas.                                                                                                                  | S (decision) | **Done:** our own canvas, built in 1.0                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Editing in place is easier on a canvas we own. Excalidraw's hidden UI and embed limits already cause workarounds (see the README's known limitations). |
| 0.6 | **Add the AGPL license:** the license file, `license` in `package.json`, and a note in the README. Check every dependency's license still fits (today's are MIT, or MIT/LGPL for JSXGraph).                | S            | **Done** (23 November 2026): `LICENSE` (AGPL-3.0-or-later), `license` in `package.json`, and a License section in the README. Every library the app ships has a compatible license. When the repository is made public, the app gets a Source code link (the license's section 13).                                                                                                                                                                                                                                                                                                                           | The roadmap promises open code, so schools can check what it does.                                                                                     |

**Done when:** the privacy design is written down and reviewed, and the prototype has been tested with real users.

---

## Phase 1: The new UI, built around editing in place

**Status: Next, with 1.0 done.** The redesign comes before many new features, so they're built once, in the new UI. The canvas (1.0) started on 24 November 2026, by the owner's decision, and was finished on 27 November 2026, and its plan is [`docs/canvas-plan.md`](canvas-plan.md); 1.1 to 1.7 wait for the prototype tests (0.3).

| #   | Item                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Size |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| 1.0 | **MathCanvas's own canvas** (SVG, so every object is in the page for screen readers), replacing Excalidraw: pan and pinch zoom, pen, shapes, text and selection, with equations, graphs and geometry as real objects rather than embeds. Same document, commands and undo underneath. **Done (27 November 2026):** built on `redesign`, behind the `?canvas=svg` setting until 1.8 (it reaches the test link when `redesign` is merged), with Trusted Types required on it; see the [plan](canvas-plan.md).      | L    |
| 1.1 | **App shell:** a slim top bar, a small tool dock, the "What do you want to do?" box, and zoom by pinching, by Ctrl + scroll or with + and − buttons. Tool names show as words by default, not only icons. **On phones:** portrait puts the tools along the bottom and the top bar in two rows; a phone held sideways gets one slim top row and a column of icons, so the board keeps most of the screen.                                                                                                         | M    |
| 1.2 | **Contextual bar** for every object type. It replaces the style bar and the details sections for sighted users.                                                                                                                                                                                                                                                                                                                                                                                                  | L    |
| 1.3 | **Focus in place for Geometry.** Selecting a geometry object and pressing Edit zooms the board smoothly to it and dims everything else. The geometry tools take over the contextual bar. **Done** always sits in the same top-left corner, at every screen size, and tapping the dimmed board or pressing Escape also zooms back out. The zoom leaves a margin of dimmed board on phones too. The object never leaves the board, so there's no separate overlay.                                                 | L    |
| 1.4 | **Interactive graphing on the board.** Points, lines and pieces can be dragged right on the graph (a known gap today). The piece tools sit in the graph's contextual bar. Focus in place is used only on small screens.                                                                                                                                                                                                                                                                                          | L    |
| 1.5 | **Solving step by step, written on the board.** The steps grow down the board under the equation, like on paper. Each new step is a math field right there, with feedback beside it. No full-screen mode.                                                                                                                                                                                                                                                                                                        | M    |
| 1.6 | **Course workspaces:** Elementary, Middle school, Algebra, Geometry, Precalculus/Calculus, Statistics. Each shows only its tools. Simple and Advanced views. Teachers can lock a workspace for a class later.                                                                                                                                                                                                                                                                                                    | M    |
| 1.7 | **Separate teacher and student modes** in the shell. Student mode is the cleaner of the two.                                                                                                                                                                                                                                                                                                                                                                                                                     | S    |
| 1.8 | **Moving the existing features over** to the new canvas and shell. Everything in the README keeps working, with screen reader, voice and keyboard tests passing, and Excalidraw is removed. **In progress (28 November 2026), its board-only part first (the owner's decision D4):** done the same day: copy as picture, pasted and dropped pictures, copy, cut and paste, and frames made on the board all work on the new board, and every test runs on both boards. Removing Excalidraw waits for 1.8's turn. | L    |

**Done when:** a student can do every current task (write, graph, build a shape, solve a step) without opening a separate screen. Geometry is the one exception, and it zooms in place. Also: axe passes, NVDA and VoiceOver have been checked by hand, and the redesign has been tested with students.

---

## Phase 2: Motor and writing supports, and Algebra 1 in depth (no server needed)

**Status: Planned.** Make MathCanvas the best tool there is for Algebra 1 for students who find writing and fine movement hard, before going broad. The other supports come after.

**First: motor and writing**

| #   | Item                                                                                                                                                                                                                                | Size |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| 2.1 | **Accommodation profiles:** switch and dwell settings, voice, read-aloud, hints, calculator, text and target size, and extra time, saved as one named profile. For now it's stored on the device; later it can come from the class. | M    |
| 2.2 | **Switch-access scanning** (SPEC item 15): one or two switches step through the board, the contextual bar and the math keyboard.                                                                                                    | L    |
| 2.3 | **Dwell to click** for eye gaze and head pointers: resting on a button presses it, after a time the student sets. A large-target mode with targets of 64 px or more.                                                                | M    |
| 2.4 | **A big-key math keyboard on screen**, with one-tap templates (fraction, exponent, square root, parentheses) and the moves a step needs ("subtract from both sides").                                                               | M    |
| 2.5 | **No precision or timing needed:** every drag has a tap or typed alternative, nothing needs a double-tap or a hold, time limits can be turned off, and repeated presses by accident can be ignored.                                 | M    |
| 2.6 | **More by voice:** moving the cursor, picking tools and pressing bar buttons by voice, and spoken punctuation (known gaps in the README).                                                                                           | M    |
| 2.7 | **Math prediction:** suggests the next symbol or the next step, to cut down keystrokes and switch presses, as word prediction does for writing.                                                                                     | M    |

**Algebra depth**

| #    | Item                                                                                                                                           | Size |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| 2.8  | Step-by-step solving for **systems** (substitution, elimination) and **quadratics** (factoring, completing the square, the quadratic formula). | L    |
| 2.9  | **Tables of values linked to graphs, both ways.**                                                                                              | M    |
| 2.10 | **Algebra tiles** and a guided **X-box factoring** layout, all placed by tapping, not dragging.                                                | M    |
| 2.11 | The graphing gaps: ≠, compound inequalities on the plane, piecewise functions, absolute value.                                                 | M    |

**Lessons on the student's own device**

| #    | Item                                                                                                                                           | Size |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| 2.12 | **Multi-page boards** (a lesson as a set of pages) and **templates**: coordinate plane, graph paper, number line, Frayer model, Cornell notes. | M    |
| 2.13 | **Locked background layer:** a worksheet stays put while the student works on top.                                                             | S    |
| 2.14 | Import a PDF or image worksheet as pages. Export to PDF and to a print-friendly worksheet.                                                     | M    |
| 2.15 | Scientific calculator on the board.                                                                                                            | S    |

**Later: vision, reading and learning supports.** These come after the motor and writing items, here or in a later phase, as pilot teachers ask for them.

| #    | Item                                                                                                                                                    | Size |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| 2.16 | **Navigating inside an equation:** arrow keys move through numerator, denominator and exponent, and each part is spoken.                                | M    |
| 2.17 | **Braille output** (Nemeth and UEB) for refreshable displays, for example with MathCAT.                                                                 | M    |
| 2.18 | **Focus mode:** one problem or step at a time. **Chunked read-aloud** for word problems.                                                                | M    |
| 2.19 | **Color-coded terms:** like terms match, and each side of an equation has its own tint. Color is never the only cue: patterns or underlines go with it. | S    |
| 2.20 | **Graded hints** (nudge → strategy → worked step), with a hint count. A glossary where tapping a word shows a definition and a picture.                 | M    |
| 2.21 | Sounds for the number line. The sound explorer jumps to intercepts and turning points.                                                                  | S    |

**Done when:** a student in Algebra 1 who finds writing or fine movement hard can do a full unit's work in MathCanvas with a switch, eye gaze, voice or a keyboard, and their teacher says it's easier than paper plus accommodations.

---

## Phase 3: Classroom v1 (the server, built for privacy)

**Status: Planned.** Before any real student data goes in, the compliance and security items (3.0) must be finished.

| #   | Item                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Size |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---- |
| 3.0 | **Before the pilot:** the LLC formed; a privacy policy and terms of service in plain language; **MathCanvas's own data-privacy agreement** for districts to sign (lined up with the SDPC and state templates); FERPA "school official" terms; the COPPA school-consent approach; a data protection impact assessment; cyber-liability insurance, which districts often ask for; an **independent audit of the cryptography and the whole app**, plus a penetration test; meeting OWASP ASVS level 2 (level 3 for anything that handles keys); an incident-response plan; working toward 1EdTech's TrustEd Apps data-privacy certification. | L    |
| 3.1 | **Teacher accounts** with passkeys, or Google/Microsoft school sign-in with multi-factor authentication. **Classes** with a join code. **Student join** by code or printed QR card, with a teacher-chosen display name. Nothing else is stored about the student. The encryption keys are set up here (see the appendix). Runs on Cloudflare.                                                                                                                                                                                                                                                                                              | L    |
| 3.2 | **School and district admin accounts:** an admin signs the agreement, adds and removes teachers, manages the license, and holds the school recovery key, which is used only to restore a teacher's access. Admins don't see students' work.                                                                                                                                                                                                                                                                                                                                                                                                | M    |
| 3.3 | **Licenses:** a school or district license covers every teacher and class in it. Individual teachers and students use MathCanvas free, with limits (still to decide). Billing goes to schools, never to students or families.                                                                                                                                                                                                                                                                                                                                                                                                              | M    |
| 3.4 | **Share and assign:** a teacher sends a board or lesson to a class or to particular students. Each student can have their own accommodation profile.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | L    |
| 3.5 | **Submit and return.** **Feedback** placed on the student's board as comments, stickers or a voice note (the teacher's own voice; students' voices are never recorded).                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | M    |
| 3.6 | **Auto-checked answers, checked in the browser.** The Compute Engine accepts equivalent forms. Partial credit comes from the step checker. The server never needs to read the math.                                                                                                                                                                                                                                                                                                                                                                                                                                                        | M    |
| 3.7 | **Replay a student's work** from the command log, so the teacher can see how the student got there.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | M    |
| 3.8 | **Retention and deletion:** automatic deletion at year end, one-click delete for a student or class, export for students and parents, and audit logs of teacher access.                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | M    |
| 3.9 | **Pilot** with one or two schools, ideally in a special-education program.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | —    |

**Done when:** a teacher can run a whole unit with assignments, feedback and replay, a school's privacy officer signs off on the agreement, and the pilot's feedback has been taken in.

---

## Phase 4: Live class

**Status: Planned.** Live updates travel end-to-end encrypted too: the server passes along changes it can't read.

| #   | Item                                                                                                                | Size |
| --- | ------------------------------------------------------------------------------------------------------------------- | ---- |
| 4.1 | **Teacher dashboard:** live thumbnails of every student's board.                                                    | L    |
| 4.2 | **Present mode:** students follow the teacher's board.                                                              | M    |
| 4.3 | **"I'm stuck"** / raise hand. **Lock all screens.** Share a student's work with the class **anonymously**.          | M    |
| 4.4 | **Quick checks:** one question answered by everyone, and the class's answers shown together (anonymous by default). | M    |
| 4.5 | **Group boards** and an **aide/scribe mode**, where a helper writes for a student and it's recorded who did what.   | M    |

---

## Phase 5: Every math class

**Status: Planned.** The order inside this phase should follow what pilot teachers ask for most.

| #   | Area                                                                                             | Highlights                                                                                                                                                                    | Size |
| --- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| 5.1 | **Statistics and probability**                                                                   | A data table; dot, box, histogram and scatter plots; line of best fit and residuals; spinners, dice and simulations; normal curve. Every chart is described and can be heard. | L    |
| 5.2 | **Elementary and middle-school manipulatives**                                                   | Base-ten blocks, fraction bars and circles, counters, ten-frames, hundreds chart, area models, guided long division, tape diagrams, ratio tables, clocks, rulers, money.      | L    |
| 5.3 | **Precalculus and trig**                                                                         | Unit circle explorer, radians, vectors, complex numbers, matrices, polar and parametric graphs.                                                                               | L    |
| 5.4 | **Calculus**                                                                                     | Tangent and secant lines, Riemann sums, area between curves, slope fields, derivative graphs.                                                                                 | L    |
| 5.5 | **The rest of Geometry**                                                                         | Chords, tangents, inscribed angles, 3D solids and nets, a **proof builder** (statements and reasons from lists, no writing), animated constructions.                          | L    |
| 5.6 | **Graphing calculator** and **test-mode limits** set by the teacher (which tools are allowed).   | M                                                                                                                                                                             |
| 5.7 | **Problem bank** by standard, with random versions of each problem. Reference sheets per course. | L                                                                                                                                                                             |

---

## Phase 6: Reach

**Status: Planned.**

| #   | Item                                                                                                                                                                                                                        | Size |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| 6.1 | **Spanish** for the interface, read-aloud and spoken math, then other languages.                                                                                                                                            | L    |
| 6.2 | **Tactile graphics export** for swell paper and embossers.                                                                                                                                                                  | M    |
| 6.3 | **LMS and rostering:** Google Classroom, Canvas, Schoology (LTI), Clever and ClassLink. Import only the fields we need.                                                                                                     | L    |
| 6.4 | **Progress reports:** mastery by standard, common mistakes across a class, and progress-monitoring exports for IEP meetings.                                                                                                | M    |
| 6.5 | **AI help (opt-in by district, off by default):** a tutor that asks questions rather than giving answers, and speech-to-math for hard phrases. No names or IDs sent, nothing kept by the provider, never used for training. | L    |
| 6.6 | Photo of handwriting → math, for students who can write a little.                                                                                                                                                           | M    |

---

## Appendix: security and privacy design (0.1)

**Decided (23 November 2026): end-to-end encryption.** The full design, with the threat model, how keys reach the right people and recovery, is in [`docs/security-design.md`](security-design.md) (written and approved by the owner 23 November 2026, waiting for an independent cryptographer's review). This appendix is the summary.

Student names, work and accommodation settings are encrypted on the device before they leave it. The server stores and passes along only ciphertext. Only a student's own devices and the class's staff (the teacher, and any co-teacher or aide they add) hold the keys. MathCanvas, its hosting providers and anyone who breaks into the server can't read them.

The rule for every choice below: **use published, widely reviewed standards and audited libraries, and never invent our own cryptography.**

### What the server stores

| Data                                                        | Stored?                       | Who can read it                                                                                                |
| ----------------------------------------------------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Teacher name, email, school                                 | Yes                           | The teacher and MathCanvas (needed for sign-in and the school agreement).                                      |
| Student display name                                        | Yes, **end-to-end encrypted** | The class's staff. Each student sees only their own name; classmates don't see the roster.                     |
| Student boards and submitted work                           | Yes, **end-to-end encrypted** | The student and the class's staff. Auto-checking runs in the browser, so the server never needs to read work.  |
| Lessons and assignments the teacher sends                   | Yes, **end-to-end encrypted** | Everyone in the class.                                                                                         |
| Accommodation profiles                                      | Yes, **end-to-end encrypted** | The student and the class's staff. Settings only, never a diagnosis.                                           |
| Class membership, timestamps, sizes                         | Yes, not encrypted            | MathCanvas. Opaque random IDs, needed to deliver work; kept as coarse as possible and deleted on schedule.     |
| Student email, birthday, photo, voice, location, IP history | **Never**                     | IP addresses are not logged beyond what's needed to block abuse, and those logs are kept for days, not months. |
| Analytics, tracking, advertising                            | **Never**                     | The strict Content-Security-Policy stays.                                                                      |

### How it's built

| Job                                | Standard                                                                                 | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Encrypting content                 | AES-256-GCM through the browser's Web Crypto API                                         | Every board, submission and profile has its own random key ("envelope encryption", as password managers and encrypted drives use).                                                                                                                                                                                                                                                                                                          |
| Sharing keys with the right people | HPKE (RFC 9180), X25519                                                                  | MLS uses HPKE inside it to share each space's keys with its members, and content keys are wrapped with a key each space's group derives, so they reach exactly its current members. HPKE is also used directly to seal teachers' backups to the school recovery key. Move to a hybrid post-quantum scheme (X25519 + ML-KEM-768, FIPS 203) once an audited browser implementation is ready.                                                  |
| Class membership and key rotation  | MLS, Messaging Layer Security (RFC 9420)                                                 | The IETF standard for group end-to-end encryption. When someone leaves a class, keys rotate so they can't read anything new (forward secrecy, post-compromise security). Each student has their own space (a group shared only with their teachers), and the class and the staff each have one more. **Decided:** OpenMLS compiled to WebAssembly, the only browser-ready MLS library with a published independent audit (SRLabs, 2025–26). |
| Live collaboration (Phase 4)       | Encrypted CRDT updates, each signed by the device that made it (Ed25519)                 | The server relays changes it can't read; devices merge them.                                                                                                                                                                                                                                                                                                                                                                                |
| Teacher sign-in                    | Passkeys (WebAuthn / FIDO2), or school Google/Microsoft sign-in with MFA                 | No passwords to phish. The passkey's PRF extension unlocks the teacher's keys on a new device. Follows NIST SP 800-63B.                                                                                                                                                                                                                                                                                                                     |
| Student sign-in                    | A device key made when the student joins with the class code or QR card                  | No passwords. The card's secret works once; a lost card is re-issued by the teacher, and the teacher's keys re-share the student's work to the new device.                                                                                                                                                                                                                                                                                  |
| Transport and page                 | TLS 1.3, HSTS, the strict Content-Security-Policy we already have, Subresource Integrity | No third-party scripts.                                                                                                                                                                                                                                                                                                                                                                                                                     |

### Recovery

- A teacher's keys are protected by their passkey and backed up with a **school recovery key**, held by the school's admin (printed, or in the school's password manager). A teacher can also add a new device from one they still have, by scanning a code.
- A teacher without a school license gets a **personal recovery code** at setup instead, printed or kept in their password manager.
- A student who loses a device or card gets a new card from their teacher, and all their work comes back.
- A student's work can always be recovered through their teachers' keys.
- If every copy is lost, the data can't be recovered. That's the cost of nobody else being able to read it, and sign-up says so plainly.

### Known limits, and what we do about them

- **The web app's code comes from our server.** A compromised server could send code that leaks keys. To limit this: keep the code open source (AGPL), make builds reproducible, publish a hash of every release in a public log, and adopt browser standards for signed web apps as they ship.
- **Metadata isn't hidden.** The server knows that an anonymous ID in a class submitted something at a certain time. It keeps as little of this as it can and deletes it on schedule.
- **MathCanvas can't look at a student's board** to help with support, or scan it for safety concerns. Teachers can always see their students' work, just as with paper; a teacher can share a board with support on purpose.
- **Search and reports run in the teacher's browser**, not on the server. It's more work to build, and it's the price of the server knowing nothing.

### Assurance before any school uses it

- A threat model: written in [`docs/security-design.md`](security-design.md), waiting for an independent cryptographer's review.
- An independent audit of the cryptography and the whole app, and a penetration test, before the Phase 3 pilot, then yearly and after big changes.
- OWASP ASVS level 2, and level 3 for anything that handles keys.
- A published security contact (`security.txt`) and a vulnerability-disclosure policy.
- An incident-response plan that tells schools quickly, within what state laws and our agreements require.

### Held to the strictest rules

MathCanvas launches in the US only, but it's built to the strictest data rules we know of, even where US law asks for less, so that expanding later needs no rebuild:

- **The EU's GDPR:** the school decides the purpose and MathCanvas processes for it; data minimization and purpose limitation; privacy by design and by default; the rights to see, correct, delete and take one's data; a data protection impact assessment and records of processing.
- **The UK's Age Appropriate Design Code:** high-privacy settings by default for children.
- **The strictest US student-privacy laws,** such as California's SOPIPA, New York's Education Law 2-d and Illinois's SOPPA, as well as FERPA and COPPA.
- **Breach notice:** affected schools are told within 72 hours of confirming a breach (the GDPR's limit, tighter than most US state laws).
- **Data location:** stored in the US on Cloudflare. Before the pilot, confirm that Cloudflare's controls for where data is kept meet the agreement, or keep stored data with a host that does. Keep the location a setting, so EU schools could later be hosted in the EU.

### Other commitments

- The vendors we use (hosting, database) are listed publicly and are bound by the same terms.
- Automatic deletion at year end. One-click deletion. Exports in open formats (`.mathcanvas.json`, PDF).
- Speech recognition: the browser's recognizer may send audio to its vendor. Say this plainly. Prefer on-device recognition where the browser offers it.
- The code is open source under the AGPL, so schools can check what it does, and anyone who runs a changed copy as a service has to publish their changes.
- Review all of this every year and after any change to what's collected.

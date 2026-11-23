# MathCanvas roadmap

MathCanvas should give every math class, from counting to calculus, what it needs, and it should be built first for students who find it hard to write, draw or read math. This roadmap puts in order the ideas from the November 2026 brainstorm. Each phase ends with testing by real teachers and students, and what they say can reorder everything after it.

Sizes are rough: **S** is days, **M** is a couple of weeks, **L** is a month or more. Statuses are **Done**, **In progress**, **Next** and **Planned**.

**Last updated:** 23 November 2026. **Where we are:** Phase 0. The security design is decided (end-to-end encryption, see the appendix), and the first UI prototype is up for testing and has had its first round of feedback.

### Keeping this roadmap current

This roadmap has two companions, and all three are updated with every development:

- **[The teacher page](https://claude.ai/artifact/UJRHxAXYuovsUPzeN93r8L)** (`docs/roadmap-teachers.html`) explains the roadmap in plain words for teachers.
- **[The UI prototype](https://claude.ai/artifact/GGC7wwHPSYTxHm3QDhzZ3D)** (`docs/prototype/ui-prototype.html`) is a clickable sketch of the Phase 1 design.

When an item starts, finishes, changes or moves, update its status here and on the teacher page in the same change, update both "Last updated" dates, and republish the teacher page to the same link. When something lands in the app, add it to the teacher page's "What MathCanvas can do today". `CLAUDE.md` says the same, so coding sessions keep to it.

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

---

## Phase 0: Decisions and foundations

**Status: In progress.** Nothing in this phase is visible to students, but every later phase depends on it.

| #   | Item                                                                                                                                                                                                       | Size         | Status                                                                                                                                                                                                                                                                                               | Why now                                                                                                                                                |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0.1 | **Security and privacy design** (see the appendix): what's stored, where, who can read it, the encryption, retention, threat model.                                                                        | M            | **Decided:** end-to-end encryption. Still to write: the full threat model and the key-recovery details.                                                                                                                                                                                              | Every teacher feature is built on it, and it's very hard to change after launch.                                                                       |
| 0.2 | **Design system:** colors, themes (light, dark, high contrast, dyslexia font), spacing, sizes (44 px minimum targets), and accessible base components.                                                     | M            | Planned                                                                                                                                                                                                                                                                                              | The new UI and every new feature use it.                                                                                                               |
| 0.3 | **Prototype the new UI:** the contextual bar, focus in place, steps on the board, the command box, course workspaces, teacher and student modes. Test it with 3–5 special-education teachers and students. | M            | **In progress:** the [clickable prototype](https://claude.ai/artifact/GGC7wwHPSYTxHm3QDhzZ3D) is up. First feedback (from a phone) taken in: a Done button that never moves while editing a shape, a layout for phones held sideways, pinch to zoom. Testing with teachers and students not started. | It's cheaper to change a prototype than code.                                                                                                          |
| 0.4 | **Make the document syncable:** move the command log and document to a CRDT (Yjs or Automerge). Keep local saving through IndexedDB.                                                                       | L            | Planned                                                                                                                                                                                                                                                                                              | Live class, sharing and offline sync all need it. Doing it before the UI rewrite avoids doing it twice.                                                |
| 0.5 | **Decide the canvas:** keep Excalidraw behind the adapter, or move to our own SVG canvas.                                                                                                                  | S (decision) | Planned                                                                                                                                                                                                                                                                                              | Editing in place is easier on a canvas we own. Excalidraw's hidden UI and embed limits already cause workarounds (see the README's known limitations). |

**Done when:** the privacy design is written down and reviewed, and the prototype has been tested with real users.

---

## Phase 1: The new UI, built around editing in place

**Status: Next.** The redesign comes before many new features, so they're built once, in the new UI.

| #   | Item                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Size |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| 1.1 | **App shell:** a slim top bar, a small tool dock, the "What do you want to do?" box, and zoom by pinching, by Ctrl + scroll or with + and − buttons. Tool names show as words by default, not only icons. **On phones:** portrait puts the tools along the bottom and the top bar in two rows; a phone held sideways gets one slim top row and a column of icons, so the board keeps most of the screen.                                                         | M    |
| 1.2 | **Contextual bar** for every object type. It replaces the style bar and the details sections for sighted users.                                                                                                                                                                                                                                                                                                                                                  | L    |
| 1.3 | **Focus in place for Geometry.** Selecting a geometry object and pressing Edit zooms the board smoothly to it and dims everything else. The geometry tools take over the contextual bar. **Done** always sits in the same top-left corner, at every screen size, and tapping the dimmed board or pressing Escape also zooms back out. The zoom leaves a margin of dimmed board on phones too. The object never leaves the board, so there's no separate overlay. | L    |
| 1.4 | **Interactive graphing on the board.** Points, lines and pieces can be dragged right on the graph (a known gap today). The piece tools sit in the graph's contextual bar. Focus in place is used only on small screens.                                                                                                                                                                                                                                          | L    |
| 1.5 | **Solving step by step, written on the board.** The steps grow down the board under the equation, like on paper. Each new step is a math field right there, with feedback beside it. No full-screen mode.                                                                                                                                                                                                                                                        | M    |
| 1.6 | **Course workspaces:** Elementary, Middle school, Algebra, Geometry, Precalculus/Calculus, Statistics. Each shows only its tools. Simple and Advanced views. Teachers can lock a workspace for a class later.                                                                                                                                                                                                                                                    | M    |
| 1.7 | **Separate teacher and student modes** in the shell. Student mode is the cleaner of the two.                                                                                                                                                                                                                                                                                                                                                                     | S    |
| 1.8 | **Moving the existing features over.** Everything in the README keeps working, with screen reader, voice and keyboard tests passing in the new shell.                                                                                                                                                                                                                                                                                                            | L    |

**Done when:** a student can do every current task (write, graph, build a shape, solve a step) without opening a separate screen. Geometry is the one exception, and it zooms in place. Also: axe passes, NVDA and VoiceOver have been checked by hand, and the redesign has been tested with students.

---

## Phase 2: Student supports and Algebra 1 in depth (no server needed)

**Status: Planned.** Make MathCanvas the best tool there is for Algebra 1 with accommodations, before going broad.

**Accessibility and learning supports**

| #   | Item                                                                                                                                                                                                   | Size |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---- |
| 2.1 | **Accommodation profiles:** read-aloud, hints, calculator, font, contrast, focus mode and extra time, saved as one named profile. For now it's stored on the device; later it can come from the class. | M    |
| 2.2 | **Switch-access scanning** (SPEC item 15) and an eye-gaze-friendly large-target mode.                                                                                                                  | L    |
| 2.3 | **Navigating inside an equation:** arrow keys move through numerator, denominator and exponent, and each part is spoken.                                                                               | M    |
| 2.4 | **Braille output** (Nemeth and UEB) for refreshable displays, for example with MathCAT.                                                                                                                | M    |
| 2.5 | **Focus mode:** one problem or step at a time. **Chunked read-aloud** for word problems.                                                                                                               | M    |
| 2.6 | **Color-coded terms:** like terms match, and each side of an equation has its own tint. Color is never the only cue: patterns or underlines go with it.                                                | S    |
| 2.7 | **Graded hints** (nudge → strategy → worked step), with a hint count. A glossary where tapping a word shows a definition and a picture.                                                                | M    |
| 2.8 | Sounds for the number line. The sound explorer jumps to intercepts and turning points.                                                                                                                 | S    |

**Algebra depth**

| #    | Item                                                                                                                                           | Size |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| 2.9  | Step-by-step solving for **systems** (substitution, elimination) and **quadratics** (factoring, completing the square, the quadratic formula). | L    |
| 2.10 | **Tables of values linked to graphs, both ways.**                                                                                              | M    |
| 2.11 | **Algebra tiles** and a guided **X-box factoring** layout.                                                                                     | M    |
| 2.12 | The graphing gaps: ≠, compound inequalities on the plane, piecewise functions, absolute value.                                                 | M    |

**Lessons on the student's own device**

| #    | Item                                                                                                                                           | Size |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| 2.13 | **Multi-page boards** (a lesson as a set of pages) and **templates**: coordinate plane, graph paper, number line, Frayer model, Cornell notes. | M    |
| 2.14 | **Locked background layer:** a worksheet stays put while the student works on top.                                                             | S    |
| 2.15 | Import a PDF or image worksheet as pages. Export to PDF and to a print-friendly worksheet.                                                     | M    |
| 2.16 | Scientific calculator on the board.                                                                                                            | S    |

**Done when:** a student in Algebra 1 with an IEP can do a full unit's work in MathCanvas, and their teacher says it's easier than paper plus accommodations.

---

## Phase 3: Classroom v1 (the server, built for privacy)

**Status: Planned.** Before any real student data goes in, the compliance and security items (3.0) must be finished.

| #   | Item                                                                                                                                                                                                                                                                                                                                                                                                                                        | Size |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| 3.0 | **Before the pilot:** a privacy policy in plain language; a data-privacy agreement template (SDPC/state DPAs); FERPA "school official" terms; the COPPA school-consent approach; an **independent audit of the cryptography and the whole app**, plus a penetration test; meeting OWASP ASVS level 2 (level 3 for anything that handles keys); an incident-response plan; working toward 1EdTech's TrustEd Apps data-privacy certification. | L    |
| 3.1 | **Teacher accounts** with passkeys, or Google/Microsoft school sign-in with multi-factor authentication. **Classes** with a join code. **Student join** by code or printed QR card, with a teacher-chosen display name. Nothing else is stored about the student. The encryption keys are set up here (see the appendix).                                                                                                                   | L    |
| 3.2 | **Share and assign:** a teacher sends a board or lesson to a class or to particular students. Each student can have their own accommodation profile.                                                                                                                                                                                                                                                                                        | L    |
| 3.3 | **Submit and return.** **Feedback** placed on the student's board as comments, stickers or a voice note (the teacher's own voice; students' voices are never recorded).                                                                                                                                                                                                                                                                     | M    |
| 3.4 | **Auto-checked answers, checked in the browser.** The Compute Engine accepts equivalent forms. Partial credit comes from the step checker. The server never needs to read the math.                                                                                                                                                                                                                                                         | M    |
| 3.5 | **Replay a student's work** from the command log, so the teacher can see how the student got there.                                                                                                                                                                                                                                                                                                                                         | M    |
| 3.6 | **Retention and deletion:** automatic deletion at year end, one-click delete for a student or class, export for students and parents, and audit logs of teacher access.                                                                                                                                                                                                                                                                     | M    |
| 3.7 | **Pilot** with one or two schools, ideally in a special-education program.                                                                                                                                                                                                                                                                                                                                                                  | —    |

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

**Decided (23 November 2026): end-to-end encryption.** Student names, work and accommodation settings are encrypted on the device before they leave it. The server stores and passes along only ciphertext. Only a student's own devices and the class's staff (the teacher, and any co-teacher or aide they add) hold the keys. MathCanvas, its hosting providers and anyone who breaks into the server can't read them.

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

| Job                                | Standard                                                                                 | Notes                                                                                                                                                                                                                                                                  |
| ---------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Encrypting content                 | AES-256-GCM through the browser's Web Crypto API                                         | Every board, submission and profile has its own random key ("envelope encryption", as password managers and encrypted drives use).                                                                                                                                     |
| Sharing keys with the right people | HPKE (RFC 9180), X25519                                                                  | Each content key is wrapped once for each person allowed to read it. Move to a hybrid post-quantum scheme (X25519 + ML-KEM-768, FIPS 203) once an audited browser implementation is ready.                                                                             |
| Class membership and key rotation  | MLS, Messaging Layer Security (RFC 9420)                                                 | The IETF standard for group end-to-end encryption. When someone leaves a class, keys rotate so they can't read anything new (forward secrecy, post-compromise security). Use an audited implementation, for example OpenMLS compiled to WebAssembly; choose it in 0.1. |
| Live collaboration (Phase 4)       | Encrypted CRDT updates, each signed by the device that made it (Ed25519)                 | The server relays changes it can't read; devices merge them.                                                                                                                                                                                                           |
| Teacher sign-in                    | Passkeys (WebAuthn / FIDO2), or school Google/Microsoft sign-in with MFA                 | No passwords to phish. The passkey's PRF extension unlocks the teacher's keys on a new device. Follows NIST SP 800-63B.                                                                                                                                                |
| Student sign-in                    | A device key made when the student joins with the class code or QR card                  | No passwords. The card's secret works once; a lost card is re-issued by the teacher, and the teacher's keys re-share the student's work to the new device.                                                                                                             |
| Transport and page                 | TLS 1.3, HSTS, the strict Content-Security-Policy we already have, Subresource Integrity | No third-party scripts.                                                                                                                                                                                                                                                |

### Recovery

- A teacher's keys are protected by their passkey and backed up with a **school recovery key**, held by the school's admin (printed, or in the school's password manager).
- A student's work can always be recovered through their teachers' keys.
- If every copy is lost, the data can't be recovered. That's the cost of nobody else being able to read it, and sign-up says so plainly.

### Known limits, and what we do about them

- **The web app's code comes from our server.** A compromised server could send code that leaks keys. To limit this: open-source the client, make builds reproducible, publish a hash of every release in a public log, and adopt browser standards for signed web apps as they ship.
- **Metadata isn't hidden.** The server knows that an anonymous ID in a class submitted something at a certain time. It keeps as little of this as it can and deletes it on schedule.
- **MathCanvas can't look at a student's board** to help with support, or scan it for safety concerns. Teachers can always see their students' work, just as with paper; a teacher can share a board with support on purpose.
- **Search and reports run in the teacher's browser**, not on the server. It's more work to build, and it's the price of the server knowing nothing.

### Assurance before any school uses it

- A written threat model (part of 0.1).
- An independent audit of the cryptography and the whole app, and a penetration test, before the Phase 3 pilot, then yearly and after big changes.
- OWASP ASVS level 2, and level 3 for anything that handles keys.
- A published security contact (`security.txt`) and a vulnerability-disclosure policy.
- An incident-response plan that tells schools quickly, within what state laws and our agreements require.

### Other commitments

- Data is stored in the US (and in the EU for EU schools, if we get there). The vendors we use (hosting, database) are listed publicly and are bound by the same terms.
- Automatic deletion at year end. One-click deletion. Exports in open formats (`.mathcanvas.json`, PDF).
- Speech recognition: the browser's recognizer may send audio to its vendor. Say this plainly. Prefer on-device recognition where the browser offers it.
- Open-source the client, so schools can check what it does.
- Review all of this every year and after any change to what's collected.

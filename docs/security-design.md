# Security and privacy design

Roadmap item 0.1. **Status:** written 23 November 2026, and approved by the owner the same day, with their answers to its questions (section 10). Waiting for review by an independent cryptographer (section 11). None of this is built yet. **The owner's decision of 13 December 2026:** the owner can't pay for a review, so the first version of classes is built to the simpler design in section 0, with no end-to-end encryption and no cryptography of our own, while a free, grant-funded review is sought (NLnet). The end-to-end design in sections 4 to 7 replaces section 0 once it has been reviewed. No code that handles end-to-end keys is written until then.

It builds on the decisions in the [roadmap's appendix](roadmap.md#appendix-security-and-privacy-design-01): end-to-end encryption, a display name as the only thing stored about a student, and published standards and audited libraries only, never cryptography of our own. It adds what the appendix left open: the threat model, how keys reach the right people, how people get back in after losing a device, and which MLS library to use.

## Summary

- **Each student has their own encrypted space,** shared only with their teachers. The class has one more space for lessons everyone gets, and the staff have one for the roster. Each space is an MLS group (RFC 9420), so the keys change whenever someone leaves.
- **The server is never trusted with content.** It stores and passes along ciphertext, keeps each space's MLS messages in order, and deletes on schedule. Breaking into it gets ciphertext and a little metadata.
- **No device is let in on the server's word.** A student's device is vouched for by their teacher's device; a teacher's device by the teacher's other devices or their school's admin. A printed QR card carries what a student's device needs to check that it's really talking to its teacher.
- **Getting back in:** a student who loses a device or card gets a new card, and all their work comes back. A teacher gets back in with a passkey, another of their devices, a personal recovery code, or the school recovery key. If every one of those is lost, the data can't be recovered.
- **Library:** OpenMLS, compiled to WebAssembly (decided 23 November 2026). Of the MLS libraries that run in a browser, it's the only one with a published independent audit.
- **The biggest risks** are the app's own code (a server that sends altered code could leak keys) and untrusted content that manages to run code in the page. Both have work items below, and two things in today's app must change before keys ever live in it (section 8).

---

## 0. The first version of classes, before the review (decided 13 December 2026)

The owner can't pay for the cryptographer's review in section 11, and Phase 3 shouldn't wait for one. So classes are built first to this simpler design, which uses no cryptography of our own and so needs no cryptographer: only TLS, the hosting's encryption at rest and maintained libraries for sign-in. Meanwhile a free, grant-funded review of sections 4 to 7 is sought ([`grants/nlnet-application.md`](grants/nlnet-application.md)). Once that review is done and its changes are made, end-to-end encryption replaces this design, before or soon after the pilot.

**What stays the same:**

- A display name is the only personal detail stored about a student. There are no student emails, passwords, birthdays, photos, voices or locations, and no analytics or third-party scripts.
- Deletion in one click, a 72-hour breach notice (in the incident plan, a draft until a lawyer reviews it, `docs/legal/incident-plan.md`), and the strict Content-Security-Policy and Trusted Types (section 8). Families get what the teacher prints or downloads.
- Hosting is in the US on Cloudflare, which stores the data, and the server gives student data to no other company. The exception is two browser features, on a student's work board too: voice input and online read-aloud voices send what is said or read to the browser's maker (Google, Microsoft or Apple). Sign-in uses no sign-in vendor beyond the teacher's own Google or Microsoft account (and later passkeys).

**What's stored** (the plan for building it is [`phase3-plan.md`](phase3-plan.md), from the owner's answers of 22 December 2026):

- For a teacher: the sign-in provider's subject id, email and name.
- For a class and its students: organizations, classes, memberships and case manager links; display names; boards, submissions and feedback; assigned supports; marks; goals and their data; reports; sessions (only a hash of each); and a log of who opened a student's work, exported or deleted (and of license changes, account deletions and our own looks made with the operator's tool), and when, which the teacher can read.
- Never a diagnosis or the words "has an IEP". The switch that makes a report an IEP report isn't saved.

**Where it's stored:** all with Cloudflare's `us` jurisdiction. Accounts, classes, people, assignments, marks and goals are in D1; each board's live content and changes are in its own SQLite Durable Object; pictures, finished replays and boards idle for 30 days are in a private R2 bucket, read only through the server. The app reaches the server at its own address, and server logs hold no names, codes, cookies or content.

**What's different:**

- **The server can read class content.** Everything above is stored as it is, protected in transit by HTTPS with HSTS (on the pages, `public/_headers`, and on the server's answers; the TLS version is what Cloudflare and the browser agree on, and nothing here requires 1.3), by Cloudflare's encryption at rest, and by access rules the server enforces on every request. Who may do what is the table in [section 3 of the plan](phase3-plan.md#3-who-may-do-what): nothing crosses an organization, no student reaches another student, and an admin never reaches students' work. These rules are tested as hard as the data model is, with property tests that no request crosses them.
- **MathCanvas staff can technically read stored content.** They don't, except to fix a problem a school reports, to carry out a school's request, to keep the service secure or when the law requires it. The documented way to look is [`server/scripts/operator-read.mjs`](../server/scripts/operator-read.mjs), which first writes an `operator_access` line (when, which school and class, and why, in a few fixed words) into the school's access log, where its admin and the class's teachers read it, and then reminds the operator to tell the school. Telling the school is done by the operator, not by the system. **This can't be enforced technically:** whoever holds the Cloudflare account can read the database, the boards and the pictures without the tool, and no line is written then; the promise to use it and to tell the school is one of conduct. This is what most school software does, and FERPA allows it with "school official" terms (3.0). The teacher page says so plainly while this design is in use.
- **Sign-in:**
  - Teachers sign in with Google first, then Microsoft, through standard OpenID Connect with a maintained library (`oauth4webapi`), asking only for `openid email profile`. Passkeys, verified with a maintained WebAuthn library, come once the final web address is settled. During the pilot only invited people can make an account.
  - Students join with a personal QR card, a short personal code or a class code. A class code only asks to join; a teacher lets the student in. A card holds a random secret, kept after the `#` in its link so it reaches no log. On shared devices the card is reusable, and the teacher can cancel it. Guessing codes is rate limited.
  - Sessions are `__Host-` cookies (`HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`) holding 32 random bytes from the platform's random number generator; only their SHA-256 is stored. The short-lived sign-in state cookie is `SameSite=Lax`. Teachers stay signed in for 30 days, but a session that nothing has used for 14 days ends (an app left open and online keeps using it), students on their own device until the class ends, and a shared device for 8 hours, wiped on sign-out. Requests that change something also need a matching `Origin` header.
  - None of this is cryptography of our own.
- **Camera:** the page is allowed to use it (`camera=(self)`) to scan QR cards. Frames never leave the device and aren't kept.
- **Answer keys:** practice answers are on the student's device. Anything checked after handing in keeps its answers off the device; a student can never fetch a kept-back key.
- **Local copies:** class work cached on a device is cleared when the student or teacher signs out, as in section 8. Work done with no internet is kept on the device until it can be sent.
- **What teachers see:** class work only. A student's own boards stay on their device, and students are told once, when they join, that teachers can see class work at any time.
- **Keeping and deleting:** a class is deleted on 31 August, with warnings from 1 August and a stronger one from 24 August, in the app (no email), and its goals and reports with it. There is no archive: teachers download what they need to keep, and the warnings say so and link to the downloads. When a license ends, classes are read-only and downloadable until that same date. Deleted data can stay recoverable by us in the database's backups for up to 30 days (on the paid hosting plan, used before real students), and the privacy documents must say so.

**Built so end-to-end encryption can replace it:**

- Each student's work and each class's lessons are stored separately, board by board, matching the "spaces" of section 5 (one per student, one per class, one for staff), with the server's rules keyed to them.
- Moving to the end-to-end design then means the clients encrypt each stored item and replace it, and the server stops being able to read them. Nothing in the data model has to change shape.

**Assurance for this design:**

- OWASP ASVS level 2 (checked against the code, with what is still open: [`asvs-check.md`](asvs-check.md)).
- Free automated scanning on every push ([`security.yml`](../.github/workflows/security.yml)): GitHub's CodeQL code scanning of the JavaScript and TypeScript (free while the repository is public; the job is skipped if it is made private), and Gitleaks over the whole history (the released program, pinned by version and checksum). CodeQL's action is GitHub's own, which the repository's Actions settings must allow; its findings are in the repository's Security tab. A finding doesn't hold up a deploy.
- A published security contact and disclosure policy.
- Before the pilot in the owner's own classes: the school's written approval, the privacy documents and these checks. Before any money is taken and before any other school: the LLC and insurance (3.0). An outside security test (a penetration test of the app) is done only when a school or district asks for one. There is no cryptography of our own here, so no cryptographer is needed.

---

## 1. What we protect

| What                                                                     | Why it matters                                                                                                       |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Student display names and class rosters                                  | They tie a child to a school, a class and a teacher.                                                                 |
| Student work: boards, submissions, solving steps, the command log        | Education records under FERPA. The command log, used for replay (3.7), shows how a student works, mistakes included. |
| Accommodation profiles                                                   | Settings only, but "switch access on" hints at a disability, so they're protected like health data.                  |
| Teacher feedback, including voice notes                                  | Part of the education record.                                                                                        |
| Lessons and assignments                                                  | Less sensitive, but the teacher's work.                                                                              |
| The keys                                                                 | Whoever holds them can read everything above.                                                                        |
| Metadata: who is in which class, when work was sent, sizes, IP addresses | Can't all be encrypted. Kept small and deleted on schedule.                                                          |
| Teacher accounts: name, email, school                                    | Needed for sign-in and school agreements. Not end-to-end encrypted.                                                  |
| The app's code                                                           | It does the encrypting. If it's altered, every promise above fails.                                                  |

## 2. Who we defend against

| Who                                                                               | What they could try                                                   | What stops them                                                                                                                                               |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Someone on the network (school Wi-Fi, an internet provider)                       | Read or change traffic                                                | TLS 1.3 and HSTS, and the content is end-to-end encrypted anyway.                                                                                             |
| Someone who breaks into the server, or steals a backup of it                      | Read everything stored                                                | They find ciphertext and metadata (T1 in section 7).                                                                                                          |
| A rogue insider at MathCanvas or a hosting provider, or a legal demand made to us | Read storage, add their own device to a class, change the code served | Storage is ciphertext; a new device must be vouched for by a teacher (T2); code integrity measures (T6). We can only hand over ciphertext and metadata (T19). |
| A classmate                                                                       | Read another student's work or the roster, or join as someone else    | Separate spaces; the roster is staff-only; the teacher admits each device by name (T12).                                                                      |
| A former member: a student who moved, an aide who left                            | Keep reading                                                          | Removal changes the keys (T13).                                                                                                                               |
| Someone holding a shared or unlocked device                                       | Read what's on it                                                     | Signing out wipes keys and copies (T9).                                                                                                                       |
| Someone who finds a QR card                                                       | Join as that student                                                  | Cards work once, and the teacher sees every join (T10).                                                                                                       |
| Crafted content: a board file or shared board made to attack the app              | Run code in the page, where the keys are                              | Two gaps in today's app are closed before classes (T7, section 8).                                                                                            |
| A malicious package update or a compromised build                                 | Ship altered code                                                     | Pinned versions, reviewed updates, reproducible builds (T6, T8).                                                                                              |

**Out of scope,** and said plainly to schools: a device with malware or a malicious browser extension, someone reading over a student's shoulder, a teacher who shares a student's work on purpose (that's school policy, and it's logged), and traffic analysis by someone watching the whole network. School-managed Chromebooks and iPads, where IT controls extensions, narrow the first.

## 3. The parts, and how far each is trusted

| Part                                                                         | Trusted for                                                                                                | Not trusted for                                                                                                                                 |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| A student's or teacher's device running MathCanvas                           | Holding keys, encrypting and decrypting, checking who's who                                                | Nothing beyond its owner's own data: if a device is compromised, so is what that person can read.                                               |
| The app's code, served from Cloudflare Pages                                 | Everything the device does, since the code runs there                                                      | It's the weak point (T6).                                                                                                                       |
| The MathCanvas server (Cloudflare Workers and Durable Objects, with storage) | Staying up, keeping each space's MLS messages in order, enforcing who may post where, deleting on schedule | Reading content, or saying who a device belongs to. In MLS's terms it's the Delivery Service, never the Authentication Service.                 |
| Sign-in (passkeys, or a Google or Microsoft school account)                  | Proving to the server that a teacher is who they say                                                       | Unlocking keys. Signing in alone gives no keys (T14).                                                                                           |
| The school's admin                                                           | Adding and removing teachers, holding the school recovery key                                              | Reading students' work. Admins aren't members of any space.                                                                                     |
| The browser's speech recognition and online voices                           | Nothing secret                                                                                             | They're outside the encryption. In Chrome and Edge, audio and read-aloud text go to Google or Microsoft, as `docs/hosting.md` says today (T18). |

## 4. Keys

| Key                    | What it is                                                                                         | Made                                            | Kept                                                                                                                                                   | Used for                                                                                      |
| ---------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| Device key             | An Ed25519 signing key, plus the X25519 keys MLS needs for this device                             | On the device, when it joins                    | Only on that device                                                                                                                                    | Membership of spaces, and signing every change the device makes                               |
| Teacher identity key   | An Ed25519 signing key                                                                             | On the teacher's first device                   | On each of the teacher's devices, and in the teacher's backup                                                                                          | Vouching that a device is the teacher's, and that a student's device belongs to their student |
| Admin identity key     | An Ed25519 signing key                                                                             | On the admin's first device                     | The admin's devices, and the admin's backup                                                                                                            | Vouching for the school's teachers, and proposing removals                                    |
| Space keys             | MLS's group secrets, new each epoch (every time membership changes or a device refreshes its keys) | By the group                                    | Each member device                                                                                                                                     | Deriving the epoch's space wrapping key, with MLS's exporter (RFC 9420, section 8.5)          |
| Record keys            | A random AES-256-GCM key for each board, submission, profile or lesson                             | When the record is made                         | Next to the record, wrapped with the current space wrapping key                                                                                        | Encrypting that record                                                                        |
| Teacher backup key     | A random AES-256-GCM key                                                                           | On the teacher's first device                   | On the server, wrapped once for each way of unlocking it (section 6)                                                                                   | Encrypting the teacher's backup: their identity key and settings                              |
| Personal recovery code | 128 random bits, written as 26 letters and digits                                                  | At setup, for teachers without a school license | Printed, or in the teacher's password manager                                                                                                          | One way to unwrap the teacher backup key                                                      |
| School recovery key    | An X25519 key pair                                                                                 | On the admin's device when the school is set up | The private half on a printed recovery sheet (or in the school's password manager). The public half on the server, signed by the admin's identity key. | Sealing each teacher's backup key with HPKE (RFC 9180), so the school can restore a teacher   |
| Storage key            | A non-extractable AES-256-GCM key in the browser's Web Crypto                                      | On each device                                  | That device's browser storage                                                                                                                          | Encrypting MLS state and local copies of class work on the device                             |

- **No passwords anywhere, so no password hashing.** The recovery code is random and long enough to use directly with HKDF.
- **Every ciphertext is bound to where it belongs.** AES-GCM's associated data names the record, the space, the version and the epoch, so the server can't serve one student's board as another's, or an old version as the latest, without decryption failing. Nonces are random 96-bit values, and a record key is replaced long before NIST's limit of 2³² encryptions under one key (SP 800-38D).
- **Students have no identity key.** Each student device is vouched for directly by a teacher, so there's nothing for a student to back up or lose besides the device.
- **The storage key** keeps raw key bytes out of reach of page script, so an attack has to act while the page is open, not copy keys away for later. It doesn't stop someone who copies a whole browser profile; the device's lock and the school's device management do that.

## 5. How keys reach the right people

### Spaces

Each class has:

| Space                              | Members                                     | Holds                                                                                        |
| ---------------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Staff space                        | The class's teachers, co-teachers and aides | The roster (display names linked to random IDs), class settings, drafts of feedback          |
| Class space                        | The staff and every student device          | Lessons and assignments for everyone, class-wide messages                                    |
| A student's space, one per student | The staff and that student's devices        | The student's boards, submissions, accommodation profile and the feedback they've been given |

Each space is one MLS group, and its members are devices. A device's MLS credential holds only random IDs for the person and the device, never a name, so students in the class space can't read the roster from it.

A class of 30 is 32 groups, and a teacher with five classes is in about 160. MLS is built for that.

### Records

A record (a board, submission, profile or lesson) is encrypted with its own record key. The record key is stored next to the record, wrapped with the space wrapping key of the current epoch, which every current member derives from the group with MLS's exporter.

**When the epoch changes,** the device that made the change wraps every live record key in the space with the new epoch's key and deletes the old wrappings. If that device drops out first, the next member to open the space finishes the job. So:

- A new member, such as a student's new tablet, can read everything in the space as soon as it joins.
- A removed member can't unwrap anything wrapped after they left, and each record gets a new record key the next time it's saved, so they can't read new versions either.
- What they could read before, they could have saved. Removal can't take that back, and schools are told so.

Changes made live (syncing in 0.4, live class in Phase 4) travel as Yjs updates. Each is encrypted with its record's key and signed by the device that made it, so who did what is always known. Aide and scribe mode (4.5) and replay (3.7) rely on that.

On the device, boards are saved as Yjs updates and compacted to one row per board on each load (0.4, done 23 November 2026; `docs/yjs-plan.md`, section 4), so a device keeps only the current state, not each change. Replay (3.7) must therefore come from the signed updates the server holds, or a log kept for it, never from local rows. Local rows aren't encrypted yet (section 8, item 5); every saved byte passes through one place (`src/persistence/bytes.ts`) so encryption can be added there.

### Who vouches for a device

MLS needs something to say "this device really belongs to this person". The server mustn't be what says so, or a dishonest server could add a device of its own. In MathCanvas:

- **A teacher's devices** are vouched for by the teacher's identity key.
- **A teacher's identity key** is vouched for by the school admin's identity key when the admin adds the teacher. For a teacher without a school license, it's trusted the first time it's seen and can be checked by comparing a short code with a co-teacher.
- **A student's device** is vouched for by a teacher's identity key when the teacher admits it.

Every member device checks these signatures before accepting a new member, and rejects any change that adds a device nobody vouched for. The teacher can see every device in every space, with when it was added and by whom, and so can each student for their own space. Every new device is announced in the spaces it joins.

Later, publishing identity keys in a key transparency log would let anyone check that the server shows everyone the same keys. Adopt it once the IETF's key transparency work (KEYTRANS) is a standard with an audited implementation.

## 6. Joining, adding devices, getting back in, and leaving

### A student joins with a QR card

The teacher's device makes each card. A card holds a one-time join ID, a one-time secret (128 random bits) and a fingerprint of the teacher's identity key. The server only ever sees the join ID.

1. The student's device scans the card and makes its device key.
2. It sends its public keys to the teacher with an HMAC-SHA-256 made with the card's secret, so the teacher's device knows the request came from whoever holds the card.
3. The teacher's device checks the HMAC, vouches for the device, and adds it to the student's space and the class space (an MLS Welcome). If no teacher device is online, the student sees "Waiting for your teacher" until one is.
4. The student's device checks that the Welcome is signed by the key whose fingerprint is on the card.

Neither side has to trust the server, which never sees the card's secret. A student who can't scan a card, because of motor needs for example, has an aide or teacher scan it for them.

### A student joins with a class code

A code is short so that it can be typed, which makes it weaker than a card. So:

- A code stops working when the teacher closes joining, or after 15 minutes.
- The student types their first name. The teacher's device shows each request, and the teacher admits it as a student on the roster or turns it away. Two requests for the same name stand out.
- How the request is protected from a dishonest server is a question for the reviewer (section 10): SPAKE2 (RFC 9382) with part of the code as the password, as Magic Wormhole does, or a picture shown on both screens to compare.

Cards are the default. Codes are for when cards aren't to hand.

### A student signs in on a shared iPad cart

Decided 23 November 2026. Where students don't sign in to the device itself, a one-time card doesn't fit, because a different student picks up each iPad every period. So, on devices the teacher marks as shared:

- The teacher prints a **cart card** for the student. It holds the same things as a join card, but its secret isn't used up.
- Signing in works like a card join (above), except the card stays valid, and the teacher's device admits the iPad by itself, since the card proves who it is. A teacher device has to be online, as for joining.
- Signing out, or the end of the period, removes the iPad from the student's spaces and wipes everything on it.
- A lost cart card works like a lost key until the teacher cancels it, which takes one click and stops it at once.

Managed Chromebooks, where each student signs in to their own profile, don't need cart cards.

### A teacher adds a device

- **From another of their devices.** The new device shows a QR code holding its public key. The old device scans it, vouches for it, and passes it the identity key sealed to that public key. A code scanned off a screen is a channel the server can't touch.
- **With a passkey.** The WebAuthn PRF extension gives the new device a secret that, through HKDF-SHA-256, unwraps the teacher backup key. Synced passkeys (iCloud Keychain, Google Password Manager) follow the teacher to new devices. PRF support still varies in 2026: some password managers and some cross-device sign-ins don't return it. So it's one way in, never the only one.
- **With the personal recovery code,** for a teacher without a school license.

Holding the identity key again, the new device vouches for itself and rejoins each space with an MLS external commit (RFC 9420, section 12.4.3.2), which exists for this. Every member device checks the vouching.

### Getting back in

| What was lost                                    | How they get back in                                                                                                                                                                                                                                                                 |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A student's device or card                       | The teacher prints a new card. The new device joins the student's space and sees all their work. The old device is removed from every space.                                                                                                                                         |
| One of a teacher's devices                       | They remove it from another of their devices, or the admin proposes removing it. Nothing else changes.                                                                                                                                                                               |
| All of a teacher's devices                       | Their passkey, or their personal recovery code, or the school recovery key.                                                                                                                                                                                                          |
| All of that, at a school with a license          | The school recovery key. The admin scans the recovery sheet on their own device, which opens that one teacher's backup key and seals it to the teacher's new device once the two have compared a code in person or by phone. The recovery key is cleared from memory straight after. |
| All of that, without a school                    | The teacher's access can't be recovered. Students still have their own work on their own devices. Sign-up says this plainly.                                                                                                                                                         |
| The school recovery sheet                        | The admin makes a new school recovery key. Each teacher's device re-seals its backup key to it automatically at next sign-in.                                                                                                                                                        |
| A recovery sheet that was copied or photographed | The same, and the old sealed backup keys are deleted. The sheet alone was never enough: it also needs the sealed backup keys, which only the admin's account can fetch.                                                                                                              |

Every use of the school recovery key is shown to the teacher on any device they still have, is announced in every space the teacher's new device rejoins, and is logged for the school (3.8).

### Leaving

- **A student leaves the class.** The teacher removes them: their devices leave every space and the keys change. The student's own work goes with them as an export, if the school allows.
- **An aide or co-teacher leaves.** Removed the same way, from the staff space, the class space and every student's space.
- **A teacher leaves the school.** The admin proposes removing all of the teacher's devices. The admin's key is listed in each group as an external sender (RFC 9420, section 12.1.8.1), so the proposal is valid without the admin being a member, and any member's device commits it the next time it's online. Before leaving, the teacher hands their classes over by adding the new teacher. When that isn't possible (they left suddenly, or are on long leave), the admin uses the school recovery key to add the new teacher, as in "Getting back in" above (decided 23 November 2026). It's announced to the class's spaces and logged, because the school owns the records.
- **A device signs out.** It leaves its spaces, then deletes its keys and copies. A lost device can't be made to delete anything, but removing it stops it reading anything new.

### Deleting

Deleting a record deletes its ciphertext on the server and every wrapping of its key. Year-end deletion deletes the class's spaces: the ciphertext and MLS messages on the server, and each device's copy the next time that device opens MathCanvas. A device that never comes online again keeps its copy until it's wiped, like a paper notebook.

## 7. Threats and what stops them

| #   | Threat                                                                              | What stops it                                                                                                                                                                                                                                                                             | What's left                                                                                                                                         |
| --- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| T1  | The server or database is broken into, or a backup is stolen                        | End-to-end encryption: only ciphertext and metadata are stored                                                                                                                                                                                                                            | The metadata (T17)                                                                                                                                  |
| T2  | The server adds its own device to a space                                           | Every member checks that a new device is vouched for (section 5). Device lists are visible, and every new device is announced                                                                                                                                                             | An admin's key can vouch for a new teacher identity. Every space would see it                                                                       |
| T3  | The server gets between a student and teacher during a code join                    | Cards are immune. For codes, SPAKE2 or a picture check                                                                                                                                                                                                                                    | A question for the reviewer (section 10)                                                                                                            |
| T4  | The server withholds, delays or rolls back changes                                  | MLS epochs and signed, numbered changes reveal gaps. The teacher's device sends back a signed receipt for each submission                                                                                                                                                                 | The server can always refuse service, but it can't hide that it did                                                                                 |
| T5  | The server swaps records, serving Ava's board as Sam's                              | Associated data binds each ciphertext to its record, space and version                                                                                                                                                                                                                    | —                                                                                                                                                   |
| T6  | Altered code is served, from a hacked GitHub or Cloudflare account, CI or the build | Two-factor sign-in on GitHub and Cloudflare; a protected `main` that needs review; reproducible builds; a published hash of every release; Subresource Integrity, so one hash covers every file. Later, signed web apps, such as Isolated Web Apps on managed Chromebooks where available | The biggest known limit, shared by every web app that encrypts. Said plainly to schools                                                             |
| T7  | Crafted content runs code in the page                                               | Section 8: sanitized markup, Trusted Types, no `'unsafe-eval'` in any page that holds keys. MLS state kept in a worker, so keys can't be copied out. The board-file checker is fuzzed                                                                                                     | Code running in the page could still ask the worker to decrypt what's open                                                                          |
| T8  | A malicious dependency                                                              | Exact pinned versions (already the rule) and `npm ci`; every dependency update reviewed; as few dependencies as possible near keys; the Rust side pinned and checked with `cargo audit`                                                                                                   | Review can miss things                                                                                                                              |
| T9  | Someone uses a shared or unlocked device                                            | Signing out wipes keys and copies; the teacher can remove any device; managed Chromebook profiles                                                                                                                                                                                         | Anything on an unlocked, signed-in device is readable, like a notebook                                                                              |
| T10 | A QR card is lost or stolen                                                         | Cards work once, and a reissued card cancels the old one. A stranger's join shows on the teacher's screen, and the real student's card then fails, which prompts the teacher to check                                                                                                     | If the stranger joins first, they see that student's space until the teacher removes them. A lost cart card works until the teacher cancels it      |
| T11 | Malware or a malicious browser extension                                            | Out of scope. Managed devices limit extensions                                                                                                                                                                                                                                            | —                                                                                                                                                   |
| T12 | A classmate reads another student's work or the roster                              | Separate spaces; the roster is staff-only; random IDs, not names, in the class space. Work shown "without names" (4.3) is re-encrypted into the class space by the teacher's device with the name removed                                                                                 | —                                                                                                                                                   |
| T13 | A former member keeps reading                                                       | Removal changes the space's keys, and records get new keys on their next save                                                                                                                                                                                                             | They keep what they could already read                                                                                                              |
| T14 | A teacher's account is taken over                                                   | Passkeys can't be phished; Google or Microsoft sign-in needs multi-factor authentication; and signing in alone gives no keys                                                                                                                                                              | Someone holding the teacher's unlocked device has what the teacher has                                                                              |
| T15 | A rogue or careless admin                                                           | Admins aren't in any space. Using the recovery key is visible and logged, and the sheet is kept offline                                                                                                                                                                                   | An admin who uses the recovery key can read what that teacher could. The school owns the records under FERPA, so that's by design, and never silent |
| T16 | A MathCanvas insider                                                                | As for T1, T2 and T6, plus least-privilege, logged access to production                                                                                                                                                                                                                   | —                                                                                                                                                   |
| T17 | Metadata: who's in a class, when work was sent, sizes, IP addresses                 | Random IDs; timestamps only as precise as needed; ciphertext padded to a few set sizes; IP addresses kept only to block abuse, for days                                                                                                                                                   | The server knows that an anonymous member of a class sent something at a certain time                                                               |
| T18 | Speech recognition and online voices send audio or text to Google or Microsoft      | Outside the encryption, and said so in Settings. On-device voices and recognition preferred where the browser has them                                                                                                                                                                    | As `docs/hosting.md` describes                                                                                                                      |
| T19 | A legal demand for student data                                                     | We can only hand over ciphertext and metadata. The school is told unless the law forbids it, and a yearly transparency report is published                                                                                                                                                | —                                                                                                                                                   |
| T20 | Traffic recorded now to decrypt with a quantum computer later                       | Record keys are AES-256, which quantum computers aren't expected to break. MLS moves to a hybrid post-quantum suite once one is audited in the library                                                                                                                                    | Until then, today's key exchange might be broken in future                                                                                          |
| T21 | Floods of joins and oversized messages                                              | Codes expire, joins are rate-limited, and the server caps the size of messages and member data. OpenMLS's audit accepted a risk from oversized member data, so the cap is ours to enforce                                                                                                 | —                                                                                                                                                   |

## 8. What today's app must change before classes

Today everything stays on the device, so none of this is urgent yet. It must be done before any key lives in the app (Phase 3), and is easiest to do in the new canvas (1.0):

1. **`'unsafe-eval'` in the Content-Security-Policy** (`public/_headers`). Graphs compile typed functions to JavaScript through the Compute Engine (`src/math/functions.ts`), and JSXGraph does the same. A board made to attack that compiler could run code in the page. In 1.0, either evaluate functions without generating code, or generate it only in a worker that holds no keys and has `'unsafe-eval'` in its own policy, so the page's policy can drop it. **Done 27 November 2026** (steps 2 and 3 of `docs/canvas-plan.md`): functions are evaluated without generating code (`src/math/evaluate.ts`), JSXGraph interprets its one internal snippet instead of compiling it, and `'unsafe-eval'` is gone from the policy; `scripts/pages-headers.test.ts` keeps it out and the e2e guard (`e2e/test.ts`) fails on any eval the page tries. What remains: two Excalidraw paths still try and fall back when blocked (pica's WebAssembly check when a picture is added, and font subsetting when copying as SVG, which then embeds whole fonts); the guard allows exactly those two reports until Excalidraw goes in 1.8. The policy has no `'wasm-unsafe-eval'` either; OpenMLS (section 9) will need it in Phase 3, a narrower allowance than `'unsafe-eval'`, to be added then.
2. **Equation markup is set as HTML.** `src/ui/math/EquationView.tsx` and `src/ui/math/equationMarkup.ts` put MathLive's output into the page. It now passes through DOMPurify (pinned; 3.5.2 since 26 December 2026, past two advisories about `SAFE_FOR_TEMPLATES`, which MathCanvas doesn't use) in one function, `sanitizeMathMarkup`, which every path that sets equation markup uses (done 23 November 2026). Its allowlist is exactly what MathLive's static markup uses: `span`, and `svg`, `path`, `line` and `polygon` for stretchy delimiters, arrows and `\enclose`, with only their layout attributes. Links are removed and their content kept, as before. MathLive's own HTML commands are cut down: `\cssId` and `\htmlData` lose their attributes, `\class` keeps only MathLive's own classes, and `\htmlStyle` keeps only the style properties MathLive lays math out with, with no fixed positioning and nothing that loads a file. Tests (`src/ui/math/equationMarkup.test.ts`) cover script tags, event handlers, `javascript:` and `data:` URLs, SVG and MathML tricks, frames, objects, style injection, known mutation-XSS strings and a fast-check property test, and check that ordinary equations render exactly as before. **Trusted Types (1.0, done 27 November 2026; the whole page since 1.8 removed Excalidraw, 28 November 2026).** The page requires Trusted Types where the browser has them: `main.tsx` adds a meta Content-Security-Policy, `require-trusted-types-for 'script'; trusted-types mathcanvas default dompurify`, before anything renders, so a plain string can't reach an HTML or script sink. `src/security/trustedTypes.ts` makes two policies, neither of which makes scripts or script URLs. `mathcanvas`, which `EquationView` and `measureEquation` use, calls `sanitizeMathMarkup` with the strict allowlist above. `default` takes what other code writes without asking, which on the new board is only MathLive's own editor (the math field, its keyboard and menus). By the owner's decision of 27 November 2026 (D3) it uses a second allowlist, `sanitizeEditorMarkup`, in the same DOMPurify instance: exactly the elements the editor was seen to write (`span`, `div`, `aside`, `i`, `ul`, `li`, `br`, and SVG `svg`, `path`, `line`, `polygon`, `symbol`, `use`) and its attributes (its editable field's `contenteditable`, `role`, `inputmode` and the like, named ARIA and `data-` attributes, `id`, `part`, `tabindex`). A `use` may only point into the page (`#id`); there are still no scripts, event handlers, links, forms or frames; classes are MathLive's (`ML__`, `MLK__` and a short list of its keyboard's plain names, none of them the app's); styles have the same limits as equations', plus `visibility` and `display: none`. What the default policy removes is counted (`trustedTypesReport`), and every e2e test on the new board fails if anything was removed, so a MathLive update that writes something new is caught rather than broken silently. Equations keep the strict allowlist: content typed into a field shows in the editor through the wider one, but nothing in it can add an element or attribute outside it. With Excalidraw gone, the whole app requires them; JSXGraph (Interactive graphing) sets no HTML through a sink the policies refuse, as every e2e test checks. For the review (section 11): the second allowlist is the part of this item to check.
3. **GitHub Actions are pinned by full commit** in `.github/workflows/ci.yml`, as GitHub's security hardening guide advises (done 23 November 2026; they were pinned by tag). Keep the Cloudflare token limited to Pages, as it is now.
4. **Board files come from anywhere.** `src/doc/validate.ts` checks imported boards, and is fuzzed with property-based tests (`src/doc/validate.fuzz.test.ts`, fast-check), since shared boards will soon arrive from other people: whatever a file holds, it opens as a clean document or is refused with a readable message (done 23 November 2026). The fuzzing found and fixed two faults: an object whose id was `__proto__` or `constructor` was mishandled, and an unusual value could crash the error message instead of refusing the file.
5. **Local copies aren't encrypted today.** That's fine while all work stays on one trusted device. Once classes exist, local copies of class work are encrypted with the storage key, and signing out deletes them.

## 9. Libraries

### MLS: OpenMLS, compiled to WebAssembly (decided)

| Library           | Language   | Independent audit                                                                                                                                                                                                                            | In the browser                                                         | Verdict                        |
| ----------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------ |
| OpenMLS           | Rust       | Yes. SRLabs, October 2025 to March 2026, paid for by Germany's Sovereign Tech Agency. Eight findings, one rated High. All were fixed in the 0.8 and 0.7 lines except one Low, still in progress when the results were published in May 2026. | Builds for WebAssembly                                                 | **Chosen** (23 November 2026)  |
| mls-rs (AWS Labs) | Rust       | No. Its README says it "has not yet received a full security audit by a 3rd party"                                                                                                                                                           | Builds for WebAssembly; its Web Crypto provider is marked experimental | Second choice, if it's audited |
| ts-mls            | TypeScript | No. Its listing says it "has not undergone a formal security audit"                                                                                                                                                                          | Runs natively                                                          | Not audited                    |

Conditions on using OpenMLS:

- **Version 0.9.0 or later.** It has the audit's fixes and the fix for a later denial-of-service advisory, GHSA-w62v-gv48-63rh.
- **We test the browser build ourselves.** As of 0.8, OpenMLS's own CI builds for WebAssembly but doesn't run its tests there, and the published audit summaries don't say the browser build was covered. Our CI runs OpenMLS's tests on WebAssembly, and our own audit (3.0) covers our wrapper and the WebAssembly build.
- **Crypto provider:** the RustCrypto provider (`openmls_rust_crypto`), which the audit report includes, unless the formally verified libcrux provider builds and passes its tests for WebAssembly.
- **Ciphersuite:** MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519 (0x0001), the one every implementation must support. It's at the same 128-bit level as X25519 itself. Move to a hybrid post-quantum suite (X25519 with ML-KEM) once OpenMLS has one that's been audited.
- **License:** MIT, which fits the AGPL.
- **Size caps** on the server (T21).

### Everything else

| Job                                                                                   | Library                                                                    | Why                                                                                                                  |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| AES-256-GCM, HKDF-SHA-256, HMAC-SHA-256, random numbers, non-extractable storage keys | Web Crypto, built into the browser                                         | Maintained and reviewed by the browser makers, and nothing to ship                                                   |
| HPKE, for the school recovery key                                                     | The HPKE inside OpenMLS's crypto provider, through our WebAssembly wrapper | One cryptographic codebase to audit instead of two. We found no separate audit of it, so it's in our audit's scope   |
| Passkeys                                                                              | WebAuthn, with the PRF extension                                           | Built into browsers                                                                                                  |
| Sanitizing equation markup before it's set as HTML                                    | DOMPurify, pinned, used under Apache-2.0                                   | The standard HTML sanitizer, written and maintained by the security firm Cure53, and already shipped with Excalidraw |
| SPAKE2, if the reviewer chooses it for codes                                          | Only an audited implementation                                             | Otherwise the picture check                                                                                          |

### Dependency advisories

**28 November 2026:** `npm audit --omit=dev` finds nothing. The advisories listed on 23 November 2026 (nanoid 3 and 4, lodash-es and KaTeX) all came through Excalidraw and its Mermaid dialog, and went with Excalidraw in 1.8; the one left (minimatch, a ReDoS in lint only) isn't shipped. The full list of 23 November is in the git history of this file.

## 10. Open questions

**Answered by the owner on 23 November 2026,** and logged in the roadmap's Decisions:

1. **OpenMLS** is the MLS library.
2. **The school recovery key can hand a class over** when its teacher can't, announced to the class's spaces and logged.
3. **Shared iPad carts** use reusable cart cards (section 6).

**For the reviewing cryptographer:**

1. The card join: an HMAC over the device's public keys with the card's secret, and the teacher's fingerprint on the card. Also the cart card, whose secret is reused and whose sign-ins are admitted without the teacher.
2. The code join: SPAKE2 (RFC 9382) with part of the code, as Magic Wormhole does, or a picture check on both screens.
3. Re-wrapping record keys at each epoch with a key from MLS's exporter, or a history-sharing mechanism if MLS gets a standard one.
4. How the vouching is carried: as an MLS credential type, or as a leaf node extension.
5. External commits to rejoin after recovery, and external senders for the admin's removals.
6. The associated-data layout, nonce limits and padding sizes.

## 11. Review

Phase 0 is done when this design has been reviewed. That means:

- [x] The owner has read it and answered the questions above (23 November 2026).
- [ ] An independent cryptographer has reviewed sections 4 to 7 and the questions above, before any code that handles keys is written. SRLabs, which audited OpenMLS, is one option; other firms that review cryptographic designs include NCC Group, Trail of Bits and Cure53.
- [ ] What the review changes is made here and in the roadmap's appendix.

### Getting the review

The email to send for quotes, and what to attach, is ready in [`security-review-request.md`](security-review-request.md).

It's a **design review**: a cryptographer reads this document and answers the questions in section 10. It's not a code audit, since there's no key-handling code yet, so it's far smaller and cheaper than the full audit in 3.0. It's needed before Phase 3's key code is written, not before Phases 1 and 2.

- **Ask two or three for a fixed-price quote,** timeboxed at about 5 to 10 days of a senior cryptographer's time. Send this document, the roadmap's appendix and the questions in section 10. Candidates: SRLabs (who audited OpenMLS), Radically Open Security (a not-for-profit consultancy), Least Authority, NCC Group's cryptography services, Trail of Bits, or an independent applied cryptographer.
- **Rough cost, as of November 2026:** published rates run from about €600 a day for an independent consultant to $20,000 or more per engineer-week at the best-known firms, so a design review might cost from about $5,000 to $50,000. These are estimates from public figures, not quotes. Ask about reduced rates for open-source work; some consultants offer them.
- **Free or funded routes are long shots for MathCanvas, but cost nothing to ask about:** the Open Technology Fund's Security Lab (free audits, but for internet-freedom projects), NLnet's grants (whose grantees can get audits from Radically Open Security, mainly for European projects), and OSTIF (sponsor-funded audits of widely used open-source code).
- **For scale,** the full audit in 3.0 is larger: OSTIF reports an average of $74,000 per audit in one sponsored program.

This is the design, not the audit. If end-to-end encryption is built, an independent audit of it comes before it is used. The first version of classes (section 0) needs none. Review this document every year, and whenever what MathCanvas collects changes.

## Sources

- OpenMLS audit: [results and history](https://blog.phnx.im/openmls-independent-security-audit/) (Phoenix R&D, May 2026); [SRLabs' public report](https://blog.openmls.tech/SRL-OpenMLS_security_assurance_assessment.pdf); [the OpenMLS blog](https://blog.openmls.tech/).
- OpenMLS documentation on WebAssembly builds: [docs.rs, openmls 0.8.0](https://docs.rs/openmls/=0.8.0/).
- mls-rs: [repository and README](https://github.com/awslabs/mls-rs). ts-mls: [package README](https://cdn.jsdelivr.net/npm/ts-mls@1.6.2/README.md).
- RFC 9420 (MLS), RFC 9180 (HPKE), RFC 9382 (SPAKE2), RFC 5869 (HKDF), NIST SP 800-38D (GCM), W3C WebAuthn Level 3 (the PRF extension).
- Review options and costs: [OTF Security Lab](https://guide.opentech.fund/our-labs/red-team-lab), [NLnet's audit support](https://nlnet.nl/NGI0/review/), [OSTIF's audit costs](https://ostif.org/wp-content/uploads/2024/01/Amazon-Web-Services-AWS-Security-Audit-Impact-Report-.pdf), [Defuse on timeboxed audits](https://defuse.ca/software-security-auditing.htm).
- Passkey PRF support in 2026: [Corbado's overview](https://www.corbado.com/blog/passkeys-prf-webauthn) and [credential manager comparison](https://www.corbado.com/blog/webauthn-l3-credential-manager-support).

# NLnet application draft: a free review of MathCanvas's end-to-end encryption

**Status:** draft for the owner, written 13 December 2026. Nothing has been sent. Only the owner can send it.

**Fund:** NLnet's NGI Zero funds (apply at https://nlnet.nl/propose/), which give small grants (from €5,000 to €50,000 for a first project) to open-source projects. Their grantees can also get free security and accessibility help from NLnet's partner organisations, Radically Open Security among them.

**Before sending:**

- [ ] Check https://nlnet.nl for the fund that's open now, its next deadline (calls close every two months) and its current form. The questions below follow the form as it has been; match any it has changed.
- [ ] Check eligibility. NGI Zero is funded by the European Commission. Projects from outside Europe have been funded, but the fund asks how a project serves Europe's internet. The answer below covers this (open source, the GDPR, the EU's accessibility laws), but read it with that in mind.
- [ ] Fill in each `[OWNER: …]` blank. Only the owner knows their details.
- [ ] Decide the amount (section "Requested amount"). The draft asks €[OWNER: amount]; a first request of €25,000 to €40,000 is typical.
- [ ] Read the whole thing as your own words. NLnet reads many applications, so plain and honest beats polished.

---

## Contact

- **Name:** [OWNER: your name]
- **Email:** [OWNER: the address NLnet should write to]
- **Phone:** [OWNER: optional]
- **Organisation:** [OWNER: none yet, or the LLC once formed]
- **Country:** United States

## Proposal name

End-to-end encrypted classrooms for MathCanvas, an accessible math whiteboard

## Website / wiki

- Source: https://github.com/tpayne14/mathcanvas (AGPL-3.0-or-later)
- Try it: https://mathcanvas-ano.pages.dev
- Roadmap for teachers: [OWNER: the teacher page's share link, once shared]

## Abstract: can you explain the whole project and its expected outcome(s)?

MathCanvas is a free, open-source math whiteboard built first for students who find it hard to write, draw or read math: students with motor, writing, vision, reading and attention disabilities. A student can type, speak or draw math and solve equations step by step, with every step checked. They can graph and do geometry without precise drawing, and everything works with a keyboard alone, a screen reader, one or two switches, eye gaze or voice. It runs in the browser and works offline, with all work stored on the device. Today it needs no account.

The next stage is classes: a teacher assigns work, students hand it back, and the teacher gives feedback. That means students' work, and the accommodations they use, leave their device for the first time. For disabled students in particular, what a student needs is sensitive, close to health data. We want the server never to be able to read it.

We have written a full end-to-end design (`docs/security-design.md` in the repository). Each student's work is an MLS group (RFC 9420), using OpenMLS compiled to WebAssembly, shared only with their teachers. New devices are let in only when a teacher's device vouches for them, never on the server's word. Students join with a printed QR card rather than an email or password. A school recovery key restores a teacher's access without letting anyone read students' work. Content is encrypted with AES-256-GCM, and keys are shared with HPKE (RFC 9180). We use only published standards and audited libraries.

What we don't have is an independent review of how those standard pieces are put together: device vouching, recovery and key distribution in a classroom. As a solo, unfunded project we can't pay for one. Until we can, classes will launch with conventional protection (TLS and encryption at rest), where the server can read student work.

This project would:

1. Have the design independently reviewed, and fix what the review finds.
2. Build the end-to-end layer: OpenMLS in the browser, the device vouching, the QR-card join and recovery.
3. Have that code reviewed in turn, so it can replace the conventional design before or soon after the first school pilot.

The outcome is an open-source, end-to-end encrypted classroom that other education tools can learn from or reuse, built for disabled students from the start.

## Have you been involved with projects or organisations relevant to this project before?

[OWNER: your own background, in a few honest sentences: why you started MathCanvas, any teaching, accessibility, or software experience. If it's your first project of this kind, say so plainly.]

MathCanvas itself has been built in the open since November 2026. In that time it has shipped its own accessible drawing canvas, switch scanning, dwell clicking, a big-key math keyboard, step-by-step solving with checks, linked tables and graphs, algebra tiles, and multi-page lessons with locked worksheets. There are about 3,000 unit tests and 480 browser tests, including accessibility checks in every theme. The security work so far: a strict Content-Security-Policy with no `unsafe-eval`, Trusted Types across the whole app, sanitised math markup with property-based tests, fuzzed file import, and GitHub Actions pinned by commit.

## Requested amount

€[OWNER: amount]

## Explain what the requested budget will be used for

[OWNER: check against your own rate and time; these are the tasks, with a rough share of the work.]

1. **Design review fixes** (about 10%): make the changes the independent review asks for, in the design and its threat model. NLnet's partner would do the review itself; it isn't paid from this budget.
2. **The end-to-end layer** (about 50%):
   - OpenMLS compiled to WebAssembly and wrapped for the browser;
   - an encrypted space per student and per class;
   - envelope encryption of boards and submissions;
   - device vouching by a teacher's device;
   - the QR-card join;
   - the school recovery key and teacher recovery;
   - moving existing class data from the conventional design to end-to-end.
3. **Tests and assurance** (about 25%):
   - property-based tests that no request or member crosses its space;
   - interoperability tests against the MLS test vectors;
   - an OWASP ASVS level 3 self-assessment of everything that handles keys;
   - fixes from the code review NLnet's partner would do.
4. **Accessibility of the security steps** (about 15%): joining, adding a device and recovery must work with a screen reader, a switch, eye gaze and voice, and be understandable to a 12-year-old and to a teacher, tested with real users.

Other funding: none. [OWNER: say if this changes.]

## Compare your own project with existing or historical efforts

Most classroom whiteboards and math tools, such as Desmos Classroom, the classroom side of GeoGebra and the commercial whiteboard apps, store students' work where the company can read it, and protect it with encryption in transit and at rest. They meet FERPA and state laws, but the company and anyone who breaks into it can read the work.

End-to-end encryption is now normal for messaging (Signal, WhatsApp, and MLS in newer apps). It is rare for collaborative documents, and we know of no school tool that does it. Students also can't be expected to manage keys or passwords.

MathCanvas would be, as far as we know, the first open-source classroom tool where student work and accommodation settings are end-to-end encrypted between a student and their teachers. It also puts accessibility first: the security steps (joining, recovery) are designed for students who can't type a password or read small print.

We build on, rather than replace, existing work: OpenMLS (audited), the IETF's MLS and HPKE standards, WebAuthn passkeys and the browser's Web Crypto API.

## What are significant technical challenges you expect to solve during the project?

- **Trusting new devices without trusting the server.** Students lose devices and cards, and shared iPad carts are wiped daily. A student's new device must be let in by their teacher's device, using a printed card that carries what the student's device needs to check it's really talking to its teacher. This has to work without the student typing anything.
- **Recovery without a back door.** A school recovery key must restore a teacher's access but never let the school admin read students' work. This is the part we most want reviewed.
- **MLS in the browser.** OpenMLS has to run as WebAssembly under a strict Content-Security-Policy (adding only `wasm-unsafe-eval`). Its state must be kept safely in browser storage, and many students' groups per teacher must perform well on school Chromebooks.
- **Code delivery.** A web app's code comes from its server, so a compromised server could send code that leaks keys. We plan reproducible builds, a published hash of every release and Subresource Integrity, and want the review to say what more is reasonable.
- **Accessibility of security.** Every step must work with a switch, eye gaze, voice and a screen reader, with no timing or precise movement needed.

## Describe the ecosystem of the project, and how you will engage with relevant actors and promote the outcomes

- **Users:** teachers of students with disabilities (special education, inclusive math classrooms), the students themselves, and school IT and privacy staff, who decide what tools a school may use. A teacher-facing roadmap explains every step in plain words.
- **Open source:** MathCanvas is AGPL-3.0-or-later, and the end-to-end layer and its documentation would be published with it. Other education tools could reuse the classroom key design, and we would write it up for them.
- **Standards and libraries:** we report what we learn running OpenMLS in browsers back to the OpenMLS project, and follow the IETF MLS working group's guidance.
- **Europe:** MathCanvas launches in the US but is built to the GDPR and the UK's Age Appropriate Design Code from the start. Its accessibility work follows the EU's Web Accessibility Directive and the European Accessibility Act, so European schools can use it without changes. [OWNER: add any European contacts or plans, if you have them.]

## Attachments

- The security design: `docs/security-design.md` in the repository (link to it on GitHub).
- The roadmap's security appendix: `docs/roadmap.md`, "Appendix: security and privacy design".

## Use of generative AI

NLnet's form asks whether generative AI was used in the proposal or the project. [OWNER: answer honestly. This draft was written with Claude, an AI assistant, and much of MathCanvas's code is written with AI coding assistants under your direction. Say so, and say how you review the work.]

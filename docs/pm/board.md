# Project board

Kept by the project manager, as [its playbook](playbook.md) says. Any session that takes on work claims it under "In progress" first, so two sessions don't do the same thing.

**Last updated:** 23 November 2026.

---

## Waiting on the owner

Decisions and blockers only the owner can clear. Each says what it holds up.

### D1. Start the new canvas (1.0) before the prototype has been tested?

- **The question:** the roadmap puts the new UI (Phase 1) after the prototype tests (0.3), because a prototype is cheaper to change than code. But 1.0, the canvas underneath the UI (pan and zoom, pen, shapes, selection, equations and graphs as SVG objects), is unlikely to change with what teachers say. May the project manager start it now?
- **Options:**
  1. **Start 1.0 now, and hold the rest of Phase 1 (1.1 to 1.7) until the tests.** _Recommended:_ development keeps moving, and nothing is built that the tests are likely to change.
  2. Wait for the tests before any Phase 1 code.
  3. Start all of Phase 1 now.
- **Holds up:** nothing yet. About one to two weeks of Phase 0 work is queued below; once it's done, this decides whether development continues.
- **Asked:** 23 November 2026. **Notified:** 23 November 2026, in the setup session's summary.

### Not holding anything up yet

The owner's own items, from the roadmap. They're listed so nothing is forgotten; the project manager won't send notifications about them until they hold up work.

- **The cryptographer's review of the security design (0.1):** needed before any code that handles keys (Phase 3). The email asking two or three reviewers for a fixed-price quote, who to ask and what to attach are ready in [`security-review-request.md`](../security-review-request.md), for the owner to send when they choose.
- **Testing the prototype with teachers and students (0.3):** needed to finish Phase 0, and before Phase 1's UI. The project manager is writing a session plan (below).
- **The final name:** before the teacher page is shared widely.
- **The free tier's limits:** before Phase 3.

---

## In progress

- **0.3: A session plan for testing the prototype.** Claimed 23 November 2026 by the project manager ([session](https://claude.ai/code/session_013MW9u524CJwTrqR6phEqjQ)).

---

## Up next

In order. Each step leaves the branch working.

1. **0.3: A session plan for testing the prototype.** Tasks to read to teachers and students, what to watch for, and consent and privacy, adapted from [`user-testing.md`](../user-testing.md) for [the prototype](https://claude.ai/artifact/GGC7wwHPSYTxHm3QDhzZ3D). For the owner to run.
2. **0.2: Base components, part 1: button, toggle button and tool button,** in `src/ui/base/`, as section 9 of [`design-system.md`](../design-system.md) says: tokens only, at least `--mc-size-target`, words with an icon only if it helps, `aria-pressed` for toggles. Each with unit tests and an axe check. Not used by the current UI yet.
3. **0.2: Base components, part 2:** segmented control and switch.
4. **0.2: Base components, part 3:** field and menu.
5. **0.2: Base components, part 4:** dialog and drawer (focus moves in, is kept there, and returns when it closes).
6. **0.1, section 8.3: Pin the GitHub Actions by full commit** in `.github/workflows/ci.yml`.
7. **0.1, section 8.4: Fuzz the board-file checks** in `src/doc/validate.ts` with property-based tests.
8. **0.4: Plan the move to Yjs.** A short design: how the document and the command log map onto Yjs, undo, saving through IndexedDB, and opening boards saved by today's app. Then build it in steps.

---

## Done

Latest first. Keep the last 15; the git history has the rest.

- **23 November 2026:** 0.1: the request for the cryptographer's review is written ([`security-review-request.md`](../security-review-request.md)): who to ask, what to attach and the email; linked from the design and the roadmap.
- **23 November 2026:** The project manager is set up: this board, [its playbook](playbook.md), and a check-in every hour.

# Notes for Claude Code

## Work on the `redesign` branch

Every Claude session works on the shared `redesign` branch. This is the owner's standing instruction, decided on 23 November 2026 and kept after Phase 1 was merged into `main` (9 December 2026), until the owner says otherwise, and it replaces the per-session `claude/…` branch a session is told to use:

- **Start from it:** `git fetch origin redesign && git checkout -B redesign origin/redesign`.
- **Commit and push there:** `git push origin redesign`. This is standing permission to push to it.
- **If a push is rejected** because another session pushed first: `git fetch origin redesign && git merge --no-edit origin/redesign`, then push again. Never force-push `redesign` or rewrite its history.
- **`main` stays the test link** for students and teachers. Work reaches it only through a pull request from `redesign`, when the owner asks for one.

## The project manager and its board

The hourly project manager check-ins stopped on 13 December 2026 (the owner's decision). Since 22 December 2026 an Opus session plans and Sonnet subagents build (simple tasks go straight to a subagent; for complex ones Opus writes a full plan and hands it over). They follow `docs/pm/sonnet-handoff.md` and `docs/pm/playbook.md`, and ask the owner only for decisions and about blockers. The board, `docs/pm/board.md`, says what's in progress, what's next and what's waiting on the owner. Phase 3's steps, and how another session or account picks up unfinished work, are in `docs/pm/phase3-handoff.md`: read it before any Phase 3 work and keep its section 1 true.

Every session, not only the project manager, reads the board before starting work, claims what it takes on under "In progress" (with the date and its session link) and pushes that first, and moves it to "Done" when finished. Don't take work another session claimed in the last 6 hours. If the owner answers a question on the board, record the answer as the playbook says.

## Keep the roadmap current

`docs/roadmap.md` is MathCanvas's roadmap. It has two companions, and all three are updated with every development:

- `docs/roadmap-teachers.html`: the roadmap in plain words for teachers, published at https://claude.ai/artifact/UJRHxAXYuovsUPzeN93r8L
- `docs/prototype/ui-prototype.html`: the clickable prototype of the Phase 1 design, published at https://claude.ai/artifact/GGC7wwHPSYTxHm3QDhzZ3D

When a change starts, finishes, changes or moves a roadmap item, in the same change:

1. Update the item's status in `docs/roadmap.md` (Done, In progress, Next or Planned) and its "Last updated" date.
2. Update the teacher page to match: the phase and item statuses, the number line's "We are here", "What MathCanvas can do today" when something lands in the app, and both "Last updated" dates on it.
3. Republish the teacher page to the same link (the Artifact tool, with that URL), so teachers always see the current version.
4. If the change affects the new design, update the prototype too and republish it to its link.

Both HTML files are fragments: the Artifact host adds the doctype, `<html>` and `<body>`. To open one locally, wrap it in a page first.

## Decisions

The owner's decisions are logged in the Decisions section of `docs/roadmap.md` (our own canvas, motor and writing needs first, AGPL, Yjs, Cloudflare, US-only but built to the strictest rules, and more). Build to them, and ask before reopening one. Log new decisions there.

## Design

UI work follows the design system: the rules in `docs/design-system.md` and the values in `src/design/tokens.css` (targets at least 44 px and 8 px apart, color never the only cue, nothing under 14 px). Use the tokens, not literal colors or sizes. When a value changes, change the prototype's to match: `src/design/tokens.test.ts` checks contrast in every theme and that the prototype's colors match.

Every new tool, mode or editor adds its key hint to `src/ui/hints.ts` in the same change (the top-center line that says how to use it); `src/ui/hints.test.ts` fails without one.

## Security and privacy

Anything that touches accounts, classes or student data follows the decided design in the appendix of `docs/roadmap.md`: end-to-end encryption, a display name as the only thing that identifies a student (their class work, supports and goals are stored too), standards and audited libraries only, never home-made cryptography. The full design, with the threat model, keys and recovery, is `docs/security-design.md`. Keep it current when that design changes. Until the end-to-end design has been independently reviewed (section 11), Phase 3 is built to the simpler design in its section 0 (the owner's decision, 13 December 2026: TLS, encryption at rest, server-enforced access rules, no cryptography of our own), and no code that handles end-to-end keys is written.

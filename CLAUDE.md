# Notes for Claude Code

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

## Security and privacy

Anything that touches accounts, classes or student data follows the decided design in the appendix of `docs/roadmap.md`: end-to-end encryption, a display name as the only thing stored about a student, standards and audited libraries only, never home-made cryptography. The full design, with the threat model, keys and recovery, is `docs/security-design.md`. Keep it current when that design changes, and don't write code that handles keys until its review (section 11) is done.

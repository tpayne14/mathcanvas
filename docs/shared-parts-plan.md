# Shared parts: retire the old Button and size token, finish the modes' loose ends

**Written:** 9 December 2026, at the owner's request. Step 8, the last, of the order in [`interface-inventory.md`](interface-inventory.md) (section 6, "Pieces to retire").

**Starting point (origin/redesign, 1def465):** dialogs, drawers, board items and the four modes are in Direction C. Left: the old `src/ui/Button.tsx` (13 files), the old `--mc-target` token (11 files), and the modes plan's unchecked items.

**Done when:**

- `src/ui/Button.tsx` is deleted; `--mc-target` is gone from `tokens.css`, `tokens.test.ts` and every component.
- No component uses the old field look (`rounded-md border-2 border-border`).
- The modes are checked on a phone and with Accessible sizes, against the design canvas.
- `solving.spec.ts:55` passes every time.
- Unit and e2e tests pass in Chromium, and CI passes WebKit.

**Designs:** design canvas https://claude.ai/artifact/EmqLxKwq9AmfMbt83Ucsa8 (pages Shared parts, Drawers, Modes); design system https://claude.ai/artifact/S6oaoFJ95YN4tFkux6msfg.

**Ground rules:** work on `redesign` only; restyle and clean-up, no behaviour change; keep test ids and accessible names; tokens only, nothing under 14 px, targets at `--mc-size-target`. Run `npm test`, `npx tsc --noEmit` and lint after each step; e2e with `PW_CHROMIUM=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome npx playwright test --project=chromium --trace off`; WebKit in CI.

## Steps

1. **Move the 13 files to the base Button.** Mapping: default → `Button`; primary → `variant="primary"` (Done in a bar: `size="key"`); danger → `variant="danger"`; ghost → `variant="quiet"`; tool → `ToggleButton`; icon/iconOnly → same props (aria-label, Tooltip if it had a title). Base `Button` uses `aria-disabled`, not `disabled`: fix any spec relying on Tab skipping it, and say so below. Delete `src/ui/Button.tsx`. Check by eye against DetailsShape / DetailsGraph.
2. **One field look; retire `--mc-target`.** Use the shared input class from `src/ui/fields.tsx` for the 11 hand-made inputs; replace `(--mc-target)` with `(--mc-size-target)`; remove the token from `tokens.css`, `tokens.test.ts`, prototype and design-system docs; give the range inputs the design system's slider look.
3. **The modes' loose ends.** Fix the flaky `solving.spec.ts:55` (cause, not retry); screenshot the four modes at 390×844 and at 1440×900 with Accessible sizes, light and dark, and fix what's wrong; fix the skip-link test (`keyboard.spec.ts:107`) by fixing the app.

## Verification

- No imports of the old Button; `--mc-target` and `border-2 border-border` greps find nothing.
- `npm test`, `tsc`, lint pass; full Chromium e2e passes, `solving.spec.ts --repeat-each=30` passes; CI WebKit passes.
- Screenshots compared with the canvas.
- Board claim moved to Done; inventory section 6 says everything is retired.

## Progress

- 9 December 2026: plan saved, claimed on the board. Nothing built yet.

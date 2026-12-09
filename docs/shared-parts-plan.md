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

- 9 December 2026: plan saved, claimed on the board.
- **Step 1 done.** The 13 files use the base `Button` / `ToggleButton`; `src/ui/Button.tsx` is deleted. Icon-only buttons keep their names as `aria-label`, with a tooltip where they had a `title`. Spec change: `GraphSound.test.tsx` checks `aria-disabled="true"` instead of `toBeDisabled()`.
- **Step 2 done.** `FIELD_LOOK` and `FIELD_SIZE` in `fields.tsx` replace every `rounded-md border-2 border-border` input; `--mc-target` is gone (css, test, components); the range inputs share a `.mc-range` slider look in `index.css` (there was no shared slider component or spec, so it is new, from tokens).
- **Step 3 done.**
  - `solving.spec.ts:55`: the cause was the test, twice. Its `lines` locator used `hasNot: solve-new-line`, which looks only inside an item, so the Next line itself was counted and the count passed only when it ran before the line landed (the check runs a frame after Enter). The locator now excludes it, counts are corrected, and `tryLine` waits for the boxes to empty. A real race too: after Take back or a checked line, `focusField` kept taking focus for half a second, so opening More right away got its menu closed; Solving now passes `focusField` a `done` that is true once focus is in a menu. (A first fix, stopping `focusField` on any press, broke `math.spec.ts:851`, a double-click that types into a new field, so it was reverted.) 175 of 175 runs pass at 25 repeats.
  - Skip-link test (`keyboard.spec.ts:107`): passes (10 of 10 and in the full run); it no longer fails in the e2e build, so I made no change for it. I did not find what had caused it.
  - Phone (390×844) and Accessible-sizes (1440×900) screenshots, light and dark, of Solving, the Functions panel, Interactive graphing and Geometry: nothing overlaps, the dock scrolls sideways on a phone, names show under the dock's icons with Accessible sizes. One fix: Solving's bar ran off the right edge on a phone when the equation was near it; the card is now kept on screen (`SolveSteps.tsx`).

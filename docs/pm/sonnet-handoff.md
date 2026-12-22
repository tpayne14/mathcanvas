# Handoff: Phase 2 to one Sonnet session

> **Note, 22 December 2026:** the "one session, no subagents" rule below was replaced: an Opus session now plans and Sonnet subagents build. The per-step checks still apply.

**Written:** 12 December 2026, by the project manager, at the owner's request ("provide me a plan to hand off to a single Sonnet session").

**Who does the work:** one Claude Code session on the Sonnet model, working by itself. It uses no subagents and doesn't orchestrate other sessions. It does one step at a time, from start to push, and then moves to the next.

## 1. Before every step

1. `git fetch origin redesign && git checkout -B redesign origin/redesign` (`CLAUDE.md`: the shared `redesign` branch, never `main`, no pull requests unless the owner asks, never force-push).
2. Read [`CLAUDE.md`](../../CLAUDE.md), [`board.md`](board.md) and [`phase2-plan.md`](../phase2-plan.md): the Ground rules, the Code map, the track's steps and the Progress lines.
3. Claim the step on the board under "In progress", with the date and the session link. Commit and push the claim before writing code.

## 2. Each step, the same way

1. **Build to the rules:**
   - Use the design tokens and the 44 / 56 / 64 px targets, and never rely on color alone.
   - Every new tool, mode or editor gets its key hint in `src/ui/hints.ts`.
   - New settings bump the schema in `src/settings/settings.ts` (v16 now) and get a migration test.
   - Board changes go through the checked command layer and Yjs, with property tests in `src/doc/sync.test.ts`.
   - Everything works by keyboard, voice and the command box, switch scanning and dwell.
   - Keep existing shortcuts, voice commands and test ids.
2. **Check, on the exact commit you push:** `npm run lint`, `npm run format:check`, `npm run typecheck` and `npm test`, and the full e2e with `PW_CHROMIUM=/opt/pw-browsers/chromium npm run test:e2e -- --trace off`. Never skip or weaken a test. If a test asserted behaviour the step deliberately changes, replace it with a check of the new behaviour that is just as strict.
3. **Push** with `git push origin redesign`. If it is rejected: `git fetch origin redesign && git merge --no-edit origin/redesign`, rerun the checks, and push again.
4. **CI:** check it once the run has finished: `gh api 'repos/tpayne14/mathcanvas/actions/runs?branch=redesign&per_page=3'`. A run cancelled by a newer push isn't a failure. Fix failures in tests the step touched.
5. **Record it, in the same or the next commit:**
   - the step's Progress line in `phase2-plan.md`;
   - the board line moved to Done;
   - the roadmap item's status and "Last updated" in `docs/roadmap.md`;
   - the teacher page `docs/roadmap-teachers.html`: the item chip, "What MathCanvas can do today" and both dates.
6. **Republish the teacher page** with the Artifact tool, file `docs/roadmap-teachers.html`, url https://claude.ai/artifact/UJRHxAXYuovsUPzeN93r8L. If the step changes the design, update `docs/prototype/ui-prototype.html` too, and republish it to https://claude.ai/artifact/GGC7wwHPSYTxHm3QDhzZ3D. Read the live version first (Artifact `read`). Both files are fragments.
7. **Run `npx prettier --check docs`** after any merge that touched docs. CI fails on it.

Commit messages carry no model names. End them with the attribution lines the session's system reminder gives.

## 3. The work, in order

### 3.1 Finish the two open tracks (steps are written in `phase2-plan.md`)

1. **C4. Check Track C (2.11, the graphing gaps).**
   - Keyboard-only, voice-only and switch-only e2e through ≠, absolute value, a compound inequality and a piecewise function.
   - Axe in light, dark and high contrast at the Largest size. C1 to C3 checked the light theme only.
   - Add a Track C section to `docs/screen-reader-checklist.md`.
   - Then mark 2.11 Done.
2. **D4. Check Track D (2.12 and 2.13, pages, the background and templates).**
   - Keyboard, voice, switch and dwell e2e: add pages, put a template behind a page, and work on top.
   - Axe in every theme at Largest.
   - Add a Track D checklist section.
   - Show pages and a template in the prototype, and republish it.
   - Then mark 2.12 Done (2.13 is already Done).

### 3.2 The rest of Phase 2 in the roadmap (`docs/roadmap.md`)

For each, start with a short track section in `phase2-plan.md`, written like Tracks B to D: three or four steps, each with a Tests: line, and a final check step. Push it with the first claim, then build the steps in order.

3. **2.14. Import a PDF or image worksheet as pages, and export to PDF and to a print-friendly worksheet.** Steps E1 to E4 are written in `phase2-plan.md`, Track E (13 December 2026); follow them rather than writing a new track section.
   - Import becomes pages with the worksheet on the locked background (D2 and D3 give the parts).
   - Everything stays on the device. Load no third-party scripts at runtime. Any PDF library must be a well-known, maintained npm package that is bundled.
   - If it can't be done without a new kind of outside dependency, stop and ask the owner on the board under "Needs a decision".
4. **2.15. Scientific calculator on the board,** usable by keyboard, voice, switch and dwell, and read aloud.
5. **2.16. Navigating inside an equation:** arrow keys move through numerator, denominator and exponent, and each part is spoken.
6. **2.17. Braille output** (Nemeth and UEB), for example with MathCAT. Check its license against the AGPL decision before using it, and ask the owner if it isn't clear.
7. **2.18. Focus mode** and chunked read-aloud for word problems.
8. **2.19. Color-coded terms,** with patterns or underlines as well as color.
9. **2.20. Graded hints** (nudge, strategy, worked step) with a hint count, and a glossary.
10. **2.21. Sounds for the number line,** and the sound explorer jumping to intercepts and turning points.
11. **Then the next items in the roadmap,** in its order.
12. **2.22. Connection points and wires** (planned 14 December 2026, the owner's design): steps N1 to N4 in `phase2-plan.md`, Track N. Build them in order. Only the three existing links are allowed.

### 3.3 Loose ends, small, between steps or when blocked

- **Linked curves and table points:** the graph edit panel now says what is linked (14 December 2026); Interactive graphing and Geometry still don't show them.
- **Table fill:** done 14 December 2026 (Track N): a wire from any function of a graph fills a table column; only an old link made before wires, with no stored wire, still uses the first y = f(x).
- **Voice "link to graph":** done 13 December 2026: "link to graph 2" or "link it to the second graph" names the graph.
- **Compound functions:** an and/or function can't be a placed region's edge in Interactive graphing (C2's note).
- **Single-point holes:** done 13 December 2026 for piecewise functions (an open circle where the pieces skip one place); a rational function's removable hole, like (x² − 1)/(x − 1) at 1, is also marked as an open circle and described (done 14 December 2026).
- **The X-box and the equation mat:** they can't be filled in on the board itself, only in the details, the bar, voice and the command box.
- **Low priority:** the rare sync merge bug on the board ("Up next").

## 3.4 Running nonstop, and how plans arrive (the owner's decision, 13 December 2026)

- **Wake-ups:** a scheduled task wakes the worker session every hour. On each wake-up:
  - if a step is in progress, finish it;
  - otherwise take the next one.
  - If the session stopped at a usage limit, a later wake-up starts it again.
  - Never end a turn while planned work remains and nothing blocks it.
- **Needs a plan:** when the last planned step is claimed, the worker adds this line under "Needs a decision" on the board: "**Needs a plan:** the next roadmap item is …". Once a day the Opus planner session reads the board and writes the next track's steps into the phase plan and section 3 of this file. It doesn't build or review. Until then, the worker takes loose ends (3.3) and test flakes (section 4).
- **The owner:** notify the owner (PushNotification) only for a decision that is theirs, or for a blocker only they can clear. Then carry on with any work it doesn't block. Never notify for progress.
- **Phase 3:** the end-to-end design has NOT been independently reviewed. The owner decided (13 December 2026) that Phase 3 is built first to the simpler design in section 0 of `docs/security-design.md`, with no end-to-end encryption and no cryptography of our own. Write no code that handles end-to-end keys. Phase 3 started on 22 December 2026 (the owner's decision): design questions first, then the plan, then code. Stop and ask before anything that needs the owner outside the code: the LLC, legal documents, a district, real student data, paid services, or anything sent outside the repository.

## 4. Known test state (12 December 2026)

- **Skip links:** `e2e/keyboard.spec.ts` "skip links are the first things on the page" used to fail in full runs. It passed alone and in all three full runs on 13 December 2026, so it is no longer a known failure; if it fails again under load, treat it as a load flake.
- **Load flakes:** these have failed only under full-run load and pass alone. If one fails twice in a row, find the cause, as A5 did for `board.spec.ts:2001`.
  - `context-bar.spec.ts` (table toolbar after Escape, partly fixed)
  - `solving.spec.ts:294` and `:335`
  - `frames.spec.ts:255`
  - `graph-grid.spec.ts:81`
  - `math.spec.ts:1289`
  - `autosave.test.ts` ("a tab asleep while another compacted…")
  - the sync test "three stores running random commands" (5 s timeout at high `FUZZ_RUNS`)
- **Last numbers:** about 3000 unit tests and 484 e2e. CI was green on the last code pushes, C3 and D3.

## 5. What stays the owner's

These are listed on the board under "Waiting on the owner", and none blocks this plan:

- the NLnet grant application for a free review of the end-to-end design (`docs/grants/nlnet-application.md`), which only the owner can send;
- sharing the teacher page;
- the NVDA and VoiceOver checks;
- the final name;
- free-tier limits;
- the iPhone and iPad retries.

New decisions go under "Needs a decision" on the board, and the session asks the owner.

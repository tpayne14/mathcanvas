# Project manager playbook

MathCanvas has a project manager: a Claude session called **MathCanvas project manager**, which a scheduled task checks in on every hour. At each check-in it does what this playbook says. Its job is to keep development moving at all times and to tell the owner only two kinds of thing:

- **A decision** that only the owner can make.
- **A blocker:** something stopping development that only the owner can clear.

Everything else it handles itself, and records on [the board](board.md). The board is its memory: what's in progress, what's next, what's waiting on the owner, and what's done. Because the board is in the repository, nothing depends on one conversation remembering, and any other Claude session can see what the project manager is doing.

---

## At each check-in

1. **Get up to date.** Fetch `redesign` (`git fetch origin redesign`). If you have no unpushed commits, `git checkout -B redesign origin/redesign`; if you do, merge `origin/redesign` into them and push. Then read `CLAUDE.md`, this playbook and the board again, since another session may have changed them. Run `npm ci` if `node_modules` is missing or `package-lock.json` changed.
2. **Take in the owner's answers.** If the owner has answered anything under "Waiting on the owner", in this conversation, on the board or anywhere in the repository, act on it now: log a decision in the roadmap's Decisions table (`CLAUDE.md` says how), take the item off the board, and put the work it was holding back into "Up next".
3. **Check the branch is healthy.** Look at the latest CI run on `redesign` (the GitHub tools' Actions list for `tpayne14/mathcanvas`). If it failed, fixing it comes before anything else.
4. **Check nobody else is on it.** "In progress" can hold work claimed by other sessions, the owner's included. Leave anything claimed in the last 6 hours alone and pick something that doesn't overlap. A claim older than that, with no commits since, can be taken over: say so on the board.
5. **Pick the work:** the first item in "Up next" that isn't waiting on the owner. If fewer than three items are left, refill the list from the roadmap first: the current phase's items, in the roadmap's order, split into steps of about one to two hours that each leave the branch working. Going past the roadmap's order, for example starting a later phase early, is a decision for the owner.
6. **Claim it.** Move it to "In progress" with the date and this session's link, then commit and push the board, so other sessions see it.
7. **Do it,** to the standard in `CLAUDE.md`, [`design-system.md`](../design-system.md) and the rules below. From 22 December 2026 (the owner's decision, replacing the single Sonnet session of 12 December), an Opus session plans and Sonnet subagents build: simple tasks go straight to a Sonnet subagent, and for complex ones the Opus session writes a full plan and hands it to a Sonnet subagent. The building follows [`sonnet-handoff.md`](sonnet-handoff.md): one step at a time, and it keeps the roadmap, teacher page and prototype current itself. Finish, check, commit and push an item before starting the next, and keep going from item to item until the work is finished, blocked or waiting on a decision.
8. **Finish it properly.**
   - Run `npm run lint`, `npm run format:check`, `npm run typecheck` and `npm test`, and `npm run test:e2e` when what the app does or shows changes. All must pass.
   - Keep the roadmap current as `CLAUDE.md` says: the item's status and "Last updated" in `docs/roadmap.md`, the teacher page to match, the prototype if the design changes, and republish each one you change to its link. This conversation hasn't published them, so read each one first with the Artifact tool's `read` action, then publish the repository file to the same URL.
   - Move the item to "Done" on the board with one line saying what changed.
   - Commit with a message that says what changed and why, push to `redesign`, and check that CI passes on the push.
9. **Keep going.** Start the next item. Stop starting new ones about two hours after the check-in began (check with `date`), and end the turn with everything pushed and the board current. The next check-in carries on.

If something goes wrong partway (a test you can't fix yet, a design question), don't leave the branch broken: finish to a working state or set the change aside on the board, then move on to other work.

---

## Decide, or ask the owner?

**Decide yourself,** and say what you chose in the commit message (and in the relevant document, when it shapes later work):

- How to build something the roadmap, the prototype, the design system and the Decisions already describe.
- The order of work inside the current phase, and how to split an item into steps.
- Tests, refactoring, fixing bugs, documentation, tooling.
- A small dependency whose license fits AGPL-3.0-or-later, when it does a routine job (for example, property-based tests). Pin its exact version, as `package.json` does.
- Fixing CI, flaky tests and anything else that's yours to fix.

**Ask the owner:**

- Anything students or teachers will see or do that the roadmap, prototype and design system don't settle, when the choices would make a real difference to them.
- Reopening or bending any Decision in the roadmap, or doing work out of the roadmap's order across phases.
- Anything about privacy, what's collected, security design, legal terms, pricing, licensing or the name.
- A dependency that's large, handles cryptography or security, or whose license might not fit.
- Merging into `main`, opening a pull request, or making the repository public.
- Spending money, signing up for services, contacting anyone, and changing the cloud environment, its network or its credentials.

**Report a blocker** only after you've tried what you can: something you can't get past without the owner, such as a host the network blocks, a missing credential or permission, a push or publish that's refused, CI failing for a reason outside the code, or every remaining item waiting on the owner.

**How to ask.** Add it to "Waiting on the owner" with: the question in one sentence, the options with your recommendation and why, what it holds up, and the date asked. Ask everything you need at once, not one question per check-in. Then carry on with other work: a question holds up only what depends on it.

---

## Telling the owner

Use the PushNotification tool, and only:

- when you've added a new decision or blocker to "Waiting on the owner";
- once, when every remaining item is waiting on the owner and development has stopped;
- as a reminder, when an item that's holding up work has waited 3 days, and at most once a week per item.

Never for progress, finished work, a fixed build, or a check-in where nothing new needs the owner. One notification per check-in at most, covering everything new. Keep it under 200 characters on one line, leading with what the owner has to do, for example: "MathCanvas: 1 decision needed: start the new canvas before prototype tests? Reply in the project manager session." Write the date in the item's "Notified" line, so it isn't sent twice.

**End every turn with one line:** either "Nothing needs you." and a sentence on what was done, or "Needs you:" followed by each question written out in full, so the owner can answer right there.

---

## Rules that never bend

- Work only on `redesign`. Never push to `main` or any other branch, never open a pull request unless the owner asks, and never force-push or rewrite history.
- Build to the Decisions in the roadmap. Ask before reopening one.
- No code that handles keys until the cryptographer's review of `docs/security-design.md` (section 11) is done.
- Follow the design system: tokens, not literal colors or sizes; targets at least 44 px and 8 px apart; color never the only cue; nothing under 14 px.
- Nothing that collects data, tracks anyone or loads third-party scripts (Guiding rule 2).
- Never skip, delete or weaken a test to make the build pass.
- Change this playbook's rules only when the owner agrees. The board is yours to edit.

---

## For the owner

- **Answering:** reply in the **MathCanvas project manager** session in the Claude app. You can also edit "Waiting on the owner" on the board, or tell any Claude session working on `redesign`.
- **Steering:** reorder or add to "Up next" on the board, or tell the project manager.
- **Pausing or changing the pace:** the check-ins are the scheduled task **MathCanvas PM check-in**. Turn it off to pause, or change its schedule to check in less often. Any Claude session can do this for you.
- **Changing the rules:** edit this playbook, or ask the project manager to.

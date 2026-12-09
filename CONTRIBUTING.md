# Contributing to MathCanvas

MathCanvas is a free math whiteboard for students, built first for students who find writing or fine movement hard. Thank you for wanting to help. This page says how, and what you agree to when you do.

## What you agree to

MathCanvas is free software under the **GNU Affero General Public License, version 3 or (at your option) any later version** ([LICENSE](LICENSE)). So:

- **Your Contribution is licensed to everyone under the AGPL-3.0-or-later**, like the rest of the code.
- **You also sign the [Contributor License Agreement](CLA.md) (CLA).** You keep your copyright. The CLA lets the owner keep MathCanvas open under the AGPL and, if it ever has to, move it to a newer license or fix a license problem, which it can't do without every contributor's say-so otherwise. It promises that your code stays available as open source.

Read [CLA.md](CLA.md) before you sign. It is short and in plain words. If your employer or school could own what you write, get their written OK first (CLA section 4).

## Signing

Once, in your first pull request:

1. Add one line at the end of [`.github/cla/signatures.txt`](.github/cla/signatures.txt):

   ```
   your-github-username | Your Name | YYYY-MM-DD | CLA v1.0
   ```

2. That line is public and permanent, since it is in Git's history. Use the name you want credited.
3. The **CLA** check on your pull request turns green when everyone who wrote a commit in it has signed (or is the owner or a bot). If a commit's email isn't linked to your GitHub account, it can't be checked: link the email in GitHub's settings.

If the CLA changes, the version number changes and everyone signs the new one in their next pull request.

## Before you start

- **Look first.** Read the [roadmap](docs/roadmap.md) (what's planned, and the owner's Decisions: build to them, and ask before reopening one) and the [README](README.md). Open an issue to talk about a big change before you write it.
- **Never put student data in an issue, pull request or test.** No names, work, recordings, photos or classes, real or made up to look real. Use participant codes (P1, P2…) like [docs/user-testing.md](docs/user-testing.md). MathCanvas stores a display name and nothing else about a student; code that touches accounts, classes or student data follows [docs/security-design.md](docs/security-design.md), and nothing that handles keys is accepted until that design's review is done.
- **Report a security problem privately**, not in an issue: see [SECURITY.md](SECURITY.md).

## Making a change

```bash
npm ci
npm run dev       # the app
npm test          # unit tests
npm run check     # lint, format, types, unit tests and end-to-end tests: what CI runs
```

- Branch from `main` and open a pull request into `main`. (The owner's own work happens on a `redesign` branch until the redesign is finished; ask before basing yours on it.)
- **Keep to the design system.** UI work follows [docs/design-system.md](docs/design-system.md) and the values in `src/design/tokens.css`: tokens, not literal colors or sizes, targets at least 44 px and 8 px apart, nothing under 14 px, color never the only cue.
- **Every new tool, mode or editor adds its key hint** to `src/ui/hints.ts` (a test fails without one).
- **Accessibility is not optional.** Everything works by keyboard, has an accessible name, and passes the axe scan in the e2e tests.
- **Write tests** with the change, and keep `npm run check` green. Format with `npm run format`.
- **No copied code.** Don't paste code you didn't write unless its license can be combined with the AGPL, and say where it came from in the pull request. Don't add a dependency without saying why: every one is checked for its license (README, "License").
- **Say if an AI tool helped.** You're responsible for what you submit, as in CLA section 4.
- Keep a change small and about one thing. Explain what it does and why in the pull request.

## How it's decided

The owner reviews pull requests and decides what goes in. A "no" isn't a judgment of you: the roadmap's order and the Decisions come first, and the project is built to serve a particular group of students.

## Behavior

Be kind and patient. MathCanvas is for children and for the teachers who help them. Harassment and hostile behavior aren't tolerated, and the owner may remove comments, close discussions or block people who don't follow this.

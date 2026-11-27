# Hosting the test link

MathCanvas is a static site: a folder of HTML, JavaScript, CSS and fonts with no server code. It's hosted on **Cloudflare Pages** and deployed by GitHub Actions (`.github/workflows/ci.yml`) after every check passes: lint, types, unit tests, and the end-to-end and axe suites.

| Branch       | Link                                             | Use                                             |
| ------------ | ------------------------------------------------ | ----------------------------------------------- |
| `main`       | https://mathcanvas-ano.pages.dev                 | The test link for students and teachers         |
| other branch | `https://<branch-name>.mathcanvas-ano.pages.dev` | Preview a change before it's merged into `main` |

The Pages project is called `mathcanvas`, but that name was taken on pages.dev, so Cloudflare added `-ano`. Each deploy's summary on GitHub shows its link. Anyone with a link can open it; search engines are told not to list it.

## One-time setup

The repository owner does this once. It takes about 10 minutes. (Done for this repository on 12 November 2026.)

1. **Cloudflare account.** Sign up for the free plan at https://dash.cloudflare.com/sign-up.
2. **Account ID.** Copy your account ID from the dashboard. Cloudflare's guide: https://developers.cloudflare.com/fundamentals/account/find-account-and-zone-ids/
3. **API token.** In the dashboard, go to **My Profile → API Tokens → Create Token → Create Custom Token**:
   - Permissions: **Account**, **Cloudflare Pages**, **Edit**. Nothing else.
   - Account Resources: **Include**, your account.
   - Create it and copy the token. Cloudflare shows it only once.
4. **Give them to GitHub.** In the repository, go to **Settings → Secrets and variables → Actions**:
   - **Secrets** tab → **New repository secret**: name `CLOUDFLARE_API_TOKEN`, value the token.
   - **Variables** tab → **New repository variable**: name `CLOUDFLARE_ACCOUNT_ID`, value the account ID.

   With the GitHub CLI instead: `gh secret set CLOUDFLARE_API_TOKEN` (it asks you to paste the token) and `gh variable set CLOUDFLARE_ACCOUNT_ID --body <account ID>`.

5. **First deploy.** Go to **Actions → CI → Run workflow** on `main`. The deploy job creates the Pages project and publishes the site. The link is in the run's summary.

Until step 4 is done, the deploy job is skipped and CI still passes.

## Day to day

- **Deploy:** push to `main`. If a check fails, nothing is deployed, and the last good version stays up.
- **Preview a change:** push a branch. Its preview link appears in that run's summary.
- **Roll back:** in the Cloudflare dashboard, go to **Workers & Pages → mathcanvas → Deployments**, open an earlier deployment's menu and choose **Rollback to this deployment**.
- **Cost:** both free plans are enough. GitHub gives private repositories 2,000 Actions minutes a month, and each push uses roughly 5 to 10.

## Security headers

`public/_headers` sets the headers Cloudflare sends. `vite preview` sends the same ones (`vite.config.ts`), so the end-to-end tests run under them. If a change breaks the policy, the test that caused it fails (`e2e/test.ts`).

| Header                                                                                       | What it does                                                                                                                                                                                                                                             |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Content-Security-Policy`                                                                    | The browser loads scripts, fonts and images only from this site (pictures on a board are kept inside the board, as data: and blob: images), and refuses to send requests anywhere else. "Your work stays on this device" is enforced, not just promised. |
| `Permissions-Policy`                                                                         | Turns off camera, location, payments and USB. The microphone is allowed for this site only, for voice input.                                                                                                                                             |
| `X-Robots-Tag: noindex`                                                                      | Keeps test links out of search results.                                                                                                                                                                                                                  |
| `Referrer-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Cross-Origin-Opener-Policy` | Standard hardening: no referrer sent to other sites, no MIME sniffing, and no embedding in other sites' frames.                                                                                                                                          |
| `Cache-Control` on `/assets/*`                                                               | Build files have a content hash in their names, so browsers keep them for a year. A new deploy gets new names.                                                                                                                                           |

The policy has one allowance, noted in the file: `'unsafe-inline'` styles, because Excalidraw, MathLive and JSXGraph position things with inline styles.

There is no `'unsafe-eval'` (dropped 27 November 2026, step 3 of `docs/canvas-plan.md`): nothing in the page may turn text into code. Graphs are worked out by our own evaluator (`src/math/evaluate.ts`), and JSXGraph is told to interpret its one internal snippet instead of compiling it (`jc.compile` off in `src/ui/math/GraphView.tsx`). `scripts/pages-headers.test.ts` checks it stays out. Two things in Excalidraw still try, and fall back when the policy blocks them; `e2e/test.ts` allows exactly these two reports and fails on any other:

- Putting a picture on the board: pica (which resizes it) checks whether WebAssembly can run, and resizes in plain JavaScript when it can't.
- Copying the board as SVG: shrinking the embedded fonts to the letters used needs `new Function`, so Excalidraw embeds the whole font files instead (a few tens of KB bigger, same look).

Both go with Excalidraw in 1.8.

Excalidraw lists esm.sh as a backup source for each of its fonts. The policy blocks it, so the browser console shows "Refused to load the font" messages for esm.sh. They're expected: the fonts load from this site (checked in `e2e/hosting.spec.ts`).

### When to change them

- **Public launch:** remove `X-Robots-Tag: noindex`.
- **Embedding in a learning platform** (Canvas, Schoology, Google Sites): change `frame-ancestors 'none'` to list that platform, and remove `X-Frame-Options`.
- **A custom domain:** add it under the Pages project's **Custom domains**. The headers don't need to change.

## Privacy

- Cloudflare serves the files. Like any web host, it sees each device's IP address and browser in its logs.
- It never receives board content. Boards are saved in the browser on the device, the app only downloads its own files, and the security policy stops the page from contacting any other server.
- Don't turn on Cloudflare Web Analytics for the project: it adds a tracking script. (The policy would block it anyway.)
- **Voice input is the other.** While the student holds the mic, the browser's speech recognition hears them; in Chrome and Edge that means the audio goes to Google or Microsoft to be turned into words. The page itself sends nothing, and nothing is heard unless the mic is held (or, with the tap setting, switched on). Settings says so.
- **Reading aloud is the one exception, and it's the browser's doing, not the page's.** The default voice is the most natural one the browser has, which in Chrome and Edge is an online voice: the browser sends the words being read (an equation, a graph description, text on the board) to Google or Microsoft to turn into speech. Settings says so next to the voice and lists the voices that stay on the device. A school that doesn't want that can pick an on-device voice on each device; the choice is remembered.
- Include the first point in consent letters to families and schools.

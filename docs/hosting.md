# Hosting the test link

The public link is a static site: a folder of HTML, JavaScript, CSS and fonts with no server behind it. It's hosted on **Cloudflare Pages** and deployed by GitHub Actions (`.github/workflows/ci.yml`) after every check passes: lint, types, unit tests, and the end-to-end and axe suites.

Classes need a server. It can be put on the `redesign` preview only, and only when the owner switches it on: [Classes on the preview](#classes-on-the-preview). The public link (`main`) has none.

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

## Opening with no internet

After one visit, the app opens and reloads with no internet (`/`, the class pages and the joining pages). A service worker does it (`src/pwa/sw.ts`, built with `vite-plugin-pwa`, which is Workbox).

- **What it keeps:** the files of the build, listed when it is built: the page, scripts (the parts loaded later too: the canvas, the math engine, PDF worksheets, braille, the class area, QR codes), styles, `.woff2` fonts, the icon and the braille rule files. About 14 MB, downloaded in the background after the first visit. A copy of the page fetched from `/join` is kept too, so the joining pages have their own headers (the camera).
- **What it never keeps:** anything from `/api` (sign-in, classes, students, cards, boards, answers, marks), or anything else not in the build. There is no runtime caching. Boards and work not yet sent are kept by the app itself (IndexedDB and localStorage), not by the service worker.
- **New versions:** the browser checks on each visit (and hourly in a page left open) and downloads a new version in the background. The page says **"A new version of MathCanvas is ready. Reload to use it."** with **Reload** and **Later**. It never reloads by itself. With other MathCanvas tabs open, Reload asks for them to be closed first. Otherwise the new version is used once every tab has been closed and the app is opened again. So after a deploy, a page shows the old version until then.
- **Headers:** `/sw.js` is sent with `Cache-Control: no-cache`, so a new version is noticed.
- **Where it is on:** production builds (`npm run build`, then `vite preview`, and everything deployed). Off in `npm run dev`, `npm run dev:class` and the test builds (`--mode e2e`) unless `VITE_SW=on`. Its tests: `npm run test:e2e-offline`.
- **Still needs the internet:** signing in, anything on the server, and the browser's online voices and speech recognition.
- **If a bad worker is ever deployed:** deploy a fixed build; people get it as above. To remove the worker from everyone's browser, set `selfDestroying: true` in the `VitePWA` settings (`vite.config.ts`) and deploy.

## Security headers

`public/_headers` sets the headers Cloudflare sends. `vite preview` sends the same ones (`vite.config.ts`), so the end-to-end tests run under them. If a change breaks the policy, the test that caused it fails (`e2e/test.ts`).

| Header                                                                                       | What it does                                                                                                                                                                                                                                             |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Content-Security-Policy`                                                                    | The browser loads scripts, fonts and images only from this site (pictures on a board are kept inside the board, as data: and blob: images), and refuses to send requests anywhere else. "Your work stays on this device" is enforced, not just promised. |
| `Permissions-Policy`                                                                         | Turns off camera, location, payments and USB. The microphone is allowed for this site only, for voice input. One exception: on the joining page (`/join`) the camera is allowed for this site, to scan a student's card.                                 |
| `X-Robots-Tag: noindex`                                                                      | Keeps test links out of search results.                                                                                                                                                                                                                  |
| `Referrer-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Cross-Origin-Opener-Policy` | Standard hardening: no referrer sent to other sites, no MIME sniffing, and no embedding in other sites' frames.                                                                                                                                          |
| `Cache-Control` on `/assets/*`                                                               | Build files have a content hash in their names, so browsers keep them for a year. A new deploy gets new names.                                                                                                                                           |

The policy has one allowance, noted in the file: `'unsafe-inline'` styles, because MathLive and JSXGraph position things with inline styles.

There is no `'unsafe-eval'` (dropped 27 November 2026, step 3 of `docs/canvas-plan.md`): nothing in the page may turn text into code. Graphs are worked out by our own evaluator (`src/math/evaluate.ts`), and JSXGraph is told to interpret its one internal snippet instead of compiling it (`jc.compile` off in `src/ui/math/GraphView.tsx`). `scripts/pages-headers.test.ts` checks it stays out, and `e2e/test.ts` fails any test that sets off a policy report. (Until 1.8, two things in Excalidraw tried and fell back, and its fonts listed a second source on esm.sh; they went with it on 28 November 2026.)

### When to change them

- **Public launch:** remove `X-Robots-Tag: noindex`.
- **Embedding in a learning platform** (Canvas, Schoology, Google Sites): change `frame-ancestors 'none'` to list that platform, and remove `X-Frame-Options`.
- **A custom domain:** add it under the Pages project's **Custom domains**. The headers don't need to change.

## Privacy

This is about the public link, and the board anywhere. What classes add on the preview is at the end.

- Cloudflare serves the files. Like any web host, it sees each device's IP address and browser in its logs.
- It never receives board content. Boards are saved in the browser on the device, the app only downloads its own files, and the security policy stops the page from contacting any other server.
- Don't turn on Cloudflare Web Analytics for the project: it adds a tracking script. (The policy would block it anyway.)
- **Voice input is one exception.** While the student holds the mic, the browser's speech recognition hears them; in Chrome and Edge that means the audio goes to Google or Microsoft to be turned into words. The page itself sends nothing, and nothing is heard unless the mic is held (or, with the tap setting, switched on). Settings says so.
- **Reading aloud is the other, and it's the browser's doing, not the page's.** The default voice is the most natural one the browser has, which in Chrome and Edge is an online voice: the browser sends the words being read (an equation, a graph description, text on the board) to Google or Microsoft to turn into speech. Settings says so next to the voice and lists the voices that stay on the device. A school that doesn't want that can pick an on-device voice on each device; the choice is remembered.
- Include the voice input point in consent letters to families and schools.

**With classes on the preview** the site does have a server (the same Cloudflare account): it stores teachers' names and email addresses, students' display names, classes and sign-ins, in the United States. A student's own boards still stay on their device. The camera is used only on `/join`, only after a tap, and its pictures are read in the page and neither kept nor sent. Google takes part in teachers' signing in only; students never go there. **Made-up students only.**

## Classes on the preview

This puts classes (sign-in, classes, students joining) on **https://redesign.mathcanvas-ano.pages.dev**, so you can try them. The public link is not touched. GitHub does the work; you give it five things and switch it on. Allow about 45 minutes of your own time, and about half an hour more of waiting.

**Made-up students only.** No real student's name, work or device, until your school has approved MathCanvas in writing and the privacy documents are done ([the plan](phase3-plan.md), section 1).

Companies move their buttons. If a screen doesn't match a step, stop and ask a Claude session, with a screenshot.

**Never paste a secret** (the client secret or the Cloudflare token) into a chat, an email or a file in this project. They go only into the GitHub boxes below.

### A. Google: so you can sign in (about 20 minutes, free)

You should not be asked for a payment card anywhere in this part.

1. Go to https://console.cloud.google.com and sign in with the Google account you will use as the teacher. Accept the terms if it asks. You see the Google Cloud console.
2. Open the menu (☰, top left) → **IAM & Admin** → **Create a Project**. In **Project name** type `MathCanvas`. Leave **Location** as it is. Press **Create**. After a moment, make sure the box at the top of the page says `MathCanvas`; if not, click it and choose MathCanvas.
3. Menu (☰) → **Google Auth platform** → **Get started**. Fill in, pressing **Next** as you go:
   - **App name**: `MathCanvas`
   - **User support email**: choose your own address.
   - **Audience**: choose **External**.
   - **Contact information**: your own address.
   - If there is a box agreeing to Google's policy, tick it. Press **Continue** or **Create**. You see an overview page for MathCanvas.
4. On the left, **Data Access** → **Add or remove scopes**. Tick exactly these three and nothing else: `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`. Confirm the list, then press **Save**. You see the three under the non-sensitive scopes.
5. On the left, **Audience**. Publishing status should say **Testing**: leave it so, and don't press **Publish app**. Under **Test users** press **Add users**, type your own address and any test teacher's, and press **Save**. (Google says people don't have to be listed when an app asks only for those three things; listing them does no harm. Who can actually get into MathCanvas is decided by MathCanvas's invitations, not by this list.)
6. On the left, **Clients** → **Create client**.
   - **Application type**: **Web application**.
   - **Name**: `MathCanvas preview`.
   - Under **Authorized redirect URIs** press **Add URI** and paste exactly this, with nothing after it:

     ```
     https://redesign.mathcanvas-ano.pages.dev/api/auth/callback/google
     ```

   - Press **Create**.

7. A box shows the **Client ID** and the **Client secret**. **The secret is shown only this once.** Keep this box open while you do steps 10 and 11 in another tab, or copy both somewhere private for those ten minutes. (Lost it? Open the client again and add a new secret.)

### B. Cloudflare: storage and permission (about 10 minutes)

8. Go to https://dash.cloudflare.com and sign in (the account that already hosts the site). In the menu, open **R2 object storage** (under **Storage & databases**). If it asks you to add an R2 subscription, go through the checkout. **Expect it to ask for a payment card, even though the free allowance costs nothing** (Cloudflare's guide says there is a checkout; that it needs a card is what people report on its forum). When done you see an empty list of buckets. Don't create one.
9. Click your profile picture (top right) → **Profile** → **API Tokens** (or go to https://dash.cloudflare.com/profile/api-tokens) → **Create Token** → make a **custom** token (**Create Custom Token**, or **Start from scratch**).
   - **Name**: `MathCanvas preview`.
   - **Permissions**: these four, each on **Account** and each **Edit**, and nothing else:
     - **Workers Scripts** → Edit
     - **D1** → Edit
     - **Workers R2 Storage** → Edit
     - **Cloudflare Pages** → Edit
   - **Account resources**: **Include**, your account only.
   - **Continue to summary** → **Create Token**. Copy the token: it is shown only once.

### C. GitHub: hand them over and switch on (about 10 minutes)

10. Go to https://github.com/tpayne14/mathcanvas → **Settings** → in the left column **Secrets and variables** → **Actions**. On the **Secrets** tab press **New repository secret** three times:

    | Name                       | Secret                                                                      |
    | -------------------------- | --------------------------------------------------------------------------- |
    | `CLOUDFLARE_PREVIEW_TOKEN` | the token from step 9                                                       |
    | `GOOGLE_CLIENT_SECRET`     | the client secret from step 7                                               |
    | `OWNER_EMAILS`             | your Google address (several, if wanted, with commas between, nothing else) |

    Each appears in the list, with its value hidden. (`CLOUDFLARE_API_TOKEN`, already there, stays as it is.)

11. Open the **Variables** tab → **New repository variable**: **Name** `GOOGLE_CLIENT_ID`, **Value** the client ID from step 7 (it ends `.apps.googleusercontent.com`) → **Add variable**. `CLOUDFLARE_ACCOUNT_ID` should already be listed.
12. Still on **Variables**, **New repository variable**: **Name** `CLASSES_PREVIEW`, **Value** `on`. This is the switch.
13. Open the **Actions** tab → **CI** on the left → **Run workflow** (right side) → **Use workflow from**: **Branch: redesign** → **Run workflow**. A run appears; after a minute it lists the jobs.
14. Wait, about half an hour (longer if another run of `redesign` is already going: yours waits its turn). You should see green ticks on every job, including **api-preview** and **deploy**. Open **deploy** → **Check the preview's server**: it lists lines starting `Checked:` and ends `Try it at https://redesign.mathcanvas-ano.pages.dev/class`.

**If something is red,** click it: the last lines say what is wrong in plain words (a missing name, a permission, R2 not switched on). Fix it, then on that run press **Re-run failed jobs**. (If it says the branch has a newer commit, start again with step 13 instead.) It is safe to run again: it never deletes or replaces anything. If **api-preview** is red, the site is not updated, so nothing half-done goes out.

After this, every push to `redesign` updates the server and the site together.

### What it costs

| What                  | Cost                                                                                                                                                                    |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google sign-in        | Nothing                                                                                                                                                                 |
| Cloudflare, free plan | Nothing at this size: 100,000 requests a day, D1 with 5 GB, R2 with 10 GB a month free ([Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)) |
| Workers Paid          | **$5 a month** minimum, per account ([same page](https://developers.cloudflare.com/workers/platform/pricing/)). Not needed to try things out                            |
| GitHub                | Nothing: the repository is public                                                                                                                                       |

**When the paid plan is needed.** The free plan gives each request 10 ms of computer time ([limits](https://developers.cloudflare.com/workers/platform/limits/)). Signing in, classes and joining are small. Checking a student's answers on the server is usually a few milliseconds but can take about a second at the very worst ([server notes](../server/README.md)), which the free plan cuts off: the person sees an error, and Cloudflare's dashboard says **Exceeded CPU limit** (error 1102). Buy Workers Paid if you see that, and in any case before real students (it also keeps 30 days of database history rather than 7). To buy it: **Workers & Pages** → **Plans** in the dashboard.

### Switch it off

1. GitHub → **Settings** → **Secrets and variables** → **Actions** → **Variables** → change `CLASSES_PREVIEW` to `off`. From now on pushes leave the server alone.
2. That alone leaves the server running. To cut it off: Cloudflare → **Workers & Pages** → **mathcanvas** → **Settings** → **Bindings**, choose **Preview**, and remove the binding named `API`. Then run the workflow on `redesign` again (step 13): a binding changes only with a new deploy. The preview's `/class` then says classes aren't available.

To switch on again, set the variable to `on` and run the workflow.

### Undo everything

After switching off (both steps), and in this order. This destroys what was stored in the preview.

1. Cloudflare → **Workers & Pages** → **mathcanvas-api-preview** → **Settings** → **Delete**.
2. **Storage & databases** → **D1** → **mathcanvas-preview** → delete it.
3. **R2 object storage** → **mathcanvas-pictures-preview** → empty it, then delete it.
4. Cloudflare **API Tokens**: delete `MathCanvas preview`.
5. GitHub: delete the secrets `CLOUDFLARE_PREVIEW_TOKEN`, `GOOGLE_CLIENT_SECRET`, `OWNER_EMAILS` and the variables `GOOGLE_CLIENT_ID`, `CLASSES_PREVIEW`.
6. Google Cloud console: **Google Auth platform** → **Clients** → delete the client; or delete the whole project under **IAM & Admin** → **Settings** → **Shut down**.

### For whoever maintains this

The preview is marked as a test site by `TEST_SITE` in `server/wrangler.jsonc` (the preview's part only): it decides which approval statement the server accepts, and the check after a deploy stops if the preview doesn't say it. [`scripts/deploy-api.mjs`](../scripts/deploy-api.mjs) is what CI runs. It can write only the preview's database (its one invitation statement), bucket, Worker and the Preview half of the Pages settings; it stops if Production has an `API` binding, or storage isn't in the `us` jurisdiction. It gives wrangler a temporary configuration that contains the preview alone. Its check after the deploy also asks the server, through the preview's address, whether it sees visitors' own addresses (`/api/health/ready`): the joining limits depend on that, and Cloudflare doesn't document it for service bindings.

## Try it

**Made-up students only.** Use invented names, such as "Sam T." and "Maya R.".

**As the teacher**

1. Open https://redesign.mathcanvas-ano.pages.dev/class → **Sign in with Google**, with the address in `OWNER_EMAILS`. You see **Your classes**.
2. Making a class needs a live license, and there is no screen for switching one on yet: see [`server/README.md`](../server/README.md), "Licenses", for the one command (with `--env=preview`), or ask Claude. Then **New class**, type a name, **Make the class**. The first time, the preview says it is a test site for made-up students only and asks you to tick **I will use only made-up students here**. What you confirmed is recorded with the date, under a name of its own: it never counts as your school's approval. (The real site asks about the school's approval instead.) The class pages say **Test site: made-up students only** at the top.
3. **Add students**: type a few made-up names, one on each line.
4. Open the **Joining** tab. **Start a class code**, or **Make cards for the class** and print them. For one student: **Students** tab → the **⋯** button → **Cards and code**.

**As a made-up student** (either way, at the same time)

- **In a private window** (Ctrl+Shift+N in Chrome) on the same computer: go to https://redesign.mathcanvas-ano.pages.dev/join and type the class code and a made-up name. Back in your teacher window, press **Let in**.
- **On a phone**: go to the same `/join` address, press **Scan my card**, allow the camera, and hold it to a card on your computer screen or on paper.

Confirm the notice, and you see the student's page. Press **Sign out** when done.

**Inviting a test teacher:** the **Invitations** link at the top (only you have it). MathCanvas sends no email: tell them to sign in at `/class` with that address within 14 days. Add them as a Google test user too (step 5).

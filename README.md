# MathCanvas

An accessible math whiteboard for students who find it hard to write, draw or read math. See [SPEC.md](SPEC.md) for the full plan. This repository holds **Phase 1: Foundation** and **Phase 2: Math** (equations, read-aloud, graphs and graph descriptions).

## Run it

Requires Node 22 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

| Script                   | What it does                                                                           |
| ------------------------ | -------------------------------------------------------------------------------------- |
| `npm run dev`            | Dev server (also copies Excalidraw's fonts into `public/` so nothing loads from a CDN) |
| `npm run build`          | Typecheck and production build into `dist/`                                            |
| `npm test`               | Unit and component tests (Vitest, jsdom, axe-core)                                     |
| `npm run test:e2e`       | Playwright end-to-end tests with axe scans, against a production build                 |
| `npm run lint`           | ESLint with `jsx-a11y` (strict), React hooks rules and typescript-eslint               |
| `npm run check`          | Everything CI runs: lint, format check, typecheck, unit and e2e                        |
| `npx playwright install` | One-time browser download for `test:e2e` (`chromium` is enough)                        |

## How it fits together

```
Input (canvas, outline, details, keyboard)
   │
   ▼
Actions  src/doc/actions.ts        one function per action: addText, moveTo, setParameter, applyChanges…
         src/doc/mathActions.ts    equations and graphs
   │
   ▼
Commands src/doc/commands.ts       plain data; applyCommand returns the new document and its inverse
   │
   ▼
Store    src/doc/store.ts          Zustand: document, selection, undo/redo history, command log
   │
   ├──► Canvas view   src/canvas/                     behind the CanvasViewProps / CanvasController adapter
   ├──► Outline view  src/ui/OutlinePanel.tsx          the accessible view: a listbox of every object
   ├──► Details       src/ui/Inspector.tsx             typed alternatives to every drag
   ├──► Announcer     src/a11y/                        aria-live messages for every change, undo and redo
   └──► Read-aloud    src/audio/                       Web Speech, only when a Read button is pressed

Math     src/math/                 Compute Engine (parse, compile), MathLive speech, graph analysis
```

- **The document is the source of truth, not the canvas.** Objects (`TextBlock`, `Shape`, `Freehand`, `Equation`, `Graph`) are plain serializable data in `src/doc/types.ts`. `describe(obj)` in `src/doc/describe.ts` gives each one a plain-language description.
- **The canvas is swappable.** Only `src/canvas/excalidraw/` imports Excalidraw. It reports edits as `ObjectChange`s once each gesture finishes, and redraws from the document whenever the document changes. `mapping.ts` is the pure, unit-tested translation; `ExcalidrawCanvas.tsx` does the syncing.
- **Equations and graphs are live DOM on the canvas.** They are Excalidraw "embeddable" elements with a `mathcanvas:` link; `renderEmbeddable` fills them with MathLive markup or a JSXGraph board (`src/ui/math/`). Their content also travels in `customData`, so copy and paste on the canvas works. `validateEmbeddable` refuses every other link, so web pages can't be embedded.
- **Undo is the app's, not Excalidraw's.** Ctrl+Z is intercepted before Excalidraw sees it, so canvas edits, outline edits and imports all share one history. A burst of slider moves merges into one undo step.
- **Storage is local.** IndexedDB (Dexie) autosaves the board. A synchronous localStorage backup covers edits made just before the tab closes. Settings live in localStorage. Export and import use `.mathcanvas.json` files.

## Accessibility

- Every action works from the keyboard. **Add object** places text, shapes, equations and graphs by typed coordinates. The outline supports arrow keys, Shift+arrows, Space, Enter (edit), F2 (rename), Delete, and Alt+arrows (move). F6 cycles toolbar → canvas → outline → details. With nothing selected, arrow keys pan the canvas. There are skip links, and dialogs are native modal `<dialog>`s.
- Changes, undo and redo are announced through an `aria-live` region ("Moved Rectangle 1 to (310, 200)", "Set m to 2 on Graph 1").
- Equations are named by how they're spoken ("x squared plus 3 x equals 10"). They are typed in a MathLive field, or with MathLive's on-screen math keyboard (a large button opens it, also inside dialogs).
- Graphs have no fine-motor requirement. Functions are typed as math, and letters other than x become native sliders with exact-value fields. Points are placed by typed coordinates or dragged (snapping to a grid). The view is set by typed bounds or zoom and move buttons. The graph itself is hidden from screen readers because the outline and details describe it: "y equals 2 x plus 1: Line, slope 2, y-intercept 1, passes through (0, 1) and (1, 3)".
- Read-aloud never starts by itself. **Read selected** / **Read board** and **Stop** are always in the toolbar. A strip shows the text with the current word bold, underlined and highlighted. Speed, voice and highlighting are in Settings.
- Themes: light, dark and high contrast (7:1 or better), following the device by default (`prefers-color-scheme`, `prefers-contrast`). Text size from 100% to 200%. Fonts: Atkinson Hyperlegible (default), OpenDyslexic or the system font. Reduced motion follows the device or can be forced.
- Colours always have spoken names, and selection is shown by a border, bold text and a check mark, not colour alone.
- Every button and option is at least 44×44 px (checked in e2e).
- axe-core runs in unit tests (components) and in Playwright (whole page, every theme, equations, graphs, dialogs, the math keyboard, the reading strip, phone size). Any serious or critical violation fails CI.

## Decisions and why

- **Excalidraw (MIT) instead of tldraw**, for licensing. Its built-in toolbar and menus are hidden; MathCanvas has its own larger, labelled toolbar that drives the canvas through the adapter.
- **MathLive, Compute Engine (MIT) and JSXGraph (MIT or LGPL)** as the spec names. MathLive is given the app's own Compute Engine and fonts, and its keypress sounds are off (no audio the student didn't ask for).
- **Graph descriptions are numeric.** Functions are sampled across the view to recognise lines and parabolas and to find intercepts, so any function the Compute Engine can evaluate gets a description.
- **Vite 7 with Rollup's WASM build** (`overrides.rollup` in `package.json`). The development PC's Windows Application Control blocks the native binaries of rolldown (Vite 8) and Rollup. esbuild is allowed. The WASM build behaves the same everywhere, just a little slower to build.
- **TypeScript 6.0 and ESLint 9**: typescript-eslint doesn't support TypeScript 7 yet, and eslint-plugin-jsx-a11y doesn't support ESLint 10.
- **Everything is self-hosted.** Excalidraw's fonts are copied into `public/` (`scripts/copy-excalidraw-assets.mjs`); MathLive's and the UI fonts are bundled. An e2e test asserts the app makes no requests to other hosts, with equations, graphs and the math keyboard on screen.
- **A strict Content-Security-Policy** (`public/_headers`) makes the browser refuse to contact any other server, so "your work stays on this device" is enforced. `vite preview` sends the same headers, and any violation fails the e2e test that caused it. Graphs need `'unsafe-eval'`: the Compute Engine and JSXGraph compile typed functions to JavaScript.
- **Cloudflare Pages, deployed from GitHub Actions** after every check passes, so a failing build never reaches students. See [docs/hosting.md](docs/hosting.md).

## Known limitations

- Excalidraw-only details that the document doesn't model (groups, locks, arrow bindings, sketchiness) persist while the page is open but are not saved or exported.
- An arrow bound to a shape doesn't follow the shape when it's moved from the outline or details panel, only when it's moved on the canvas.
- Canvas text always uses Nunito; the font setting changes the rest of the interface.
- Excalidraw shows a small link icon beside equations and graphs (it can't be turned off). Clicking it opens that object in the details panel.
- To drag a point on a graph on the canvas, select the graph, then click it again to interact (Excalidraw's embed behaviour). Typed coordinates always work.
- Graphs plot functions of x only; vertical lines (x = 3), inequalities and implicit curves aren't supported yet.
- Read-aloud uses the browser's voices; word highlighting depends on the browser reporting word boundaries (Chrome and Edge do; some voices don't).
- End-to-end tests run in Chromium only. The manual NVDA / VoiceOver pass that SPEC.md section 7 requires before release has not been done yet.

## Testing with students

Phase 2 is the point where SPEC.md asks for sessions with students and special-ed teachers before Phase 3. See [docs/user-testing.md](docs/user-testing.md) for a session plan and [docs/screen-reader-checklist.md](docs/screen-reader-checklist.md) for the manual NVDA / VoiceOver pass required before each release.

## Hosting

`main` is published to Cloudflare Pages as the test link, https://mathcanvas-ano.pages.dev, and every other branch gets a preview link, once CI passes. [docs/hosting.md](docs/hosting.md) covers the one-time setup, rollbacks, the security headers and what the host can see.

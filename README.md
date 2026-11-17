# MathCanvas

An accessible math whiteboard for students who find it hard to write, draw or read math. See [SPEC.md](SPEC.md) for the full plan. This repository holds **Phase 1: Foundation**, **Phase 2: Math** (equations, read-aloud, graphs and graph descriptions) and most of **Phase 3: Voice and sound** (spoken math, dictation and voice commands).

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

Voice    src/voice/                hold-to-talk speech recognition, spoken math to LaTeX, dictation, voice commands
Math     src/math/                 Compute Engine (parse, compile), MathLive speech, graph analysis
```

- **The document is the source of truth, not the canvas.** Objects (`TextBlock`, `Shape`, `Freehand`, `Equation`, `Graph`) are plain serializable data in `src/doc/types.ts`. `describe(obj)` in `src/doc/describe.ts` gives each one a plain-language description.
- **The canvas is swappable.** Only `src/canvas/excalidraw/` imports Excalidraw. It reports edits as `ObjectChange`s once each gesture finishes, and redraws from the document whenever the document changes. `mapping.ts` is the pure, unit-tested translation; `ExcalidrawCanvas.tsx` does the syncing.
- **Equations and graphs are live DOM on the canvas.** They are Excalidraw "embeddable" elements with a `mathcanvas:` link; `renderEmbeddable` fills them with MathLive markup or a JSXGraph board (`src/ui/math/`). Their content also travels in `customData`, so copy and paste on the canvas works. `validateEmbeddable` refuses every other link, so web pages can't be embedded.
- **Undo is the app's, not Excalidraw's.** Ctrl+Z is intercepted before Excalidraw sees it, so canvas edits, outline edits and imports all share one history. A burst of slider moves merges into one undo step.
- **Storage is local.** IndexedDB (Dexie) autosaves the board. A synchronous localStorage backup covers edits made just before the tab closes. Settings live in localStorage. Export and import use `.mathcanvas.json` files.

## Accessibility

- **The canvas fills the screen, as in Excalidraw.** A ☰ menu (top left) holds New board, Open file, Save file, Settings, Keyboard shortcuts and the privacy note (saving itself is silent; only a browser that can't save shows a warning). The tools float at the top, Read aloud at the top right, and zoom and undo at the bottom left. The outline and details share one sidebar on the right that folds away sideways to a narrow strip (remembered on the device; on a phone it starts folded and covers the screen when opened). Clicking outside a dialog closes it.
- **Equations and graphs are tools, like text.** With **Formula**, click on the board and type the math right there; Enter, Escape or clicking away places it. With **Graph**, draw a box (or click for the standard size), then type its function. From the keyboard, pick either tool and press Enter on the canvas to type one in the middle of the view. Both are one undo step. While the field is open the board is covered and holds still: pressing it finishes, except the second press of a double-click, and a touch screen tap can't take the field's focus.
- **Equations and graphs are edited where they are.** A click selects one (and dragging moves it, even from its middle); a double-click, or Enter while it's selected, edits it in place. An equation turns into a math field. A graph gets a soft blue border and shows its functions as math fields beside it, never over it: above, below, to the right or to the left, wherever there's room (it keeps its side while it still fits there, so adding a function doesn't make it jump). If there's room nowhere, the board moves, zooming out only if it has to, when editing starts or the editor grows; moving the board yourself is left alone. It plots the functions as they're typed and lets its points be dragged. Dragging the graph's plane (with a mouse or a finger) moves its view, and a pinch or the mouse wheel zooms it, each saved as its own undo step; Enter, Escape, Done or clicking away saves, as one undo step. A folded **View** section in that editor sets x from … to …, y from … to …, with **Reset view**; each value applies as it's entered, as its own undo step. This replaces Excalidraw's "Click to interact".
- **Graph sliders sit under the plot**, one per row for each letter other than x, and can be dragged straight away; a drag is one undo step. Each track spans the graph's width less a fixed label, so it grows with the graph and never shifts as the value changes. Click the value beside a slider to type an exact one (a fraction like 1/2 works); Enter or clicking away applies it, Escape cancels. A typed value outside the slider's range widens the range to fit (here and in the details panel), rather than being cut short. The board's sliders are a pointer shortcut, hidden from screen readers like the plot itself; the details panel has the same sliders and fields.
- **Graphs take any equation in x and y** (`src/math/functions.ts`, `src/math/implicit.ts`): y = f(x) as before, x = g(y) (x = 3, x = y² − 4) as a curve up the view, and anything else (x² + y² = 25, xy = 4, x³ + y³ = 8) traced where it holds, by marching squares refined along each cell edge, afresh as the view moves. Descriptions name conics from their six numbers: "Circle, center (0, 0), radius 5", ellipses with width and height, hyperbolas with vertices, sideways parabolas, and the lines or point a conic can come down to. Other curves are described by where they cross the axes. Points are found "on" any of them.
- **Any letter but x or y can be a slider**, including in vertex form, y = a(x − h)² + k. Typed "dx" is d times x (MathLive would otherwise make it a calculus differential), and f(x) = … means y = …; e is Euler's number and i the imaginary unit. Graphs have their own Compute Engine with every other letter declared a number, because an engine remembers what it decides a letter is: typing "a(" in a shared one made `a` a function until the page reloaded.
- **Pen strokes and shapes drawn over a graph show on top of it.** Excalidraw always draws equations and graphs above everything else, so a graph's plot is see-through, drawn straight on the board. Strokes stay separate objects; a selection box around both moves them together.
- **Fingers draw on touch screens.** Excalidraw stops fingers drawing (and makes a pinch only pan) once it has seen a stylus; MathCanvas turns that back off, unless **Settings → Only a stylus draws** is on, for students who rest a hand on the screen while using a stylus.
- **Two-finger pinch keeps the board under both fingers.** Excalidraw zooms around the fingers' new midpoint before moving the board, so with one finger held still the board slid out from under it; MathCanvas handles pinches itself, keeping the spot between the fingers between them. A pinch only starts zooming once the fingers' spacing has changed by 32 px or 15%, whichever is more (`src/ui/pinch.ts`), so two fingers moved together just move the board instead of flickering in and out. A graph being edited pinches the same way.
- **Zooming redraws only what changes.** The zoom percentage is the only part of the app that follows the zoom, unchanged equations and graphs aren't redrawn, and each object's description is worked out once.
- **Resizing an equation on the board scales its math to fit the box** (by the smaller of the two stretches, so it's never cut off), and when you let go the box snaps to the math.
- **A style toolbar appears under the tools** for Pen, Rectangle, Diamond, Oval, Arrow, Line and Text, and whenever something is selected (then it restyles the selection, one undo step per change). It offers Excalidraw's colors: five quick picks, plus **More colors** with black, white and twelve hues in five shades, every one with a spoken name ("teal", "light blue"). Arrow keys move around that palette. Boxes also get a fill, and lines, arrows and pen strokes a width (thin, medium, thick). A pen stroke never takes a fill. The chosen style lasts until the page is closed.
- Every action works from the keyboard. **Add object** places text, shapes, equations and graphs by typed coordinates. The outline supports arrow keys, Shift+arrows, Space, Enter (edit), F2 (rename), Delete, and Alt+arrows (move). F6 cycles toolbar → canvas → outline → details (or the folded sidebar's button). With nothing selected, arrow keys move around the board. There are skip links, and dialogs are native modal `<dialog>`s.
- **Tools are picked by their first letter** on the canvas or toolbar: Select S, Move M, Rectangle R, Diamond D, Oval O, Arrow A, Line L, Pen P, Text T, Formula F, Graph G, Eraser E; ? lists every shortcut. Settings can turn single-letter shortcuts off (WCAG 2.1.4, for speech-input users) and show tool names under the icons. Excalidraw's own letter keys are swallowed, so they can't reach hidden tools.
- Changes, undo and redo are announced through an `aria-live` region ("Moved Rectangle 1 to (310, 200)", "Set m to 2 on Graph 1").
- Equations are named by how they're spoken ("x squared plus 3 x equals 10"). They are typed in a MathLive field, or with MathLive's on-screen math keyboard (a large button opens it, also inside dialogs).
- Graphs have no fine-motor requirement. Equations are typed as math, and letters other than x and y become native sliders with exact-value fields. Points are placed by typed coordinates or dragged (snapping to a grid). The view is set by typed bounds or zoom and move buttons. The graph itself is hidden from screen readers because the outline and details describe it: "y equals 2 x plus 1: Line, slope 2, y-intercept 1, passes through (0, 1) and (1, 3)".
- **Voice input: hold the mic (or Shift + Space) and speak.** What's said goes where the student is working when they start: into a math field being edited (a formula, a graph's function, the details panel) as spoken math, typed at the cursor ("y equals one half x minus 4" becomes y = ½x − 4); into a text box being edited as words, with a capital at the start of a sentence; into a number box as a number; otherwise onto the selected text box, or a new one in the middle of the view. Nothing is saved until the field is finished, so the field is where spoken math is checked and fixed (SPEC item 11's confirmation). A strip shows what's being heard, then what was heard and what it became; the result is also announced. Pressing the mic never takes focus from the field. Settings can make the mic a tap-on, tap-off toggle for students who find holding hard, or turn Shift + Space off (WCAG 2.1.4). Shift + Space never types a space.
- **Voice commands** (`src/voice/commands.ts`, with a table of phrases in its tests): on the board, "add equation" (or "add equation x squared plus 1"), "plot y equals x squared" (added to the selected graph, or a new one), "add graph", "add text …", "add rectangle", "select graph 1" / "select the equation" / "the second graph", "next", "previous", "select all", "deselect", "edit", "set m to 2", "delete this", "undo", "redo", "read this", "read the board", "stop reading", "zoom in", "zoom to fit", "what can I say" (the list, in the shortcuts dialog) and "close". In a math field, "done" finishes it like Enter, "scratch that" takes back what was just said (or what a command put there), "plot …" in a graph's editor adds another function, and "clear", "backspace" and "read it back" do what they say; in a text box, "scratch that" takes back the words just said. Math in a command always opens in a field to check first, so adding an equation hands-free is "add equation", the math, then "done". The strip and the announcer say what each command did. **Settings → Voice commands** turns them off, so everything said is typed.
- **The microphone is turned up for the student** (`src/voice/microphone.ts`). In Chrome 133 and newer, MathCanvas opens the microphone itself, with the browser's automatic gain and noise suppression, turns it up as far as **Settings → Mic sensitivity** says (Normal, High or Highest, with a limiter so a close voice doesn't distort; Highest by default, the only level a laptop's built-in microphone heard well from a student's seat in early testing, and settings saved at the old Normal default move up to it), and hands that to the recognizer. So a student doesn't have to lean into a laptop to be heard. Settings can also choose the microphone and test it, with a meter showing how loud the student comes through and a notch they need to reach; the same meter shows in the voice strip while listening. A turn that never got louder than about −40 dB says it was too quiet and what to change, instead of "didn't catch anything".
- **Spoken math is read by rules** (`src/voice/spokenMath.ts`, with a table of over 90 phrases in its tests): numbers in words or digits, "squared", "to the fourth", "over", "one half", "square root of", "absolute value of", "sine of", "log base 2 of", "f of x", "is less than or equal to", and "the quantity … (end quantity)" for brackets, plus the symbols recognizers type themselves (x² + 3x, y = 2x + 1). Of the recognizer's guesses, the first that reads as math is used. When nothing reads as math, the strip says which word it couldn't place and the field is left alone.
- Read-aloud never starts by itself. **Read selected** / **Read board** and **Stop** are always on screen. A strip shows the text with the current word bold, underlined and highlighted. Speed, voice and highlighting are in Settings.
- **The default voice is the most natural one the browser has**: Google's in Chrome, Microsoft's Natural voices in Edge, Enhanced or Premium voices on Apple devices. Those online voices send the words being read to Google or Microsoft, which Settings says next to the voice; voices marked "on this device" send nothing. Without the internet, an on-device voice takes over. Chrome's Google voices don't report which word they're on, so for them the highlight follows an estimate from each word's syllables, recalibrated after every sentence against how long the voice really took.
- Themes: light, dark and high contrast (7:1 or better), following the device by default (`prefers-color-scheme`, `prefers-contrast`). Text size from 100% to 200%. Fonts: Atkinson Hyperlegible (default), OpenDyslexic or the system font. Reduced motion follows the device or can be forced.
- Colors always have spoken names, and selection is shown by a border, bold text and a check mark, not color alone.
- Buttons and fields are compact like Excalidraw's, at least 36×36 px (WCAG 2.2 AA asks for 24). **Settings → Larger buttons** makes them 44×44 px, SPEC.md's touch-target size, for touch screens and students with motor needs. Both sizes are checked in e2e. (Compact by default was the project owner's choice over SPEC section 7.)
- axe-core runs in unit tests (components) and in Playwright (whole page, every theme, equations, graphs, dialogs, the math keyboard, the reading strip, phone size). Any serious or critical violation fails CI.

## Decisions and why

- **Excalidraw (MIT) instead of tldraw**, for licensing. Its built-in toolbar and menus are hidden; MathCanvas has its own floating toolbars in the same places, which drive the canvas through the adapter.
- **MathLive, Compute Engine (MIT) and JSXGraph (MIT or LGPL)** as the spec names. MathLive is given the app's own Compute Engine and fonts, and its keypress sounds are off (no audio the student didn't ask for).
- **Graph descriptions are numeric.** Functions are sampled across the view to recognize lines and parabolas and to find intercepts, so any function the Compute Engine can evaluate gets a description.
- **Vite 7 with Rollup's WASM build** (`overrides.rollup` in `package.json`). The development PC's Windows Application Control blocks the native binaries of rolldown (Vite 8) and Rollup. esbuild is allowed. The WASM build behaves the same everywhere, just a little slower to build.
- **TypeScript 6.0 and ESLint 9**: typescript-eslint doesn't support TypeScript 7 yet, and eslint-plugin-jsx-a11y doesn't support ESLint 10.
- **Everything is self-hosted.** Excalidraw's fonts are copied into `public/` (`scripts/copy-excalidraw-assets.mjs`); MathLive's and the UI fonts are bundled. An e2e test asserts the app makes no requests to other hosts, with equations, graphs and the math keyboard on screen.
- **A strict Content-Security-Policy** (`public/_headers`) makes the browser refuse to contact any other server, so "your work stays on this device" is enforced. `vite preview` sends the same headers, and any violation fails the e2e test that caused it. Graphs need `'unsafe-eval'`: the Compute Engine and JSXGraph compile typed functions to JavaScript.
- **Voice input uses the browser's own speech recognition** (the owner's choice: students on school Chromebooks often can't download an on-device language pack). In Chrome and Edge that sends the audio to Google or Microsoft while the mic is held; Settings and the privacy note say so, as SPEC section 8 asks. Firefox has no speech recognition, so its mic button is off and says why. `Permissions-Policy` allows the microphone for this site only.
- **MathCanvas hands the recognizer its own microphone where the browser allows it.** Recognizers listen to the microphone as it comes, and many laptop mics are quiet. Chrome 133 added `SpeechRecognition.start(audioTrack)`; MathCanvas checks for it by handing `start` something that isn't a track (a browser that takes tracks refuses it, any other ignores it and starts on its own microphone, which is the fallback anyway). If a recognizer fails on the track it was handed, MathCanvas stops handing it one for the rest of the visit. The microphone is opened when the mic is pressed and closed when listening ends, so it's on only while the student is talking.
- **A voice command is a whole utterance.** "Undo" on its own is a command; "undo the knot" is words. That keeps commands from firing mid-sentence without a wake word. In a math field only words that can't be math are commands ("done", "clear"), and in a text box only "scratch that" and "stop reading", since anything else could be what the student means to write. The recognizer's other guesses are tried too, so a near miss ("undue") still lands. Commands that would change the board wait while a dialog is open; "close" closes it.
- **Hold to talk** is the owner's choice; "Tap to start and stop the mic" in Settings is there for students with motor needs.
- **Cloudflare Pages, deployed from GitHub Actions** after every check passes, so a failing build never reaches students. See [docs/hosting.md](docs/hosting.md).

## Known limitations

- Excalidraw-only details that the document doesn't model (groups, locks, arrow bindings, sketchiness) persist while the page is open but are not saved or exported.
- An arrow bound to a shape doesn't follow the shape when it's moved from the outline or details panel, only when it's moved on the canvas.
- Canvas text always uses Nunito; the font setting changes the rest of the interface.
- Excalidraw shows a small link icon beside equations and graphs (it can't be turned off). Clicking it opens that object in the details panel.
- To drag a point on a graph on the canvas, or move or zoom its view by hand, edit the graph first (double-click it). Until then the graph ignores the pointer, apart from its sliders, so scrolling and drawing over it reach the board. Typed coordinates and view ranges always work. While a graph is edited, the wheel over it zooms its plane rather than scrolling the board.
- When the graph editor has room nowhere beside a graph, the board zooms out to make room, so on a small screen a large graph is drawn smaller while it's edited.
- A double-tap on a touch screen may not open the editor, depending on the browser; Enter or the details panel always work.
- A graph is see-through, so its grid, axes and curves cross over strokes drawn on it, and anything placed behind a graph shows through it.
- Finger drawing and pinch zoom are tested with Chrome's simulated touch; real touch screens are checked by hand.
- Plain text is resized by Excalidraw itself: its box always hugs the text, and a corner drag scales it by whichever direction moved further, so it can grow past the pointer the other way.
- Inequalities (y < 2x) and polar equations aren't graphed yet. An equation traced where it holds needs its two sides to differ in sign across the curve, so one that only touches 0, like (x² + y² − 25)² = 0, draws nothing; and its axis crossings are found the same way, so a curve that crosses an axis only at a point where it crosses itself isn't listed there.
- Voice input needs Chrome, Edge or Safari, and is English only (the spoken-math rules are English). On a school Chromebook, the school may have to allow the microphone. Graph sounds (SPEC item 12) are the next part of Phase 3. Spoken punctuation ("period", "new line") isn't supported yet.
- Mic sensitivity and the microphone choice need Chrome 133 or newer. Other browsers (Safari, and possibly Edge) listen to their own microphone, and Settings says so after the mic is first used; there, the microphone level is set in the device's sound settings. The sensitivity levels and the "too quiet" threshold were set from typical levels, not yet tuned with students' laptops.
- Voice commands are fixed English phrases (with common variants), not free-form requests. On the board, a sentence that happens to be exactly a command ("next") runs it; say "add text next" to type it. Moving the cursor and choosing tools by voice aren't supported; operating-system voice control (Voice Access, Voice Control) can do those.
- Spoken math follows rules, not a language model: "square root of x plus 1" is √x + 1 (say "the quantity" for more), and anything it can't place is refused rather than guessed.
- Read-aloud uses the browser's voices. With voices that don't report word positions (Chrome's Google voices), word highlighting is an estimate: it can run a word ahead or behind within a long sentence, and lines up again at the next one.
- Tool names show on hover (the browser's own tooltip), not on keyboard focus. Screen readers read the name; Settings can show names under the icons.
- End-to-end tests run in Chromium only. The manual NVDA / VoiceOver pass that SPEC.md section 7 requires before release has not been done yet.

## Testing with students

Phase 2 is the point where SPEC.md asks for sessions with students and special-ed teachers before Phase 3. The project owner chose to start Phase 3 before those sessions; they're still planned, and the guide now includes voice input. See [docs/user-testing.md](docs/user-testing.md) for a session plan and [docs/screen-reader-checklist.md](docs/screen-reader-checklist.md) for the manual NVDA / VoiceOver pass required before each release.

## Hosting

`main` is published to Cloudflare Pages as the test link, https://mathcanvas-ano.pages.dev, and every other branch gets a preview link, once CI passes. [docs/hosting.md](docs/hosting.md) covers the one-time setup, rollbacks, the security headers and what the host can see.

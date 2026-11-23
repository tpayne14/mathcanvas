# MathCanvas (working title): Accessible Math Workspace

An Excalidraw-style online whiteboard built for students with disabilities who struggle to write, draw, or read math. Students can type, speak, draw, or use switch/keyboard input, and the workspace turns any of those into equations, graphs, and notes, then reads them back.

## 1. Goals
- Let a student who cannot write by hand still work with equations, graphs, and ideas.
- Every feature works with keyboard only, screen reader, voice, or touch.
- Zero setup: open the URL and start. No accounts in v1.
- Student data stays on the device by default.

## 2. Target users
- Students with dysgraphia or motor impairments (can't write or draw precisely)
- Blind or low-vision students (screen reader, sonification)
- Students with dyslexia or dyscalculia (read-aloud, large type, step scaffolding)
- Students who need speech-to-text or text-to-speech
- Teachers and aides who set things up and review work

## 3. Design principles
1. **The document model is the source of truth, not the canvas.** The canvas is one view. A DOM-based outline view is the accessible view. Both edit the same data.
2. **Multimodal in and out.** Every object can be created by typing, voice, mouse/touch, or keyboard command, and consumed visually, by speech, or by sound.
3. **No fine motor requirement.** Everything draggable also has a keyboard or typed alternative (e.g. type the point's coordinates).
4. **Local-first and private.** No tracking, no accounts, no server storage in v1.
5. **WCAG 2.2 AA minimum.** Automated a11y tests in CI.

## 4. Tech stack
| Area | Choice | Notes |
|---|---|---|
| App | Vite + React + TypeScript | Static site, easy to host |
| Canvas/whiteboard | tldraw SDK (verify license terms for intended use) | Fallback: Excalidraw (MIT) or a custom SVG canvas. Prefer SVG over `<canvas>` so objects exist in the DOM |
| Math input/display | MathLive + MathJSON / Compute Engine | Virtual keyboard, built-in speech, LaTeX/MathJSON |
| Graphing | JSXGraph | Draggable points, sliders, function plots |
| Math speech rules | MathLive speech + (optional) Speech Rule Engine | Spoken math (MathSpeak/ClearSpeak style) |
| Text-to-speech | Web Speech API `speechSynthesis` | Adjustable rate, voice, word highlighting |
| Speech-to-text | Web Speech API `SpeechRecognition` | Chrome/Edge/Safari support varies; show clear fallback |
| Sonification | Web Audio API | Pitch follows curve value |
| State | Zustand | Single document store with undo/redo |
| Storage | IndexedDB via Dexie | Autosave locally; export/import JSON |
| Styling | Tailwind + CSS variables | Themes: light, dark, high contrast, dyslexia-friendly font |
| Tests | Vitest, Playwright, axe-core | a11y checks in CI |
| Hosting | Cloudflare Pages or Vercel | Static, free tier |

## 5. Architecture
```
Input layer ──► Command layer ──► Document store ──► Views
 typing            (one function     (typed objects:     - Canvas view
 voice              per action,       text, equation,    - Outline view (accessible tree)
 mouse/touch        e.g.              graph, shape,      - Audio view (TTS, sonification)
 keyboard shortcuts addEquation,      drawing, note)
 switch scanning    plotFunction)
```
- All input becomes a **command**. Commands are what get undone/redone and logged.
- Object types: `TextBlock`, `Equation` (MathJSON + LaTeX), `Graph` (functions, points, viewport), `Shape`, `Freehand`, `Note`.
- Each object has `id`, `position`, `label` (accessible name), and `describe()` that returns a plain-language description.

## 6. MVP scope (build in this order)

**Phase 1: Foundation**
1. Vite/React/TS project, lint, Vitest, Playwright, axe in CI.
2. Whiteboard with pan/zoom, text blocks, basic shapes, freehand, undo/redo, autosave, export/import JSON.
3. Outline panel: list of all objects, arrow-key navigation, Enter to edit, Delete to remove. Screen reader announces changes via an `aria-live` region.
4. Theme settings: high contrast, font size, dyslexia-friendly font, reduced motion.

**Phase 2: Math**
5. Equation object using MathLive. Typed and virtual-keyboard input. Show LaTeX/MathJSON.
6. Read-aloud for any object (text and equations) with adjustable speed and highlighting.
7. Graph object: type `y = 2x + 1` (or several), pan/zoom, sliders for parameters, draggable points plus typed coordinate entry.
8. Graph description: auto-generated text ("Line, slope 2, y-intercept 1, passes through (0,1) and (1,3)").

**Phase 3: Voice and sound**
9. Dictation into text blocks (speech-to-text).
10. Voice commands: "add equation", "plot y equals x squared", "read this", "undo".
11. Spoken math to equation: rule-based parser first ("x squared plus three x" becomes `x^2+3x`). Show the result for confirmation before inserting. Always editable.
12. Graph sonification: play the curve as pitch over x; keyboard keys to step along the curve with spoken (x, y).

**Phase 4: Support features**
13. Step-by-step equation solving scaffold (student does each step by typing/voice; the app checks it with the Compute Engine and gives hints).
14. Templates: number line, coordinate plane, fraction bars, tables.
15. Switch-access scanning mode and larger touch targets.
16. Optional: LLM-assisted speech-to-math via a tiny serverless function (opt-in, no student identifiers sent, no logging).

## 7. Accessibility requirements (acceptance criteria)
- Every feature reachable by keyboard alone, with visible focus and logical order.
- Every object has an accessible name and description; changes announced via live region.
- No information conveyed by color alone; contrast 4.5:1 minimum (7:1 in high-contrast theme).
- Respect `prefers-reduced-motion` and `prefers-color-scheme`.
- Touch targets at least 44x44 px; all drag actions have non-drag alternatives.
- TTS/STT controls always visible and never auto-start audio.
- axe-core passes with zero serious/critical violations; manual test with NVDA/VoiceOver before each release.

## 8. Privacy and compliance
- v1: no accounts, no analytics, all data in the browser. State this plainly in the UI.
- If cloud sync or class sharing is added later: plan for FERPA and COPPA, parental/school consent, data deletion, and a published privacy policy before launch.
- Speech recognition in some browsers sends audio to a vendor's servers. Disclose this in the UI and settings.

## 9. Testing
- Unit: command layer, MathJSON conversion, spoken-math parser (large table of phrase to expression cases).
- E2E (Playwright): create, edit, read-aloud, graph, export/import, keyboard-only flows.
- A11y: axe in CI; manual screen reader checklist.
- User testing: sessions with real students and special-ed teachers after Phase 2 and again after Phase 3. Their feedback outranks this spec.

## 10. Risks
| Risk | Mitigation |
|---|---|
| Speech-to-math is inaccurate | Always show a confirmable preview; build a big test table; add LLM option later |
| Browser speech API differences | Feature-detect, clear fallbacks, document supported browsers |
| Canvas is inaccessible | Outline view is first-class, not an afterthought |
| Whiteboard library license/limits | Check terms up front; keep canvas behind an adapter so it can be swapped |
| Scope creep | Ship Phase 1+2 and test with users before Phase 3+ |

## 11. Open questions for the owner
Answered on 23 November 2026: see the Decisions section of [docs/roadmap.md](docs/roadmap.md). In short: Algebra 1 first, motor and writing needs first, school licenses with free limited individual use, and live collaboration in Phase 4.

- Which grade levels and math topics first (e.g. Algebra 1, graphing lines)?
- Free forever, or school licensing later?
- Which disabilities to prioritize first (writing/motor vs. vision vs. dyslexia)?
- Real-time collaboration (teacher and student) needed in the first release?

## 12. First prompt for Claude Code
> Read SPEC.md. Start Phase 1: scaffold a Vite + React + TypeScript project with Vitest, Playwright, and axe-core. Build the document store and command layer first, then a whiteboard with an accessible outline view that stays in sync with the canvas. Keep the canvas behind an adapter interface. Write tests as you go and don't start Phase 2 until Phase 1 passes axe with no serious violations.

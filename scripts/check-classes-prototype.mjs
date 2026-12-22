/**
 * Automatic checks of docs/prototype/classes-prototype.html (docs/phase3-plan.md section 6): every screen and its main
 * open states, for layout (scripts/check-overlap.mjs), axe and the keyboard.
 *
 *   node scripts/check-classes-prototype.mjs            everything
 *   node scripts/check-classes-prototype.mjs layout     or: axe, keyboard, shots <folder>
 *   ONLY=live node scripts/check-classes-prototype.mjs  only the states whose name has "live" in it
 *
 * Chromium: the one in CHROMIUM_PATH (or /opt/pw-browsers/chromium), else Playwright's own. Nothing is requested from
 * outside: the fonts come from node_modules.
 */
import { existsSync, readFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "@playwright/test";
import { findLayoutProblems } from "./check-overlap.mjs";

const require = createRequire(import.meta.url);
const axeSource = require("axe-core").source;
const PROTOTYPE = new URL("../docs/prototype/classes-prototype.html", import.meta.url);
const HOME = "http://prototype.test/";

const VIEWPORTS = [
  [360, 780],
  [768, 1024],
  [1024, 768],
  [1366, 768],
  [1366, 600],
];
const TEXT = [100, 150, 200];
const SIZES = ["compact", "accessible", "largest"];

const act = (a, arg) => `[data-act="${a}"]` + (arg === undefined ? "" : `[data-arg="${arg}"]`);
/** A state to check: a screen, then what is pressed there, then any change made to the prototype's data. */
const st = (screen, name, clicks = [], patch) => ({
  screen,
  name: name ? `${screen}: ${name}` : screen,
  clicks,
  patch,
});

const QUESTION_TYPES = ["num", "multi", "graph", "steps", "table", "match", "geo", "open"];
// Every screen the prototype has; the run fails if this list and the prototype's differ.
const SCREENS =
  `class-work class-students class-people class-cards class-goals year-end read-only panel make-board make-question make-form
  make-settings make-give review class-live live-board live-question goal report report-page join join-scan join-code
  join-class student-home student-work student-one student-test student-paused student-returned student-offline license
  demo approval approval-doc my-boards`.split(/\s+/);
const STATES = [
  ...SCREENS.map((s) => st(s)),
  st("class-work", "screens menu", [act("screens")]),
  st("class-work", "settings menu", [act("look")]),
  st("class-work", "class menu", [act("classes")]),
  st("class-work", "more menu", [act("more-work")]),
  st("class-work", "marks as CSV", [act("more-work"), act("out", "grid-csv")]),
  st("class-work", "filtered", [act("set", "filter|none")]),
  st("year-end", "7 days", [act("days")]),
  st("year-end", "class work", [act("out", "work")]),
  st("class-students", "add by typing", [act("add")]),
  st("class-students", "add by typing, nothing typed", [act("add"), act("add-names")]),
  st("class-students", "add by pasting", [act("add"), act("set", "addWay|paste")]),
  st("class-students", "add from CSV", [act("add"), act("set", "addWay|csv")]),
  st("class-students", "added from CSV", [act("add"), act("set", "addWay|csv"), act("csv-file")]),
  st("class-students", "supports", [act("profile", 0)]),
  st("class-students", "row menu", [act("row-menu", 0)]),
  st("class-students", "remove", [act("row-menu", 0), act("remove-student", 0)]),
  st("class-people", "case manager", [act("person", 2)]),
  st("class-people", "add a person", [act("add-person")]),
  st("class-cards", "cards", [act("show-cards")]),
  st("class-cards", "codes", [act("show-codes")]),
  st("class-cards", "class code", [act("show-class-code")]),
  st("class-cards", "printing", [act("show-cards"), act("out", "print")]),
  st("class-goals", "add a goal", [act("add-goal")]),
  st("class-live", "paused and showing the teacher's board", [act("pause"), act("show-mine")]),
  st("class-live", "tools", [act("tools")]),
  st("live-board", "with a mark", [act("live-pen")]),
  st("live-board", "shown without a name", [act("show-anon")]),
  st("live-question", "answers", [act("send-q")]),
  st("panel", "closed", [".float " + act("float", "class")]),
  st("panel", "board panel", [], { float: "board" }),
  st("panel", "paused", [".float " + act("pause")]),
  st("panel", "command", [], { dialog: "cmd" }),
  st("make-board", "add menu", [], { dialog: "add-menu" }),
  st("make-board", "menu", [], { dialog: "menu" }),
  st("make-board", "tools menu", [], { dialog: "tools-menu" }),
  st("make-board", "view menu", [], { dialog: "view-menu" }),
  st("make-board", "question selected", [], { pick: "q0" }),
  st("make-board", "actions menu", [], { pick: "q1", dialog: "actions" }),
  st("make-board", "share a copy", [], { dialog: "share" }),
  ...QUESTION_TYPES.map((t) => st("make-board", `new ${t} question`, [], { dialog: "add-menu", add: t })),
  st("make-board", "multiple choice settings, answers kept back", [act("set", "check|hand")], {
    dialog: "question",
    q: 1,
  }),
  st("make-board", "every question", [], { allQuestions: true }),
  st("make-board", "other things added", [], { dialog: "add-menu", thing: "graph" }),
  st("make-form", "every question", [], { allQuestions: true }),
  st("make-settings", "a test", [`[data-toggle="set.test"]`]),
  st("make-give", "some students", [act("set", "give.who|some")]),
  st("make-give", "fewer questions", [act("fewer")]),
  st("make-give", "another student", [act("fewer"), act("fewer-add")]),
  st("review", "stickers", [], { pick: null, stickers: [0, 1, 2] }),
  st("review", "first step", [], { replay: 0 }),
  st("review", "done work", [], { openReview: [0, 2] }),
  st("review", "nothing handed in", [], { openReview: [8, 0] }),
  st("report", "own dates", [act("set", "rep.range|custom")]),
  st("report-page", "as IEP, everything", [], { rep: { range: "year", iep: true }, everything: true }),
  st("report-page", "text to paste", [act("out", "text")]),
  st("report-page", "CSV", [act("out", "csv")]),
  st("report-page", "Word", [act("out", "word")]),
  st("join", "shared computer", [`[data-toggle="join.shared"]`]),
  st("join-scan", "joined", [act("joined")]),
  st("join-class", "waiting", [act("ask-join")]),
  st("student-work", "checked and stuck", [], { answered: true, stuck: true }),
  st("student-work", "menu", [], { dialog: "menu" }),
  st("student-work", "calculator", [], { dialog: "calc" }),
  st("student-work", "hint", [], { dialog: "hint" }),
  st("student-work", "hand in", [], { dialog: "hand-in" }),
  ...QUESTION_TYPES.map((t, i) => st("student-one", `question ${t}`, [], { at: i })),
  st("student-test", "time hidden", [], { hideTime: true }),
  st("student-offline", "back online", [], { online: true }),
  st("license", "buying", [act("buy", "card")]),
  st("license", "school", [act("buy", "school")]),
  st("approval", "not ticked", [act("confirm-approval")]),
  st("my-boards", "full", [act("fill")]),
  st("my-boards", "delete", [act("delete-board", 1)]),
].filter((s) => !process.env.ONLY || s.name.includes(process.env.ONLY));

async function openPage(browser, [width, height]) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const fragment = readFileSync(PROTOTYPE, "utf8");
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack ?? e.message));
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (url.startsWith(HOME))
      return route.fulfill({
        contentType: "text/html; charset=utf-8",
        body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body>${fragment}</body></html>`,
      });
    const font = /fonts\.gstatic\.com\/local\/(.+)$/.exec(url);
    if (font)
      return route.fulfill({
        path: require.resolve(`@fontsource/atkinson-hyperlegible/files/${font[1]}`),
        headers: { "access-control-allow-origin": "*" },
      });
    if (url.startsWith("https://fonts.googleapis.com/css2"))
      return route.fulfill({
        contentType: "text/css",
        body: [400, 700]
          .map(
            (w) =>
              `@font-face{font-family:"Atkinson Hyperlegible";font-weight:${w};src:url(https://fonts.gstatic.com/local/atkinson-hyperlegible-latin-${w}-normal.woff2)}`,
          )
          .join(""),
      });
    return route.abort();
  });
  await page.goto(HOME);
  const fonts = await page.evaluate(async () => {
    const loaded = [
      ...(await document.fonts.load('16px "Atkinson Hyperlegible"')),
      ...(await document.fonts.load('bold 16px "Atkinson Hyperlegible"')),
    ];
    window.pristine = JSON.stringify(window.classesPrototype.state);
    return loaded.length;
  });
  if (fonts < 2) throw new Error("The font didn't load, so the measurements would be of another one.");
  const listed = await page.evaluate(() => window.classesPrototype.screens());
  if ([...listed].sort().join() !== [...SCREENS].sort().join())
    throw new Error(`The prototype's screens differ from this script's: ${listed.join(" ")}`);
  return { page, errors };
}

/** Puts the prototype back as it started, then opens the state. */
async function enter(page, state, look = {}) {
  await page.evaluate(
    ({ screen, patch, look }) => {
      const proto = window.classesPrototype;
      document.querySelector("#dlg").close();
      const fresh = JSON.parse(window.pristine);
      for (const key of Object.keys(proto.state)) if (!(key in fresh)) delete proto.state[key];
      Object.assign(proto.state, fresh);
      proto.reset();
      proto.look({ theme: "light", text: 100, size: "compact", ...look });
      // Leaving first makes the screen start over.
      proto.go(screen === "license" ? "join" : "license");
      const set = proto.state;
      if (patch?.at !== undefined) set.at = patch.at;
      if (patch?.allQuestions)
        set.qs = ["num", "multi", "graph", "steps", "table", "match", "geo", "open"].map((type) => ({
          type,
          text: "Solve two-step equations with negative numbers and check",
          answer: "x = 5",
        }));
      if (patch?.everything) for (const key of Object.keys(set.inc)) set.inc[key] = true;
      proto.go(screen);
      // Leaving the report screens forgets the IEP switch, so it is set once there.
      if (patch?.rep) Object.assign(set.rep, patch.rep);
      if (patch?.float) set.float = patch.float;
      if (patch?.pick !== undefined) set.pick = patch.pick;
      if (patch?.stickers) set.stickers = patch.stickers;
      if (patch?.replay !== undefined) set.replay = patch.replay;
      if (patch?.openReview) {
        [set.sel, set.asg] = patch.openReview;
        proto.openReview(set.sel);
      }
      if (patch?.answered)
        Object.assign(set.ans, {
          q0: "5",
          q0c: "ok",
          q1: "2",
          q1c: "no",
          q2: [[0, 1]],
          q7: "I put 4 back in.",
          q7d: true,
        });
      if (patch?.stuck) set.stuckMe = true;
      if (patch?.hideTime) set.showTime = false;
      if (patch?.online) set.offline = false;
      if (patch?.q !== undefined) set.q = patch.q;
      proto.redraw();
      if (patch?.dialog) proto.dialog(patch.dialog);
      const press = (selector) => document.querySelector(`dialog[open] ${selector}`)?.click();
      if (patch?.add) press(`[data-act="add-q"][data-arg="${patch.add}"]`);
      if (patch?.thing) press(`[data-act="add-obj"][data-arg="${patch.thing}"]`);
    },
    { screen: state.screen, patch: state.patch, look },
  );
  for (const selector of state.clicks) {
    const found = await page.evaluate((selector) => {
      const scope = document.querySelector("dialog[open]") ?? document;
      // With hardly any room a floating panel is a dialog, so the same button is found in either.
      const el = scope.querySelector(selector) ?? scope.querySelector(selector.replace(/^\.float /, ""));
      el?.focus();
      el?.click();
      return !!el;
    }, selector);
    if (!found) throw new Error(`${state.name}: nothing to press at ${selector}`);
  }
}

async function layout(browser) {
  const failures = new Map();
  let checked = 0;
  await Promise.all(
    VIEWPORTS.map(async (viewport) => {
      const { page, errors } = await openPage(browser, viewport);
      for (const state of STATES)
        for (const text of TEXT)
          for (const size of SIZES) {
            await enter(page, state, { text, size });
            checked++;
            for (const problem of await findLayoutProblems(page)) {
              const key = `${state.name} — ${problem}`;
              const where = `${viewport.join("×")} ${text}% ${size}`;
              failures.set(key, [...(failures.get(key) ?? []), where]);
            }
          }
      for (const e of errors) failures.set(`script error — ${e}`, [viewport.join("×")]);
      await page.close();
    }),
  );
  console.log(`layout: ${STATES.length} states, ${checked} checks, ${failures.size} problems`);
  for (const [problem, where] of [...failures].slice(0, Number(process.env.SHOW ?? 60)))
    console.log(
      `  ${problem}\n      at ${where.slice(0, 3).join("; ")}${where.length > 3 ? ` and ${where.length - 3} more` : ""}`,
    );
  return failures.size;
}

async function axe(browser) {
  const found = new Map();
  const lesser = new Map();
  let checked = 0;
  for (const viewport of [VIEWPORTS[3], VIEWPORTS[0]]) {
    const { page } = await openPage(browser, viewport);
    await page.addScriptTag({ content: axeSource });
    for (const theme of ["light", "dark", "hc"])
      for (const state of STATES) {
        await enter(page, state, { theme });
        const violations = await page.evaluate(async () =>
          (await window.axe.run(document, { resultTypes: ["violations"] })).violations.map((v) => ({
            id: v.id,
            impact: v.impact,
            nodes: v.nodes.slice(0, 2).map((n) => n.target.join(" ")),
          })),
        );
        checked++;
        for (const v of violations)
          (v.impact === "serious" || v.impact === "critical" ? found : lesser).set(
            `${v.id} (${v.impact}) ${v.nodes.join(", ")}`,
            `${state.name}, ${theme}, ${viewport[0]} wide`,
          );
      }
    await page.close();
  }
  console.log(`axe: ${checked} runs in 3 themes, ${found.size} serious or critical, ${lesser.size} lesser`);
  for (const [problem, where] of [...found, ...lesser].slice(0, 40)) console.log(`  ${problem}\n      in ${where}`);
  return found.size;
}

/**
 * Tab reaches every control, shows a ring round it and leaves it uncovered; dialogs keep the focus, close on Escape and
 * give it back; Enter on something on the board goes to its tools and Escape comes back.
 */
async function keyboard(browser, look, label) {
  const problems = [];
  let states = 0;
  let stops = 0;
  const { page } = await openPage(browser, VIEWPORTS[3]);
  for (const state of STATES) {
    await enter(page, state, look);
    states++;
    const wanted = await page.evaluate(() => {
      const dialog = document.querySelector("dialog[open]");
      const all = [...(dialog ?? document.querySelector("#app")).querySelectorAll("button, input, textarea, a[href]")];
      // The selected thing's bar is made anew as the selection moves; it has its own test below.
      const shown = all.filter(
        (el) =>
          el.checkVisibility({ visibilityProperty: true }) &&
          !el.disabled &&
          !el.closest("[data-selection-bar], [inert]"),
      );
      shown.forEach((el, i) => (el.dataset.kb = i));
      if (!dialog) document.activeElement?.blur();
      return shown.length;
    });
    const reached = new Set();
    // A date field takes several stops of its own, and the board and what is on it take their own.
    for (let i = 0; i < wanted * 2 + 40 && reached.size < wanted; i++) {
      await page.keyboard.press("Tab");
      const at = await page.evaluate(() => {
        const el = document.activeElement;
        const s = getComputedStyle(el);
        const dialog = document.querySelector("dialog[open]");
        const r = el.getBoundingClientRect();
        const target = el.matches("input[type=checkbox]") ? el.closest("label") : el;
        // On a board, what has the focus must be on show: its middle, or its start when it is larger than the window.
        const x = Math.min(r.left + r.width / 2, r.left + 24);
        const y = Math.min(r.top + r.height / 2, r.top + 24);
        const hit = document.querySelector(".bd") && !dialog ? document.elementFromPoint(x, y) : el;
        return {
          kb: el.dataset.kb,
          ring:
            el.matches("input[type=date]") ||
            (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2) ||
            el.matches("[data-canvas-object]"),
          covered: el.dataset.kb !== undefined && !(hit && (target.contains(hit) || el.contains(hit))),
          escaped: !!dialog && !dialog.contains(el),
          name: el.outerHTML.slice(0, 90),
        };
      });
      if (at.escaped) problems.push(`${state.name}: Tab left the dialog`);
      if (at.kb === undefined) continue;
      reached.add(at.kb);
      stops++;
      if (!at.ring) problems.push(`${state.name}: no focus ring on ${at.name}`);
      if (at.covered) problems.push(`${state.name}: the focus is hidden on ${at.name}`);
    }
    if (reached.size < wanted) problems.push(`${state.name}: Tab reached ${reached.size} of ${wanted} controls`);
    if (await page.$("dialog[open]")) {
      await page.keyboard.press("Escape");
      const after = await page.evaluate(() => ({
        open: document.querySelector("#dlg").open,
        on: document.activeElement === document.body ? "" : document.activeElement.outerHTML.slice(0, 80),
      }));
      if (after.open) problems.push(`${state.name}: Escape didn't close it`);
      else if (!after.on) problems.push(`${state.name}: focus was lost on closing`);
    }
  }
  // Opened by keyboard, a dialog gives the focus back to the very button that opened it.
  const openers = [
    ["class-work", act("look")],
    ["class-work", act("classes")],
    ["class-students", act("add")],
    ["class-students", act("profile", 2)],
    ["class-students", act("row-menu", 1)],
    ["make-board", act("add-menu")],
    ["make-board", act("menu")],
    ["class-live", act("tools")],
    ["student-work", act("hand-in")],
    ["my-boards", act("delete-board", 0)],
  ];
  let opened = 0;
  for (const [screen, selector] of openers) {
    await enter(page, st(screen), look);
    const target = await page.$(`${selector}:visible`);
    // With hardly any room some of these are only in the menu.
    if (!target) continue;
    opened++;
    await target.focus();
    await page.keyboard.press("Enter");
    const inside = await page.evaluate(() => !!document.activeElement.closest("dialog[open]"));
    await page.keyboard.press("Escape");
    const back = await page.evaluate((s) => document.activeElement.matches(s), selector);
    if (!inside) problems.push(`${screen} ${selector}: focus didn't move into the dialog`);
    if (!back) problems.push(`${screen} ${selector}: focus didn't go back to the button`);
  }
  // Something on the board: Enter for its tools, Escape back to it.
  await enter(page, st("make-board"), look);
  await page.focus('[data-obj="q0"]');
  await page.keyboard.press("Enter");
  const tools = await page.evaluate(() =>
    document.activeElement.closest("[data-selection-bar], .strip") ? document.activeElement.textContent.trim() : "",
  );
  if (!tools) problems.push("make-board: Enter on a question didn't go to its tools");
  if (await page.evaluate(() => !!document.activeElement.closest("[data-selection-bar]"))) {
    await page.keyboard.press("Escape");
    if (!(await page.evaluate(() => document.activeElement.dataset.obj === "q0")))
      problems.push("make-board: Escape didn't come back to the question");
  }
  await page.close();
  const unique = [...new Set(problems)];
  console.log(
    `keyboard (${label}): ${states} states, ${stops} controls reached by Tab, ${opened} openers, ${unique.length} problems`,
  );
  for (const p of unique.slice(0, 40)) console.log("  " + p);
  return unique.length;
}

/** Pictures for looking at by eye. */
async function shots(browser, folder) {
  mkdirSync(folder, { recursive: true });
  const sets = [
    ["wide", VIEWPORTS[3], {}],
    ["phone", [390, 780], {}],
    ["mid", VIEWPORTS[2], {}],
    ["big", VIEWPORTS[3], { text: 200, size: "largest" }],
    ["bigphone", VIEWPORTS[0], { text: 200, size: "largest" }],
    ["dark", VIEWPORTS[3], { theme: "dark" }],
    ["hc", VIEWPORTS[3], { theme: "hc" }],
    ["accessible", VIEWPORTS[2], { size: "accessible" }],
  ];
  for (const [set, viewport, look] of sets) {
    const { page } = await openPage(browser, viewport);
    for (const state of STATES) {
      await enter(page, state, look);
      await page.evaluate(() => {
        document.activeElement?.blur();
        scrollTo(0, 0);
      });
      const file = `${folder}/${set}--${state.name.replace(/[^a-z0-9]+/gi, "-")}.png`;
      await page.screenshot({ path: file, fullPage: !(await page.$("dialog[open]")) });
    }
    await page.close();
  }
  console.log(`pictures in ${folder}`);
  return 0;
}

const [only, folder] = process.argv.slice(2);
const path = process.env.CHROMIUM_PATH ?? "/opt/pw-browsers/chromium";
const browser = await chromium.launch(existsSync(path) ? { executablePath: path } : {});
let failed = 0;
if (only === "shots") failed += await shots(browser, folder ?? "test-results/classes-prototype");
else {
  if (!only || only === "layout") failed += await layout(browser);
  if (!only || only === "axe") failed += await axe(browser);
  if (!only || only === "keyboard") {
    failed += await keyboard(browser, {}, "Compact, 100%");
    failed += await keyboard(browser, { text: 200, size: "largest" }, "Largest, 200%");
  }
}
await browser.close();
process.exit(failed ? 1 : 0);

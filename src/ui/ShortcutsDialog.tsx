import { Search } from "lucide-react";
import { useRef, useState } from "react";
import { useSettings } from "../settings/settings";
import { VOICE_COMMANDS } from "../voice/commands";
import { Dialog, SegmentedControl, Tooltip } from "./base";
import { EDITOR_HINTS, EDITORS, type EditorKind } from "./hints";
import { TOOL_INFO, TOOLS } from "./tools";

/**
 * The shortcuts list (docs/dialogs-plan.md, step 2): the tools' keys come from `TOOL_INFO` and the
 * editors' from the key hints (`hints.ts`), so this list and the hint line at the top of the board never
 * disagree. `shortcuts.test.tsx` checks every tool key and every editor key is here.
 */

export type ShortcutsView = "keys" | "voice";

/** One shortcut: what it does and the key or keys (alternatives), each written "Ctrl + Z" (caps split on " + "). */
interface Shortcut {
  what: string;
  keys: string[];
  /** A longer explanation, shown under it. */
  detail?: string;
}

// Short rows, one line each, as the design draws them (the canvas's Shortcuts artboard): the longer word is
// `detail`, read by screen readers and shown on hover, and found by the search.
const EVERYWHERE: Shortcut[] = [
  {
    what: "What would you like to do?",
    keys: ["/"],
    detail: "Type a command, an equation or a tool. Ctrl + K works too, away from the canvas and outline.",
  },
  { what: "Talk", keys: ["Shift + Space"], detail: "Hold it and say words, math or a voice command." },
  { what: "Undo", keys: ["Ctrl + Z"] },
  { what: "Redo", keys: ["Ctrl + Y"], detail: "Ctrl + Shift + Z works too." },
  {
    what: "Next area",
    keys: ["F6"],
    detail:
      "Moves the focus between the board, the tool dock, the command box, the top bar and the open panels. Shift + F6 goes back. Say “go to the toolbar” to jump to one.",
  },
  {
    what: "Move around the board",
    keys: ["Arrows"],
    detail:
      "With nothing selected. Add Shift to move further. With something selected the arrows nudge it instead: press Escape first to move around again.",
  },
  { what: "Straight, or at 45°", keys: ["Shift + drag"], detail: "With a shape or line tool." },
  {
    what: "Next or previous page",
    keys: ["Alt + Page Down", "Alt + Page Up"],
    detail: "On a board with more than one page. Each page is read out as you arrive. The page bar's menu adds pages.",
  },
  { what: "Show or hide the grid", keys: ["Ctrl + '"] },
  { what: "Turn off snapping to the grid for one drag", keys: ["Alt + drag"] },
  { what: "This list", keys: ["?"] },
];

const OUTLINE: Shortcut[] = [
  { what: "Move between objects", keys: ["Arrows"], detail: "Shift + arrows adds to the selection." },
  { what: "Select or unselect", keys: ["Space"] },
  { what: "Edit its details", keys: ["Enter"] },
  { what: "Rename", keys: ["F2"] },
  { what: "Move it 10 steps", keys: ["Alt + Arrows"], detail: "Add Shift for 1 step." },
];

const SELECTED: Shortcut[] = [
  {
    what: "Edit it",
    keys: ["Enter"],
    detail: "An equation or graph edits on the board; a geometry opens in Geometry mode. Double-click does the same.",
  },
  { what: "Delete it", keys: ["Delete"] },
  {
    what: "Nudge it",
    keys: ["Arrows"],
    detail: "Add Shift to nudge it further. Each press is said aloud, and a run of presses is one undo step.",
  },
  { what: "Duplicate", keys: ["Ctrl + D"] },
  { what: "Lock or unlock", keys: ["Ctrl + Shift + L"], detail: "Locked objects stay put and clicks go through them." },
  { what: "Bring forward", keys: ["Ctrl + ]"], detail: "Add Shift to bring it to the front." },
  { what: "Send backward", keys: ["Ctrl + ["], detail: "Add Shift to send it to the back." },
  { what: "Copy its style", keys: ["Ctrl + Alt + C"] },
  { what: "Paste a style", keys: ["Ctrl + Alt + V"] },
  {
    what: "Link it",
    keys: ["Ctrl + K"],
    detail: "To a web address. Ctrl + click on the canvas opens a link.",
  },
  {
    what: "Jump to a special point",
    keys: ["]", "["],
    detail:
      "On a selected graph's sound slider in Details: the next or previous intercept or turning point. The arrow keys step along the curve from there.",
  },
  { what: "Its menu", keys: ["Shift + F10"], detail: "Or right-click, or the Menu key: everything you can do to it." },
  {
    what: "Bold",
    keys: ["Ctrl + B"],
    detail: "In text, on the canvas or while typing it. Ctrl + I italics, Ctrl + U underline.",
  },
  { what: "Italic", keys: ["Ctrl + I"] },
  { what: "Underline", keys: ["Ctrl + U"] },
];

const EDITOR_NAMES: Record<EditorKind, string> = {
  text: "Editing text",
  note: "Editing a sticky note",
  glossaryCard: "Glossary card",
  formula: "Editing a formula",
  system: "Editing a system",
  table: "Editing a table",
  gridMath: "Writing grid math",
  gridMove: "Moving a grid math term",
  graph: "Editing a graph",
  tiles: "Algebra tiles",
  xbox: "X-box",
  calculator: "Calculator",
  question: "A question box",
  sticker: "A sticker",
};

/** The modes' own keys, as paragraphs. */
const MODES: Shortcut[] = [
  {
    what: "Interactive graphing",
    keys: [],
    detail:
      "S: Select. M: Move and zoom. 1, 2, 3…: the pieces in the sidebar. Enter on a piece in the sidebar puts one in the middle; Tab to a piece, then arrow keys move it a gridline (Shift: 5 at a time), Enter opens its options, Delete removes it. Ctrl + A selects every piece; Delete or Backspace removes what's selected. Escape: back to Select, then Done.",
  },
  {
    what: "Geometry mode",
    keys: [],
    detail:
      "S: Select. M: Move and zoom. 1–4: Triangle, Quadrilateral, Pentagon, Hexagon. 5: Polygon. 6: More shapes (ready-made shapes with whole-number sides). 7: Measure (pick two points for a distance, three for an angle). 8: Construct (midpoints, bisectors, parallel and perpendicular lines; then Tab to a point or a side's middle and press Enter to pick it). C: coordinates beside each point. O: Circle (Tab to its edge, then arrow keys change its radius). 9: Line (tap two points it goes through; Enter puts one across the middle). L and A: side lengths and angles written on the shapes selected (or all), or taken off. R: Reset angles, E: Reset sides, W: Snap to whole sides, for the shape selected (or the only one). Enter on a shape in the sidebar puts one in the middle; Enter on Polygon starts one at a cursor (arrow keys move it, Enter puts a corner there, Enter on the first corner closes it, Backspace takes one back). Tab to a shape, a corner or the middle of a side: arrow keys move it a gridline (Shift: 5), Enter opens the shape's options, Delete removes the shape. Tab to a measurement written on a shape: Enter to type a length or an angle (the shape changes to fit), hide it, or write something else in its place; Delete hides it. With Move and zoom, arrow keys move the view and + and − zoom. Ctrl + A selects every shape. Escape: back to Select, then Done.",
  },
  {
    what: "Ctrl (⌘ on a Mac), held in Geometry mode",
    keys: [],
    detail: "Switches whole-number sides on or off while it's held, mid-drag too (and for arrow keys on a corner).",
  },
  {
    what: "Ctrl and Alt (⌘ and Option on a Mac), held in Geometry mode",
    keys: [],
    detail: "A corner of a kept shape (a rectangle, a rhombus…) moves on its own, and the shape is freed.",
  },
  {
    what: "Ctrl (⌘ on a Mac), held while dragging a point or line",
    keys: [],
    detail:
      "Turns snapping to the gridlines off, so it goes just where you let go (Interactive graphing, and points in the graph editor).",
  },
];

const caps = (combo: string) => combo.split(" + ");

/** A key cap, as the design draws it: 28px tall, a hairline edge, the surface fill, bold. */
const CAP =
  "inline-flex h-7 min-w-7 items-center justify-center rounded-(--mc-radius-sm) border border-solid border-line bg-surface px-2 font-sans text-(length:--mc-text-sm) font-bold text-fg";

function Keys({ keys }: { keys: readonly string[] }) {
  return (
    <span className="flex items-center justify-end gap-1 whitespace-nowrap">
      {keys.map((combo, i) => (
        <span key={combo} className="flex items-center gap-1">
          {i > 0 ? <span className="text-(length:--mc-text-sm) text-muted">or</span> : null}
          {caps(combo).map((k) => (
            <kbd key={k} className={CAP}>
              {k}
            </kbd>
          ))}
        </span>
      ))}
    </span>
  );
}

function Rows({ rows }: { rows: readonly Shortcut[] }) {
  return (
    <dl className="m-0 flex flex-col gap-2 text-[0.9375rem]">
      {rows.map((r) => (
        // Each row its own grid, so a long key in one row doesn't squeeze every other row's words.
        <div key={r.what + r.keys.join()} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4">
          <Tooltip label={r.detail}>
            <dt>
              {r.what}
              {r.detail ? <span className="sr-only">. {r.detail}</span> : null}
            </dt>
          </Tooltip>
          <dd className="m-0">{r.keys.length ? <Keys keys={r.keys} /> : null}</dd>
        </div>
      ))}
    </dl>
  );
}

const matches = (query: string, ...texts: string[]) => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = texts.join(" ").toLowerCase();
  return words.every((w) => hay.includes(w));
};

function Column({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="m-0 text-(length:--mc-text-sm) font-bold text-muted">{title}</h3>
      {children}
    </section>
  );
}

export function ShortcutsDialog({
  open,
  onClose,
  view: givenView = "keys",
  onSettings,
}: {
  open: boolean;
  onClose(): void;
  /** Which view opens first (“what can I say” opens Voice commands). */
  view?: ShortcutsView;
  /** Opens Settings, Keys and shortcuts, where single-letter keys are turned off. */
  onSettings?(): void;
}) {
  const letters = useSettings((s) => s.letterShortcuts);
  const commands = useSettings((s) => s.voiceCommands);
  // Focus starts on the list, not the search field, so a spoken “close” or “add equation” isn't typed into it.
  const start = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<ShortcutsView>(givenView);
  const [query, setQuery] = useState("");
  // A fresh look each time it opens (set while rendering, as React advises, not in an effect).
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setView(givenView);
      setQuery("");
    }
  }

  const tools = TOOLS.map((t): Shortcut => ({
    what: TOOL_INFO[t].label,
    keys: [TOOL_INFO[t].key],
    detail: TOOL_INFO[t].hint,
  }));
  tools.push({
    what: "Drag points, or Geometry",
    keys: ["I"],
    detail: "Interactive graphing for the selected graph, or Geometry mode for the selected geometry.",
  });
  const pick = (rows: Shortcut[]) => rows.filter((r) => matches(query, r.what, r.detail ?? "", r.keys.join(" ")));
  const toolRows = letters ? pick(tools) : [];
  const everywhere = pick(EVERYWHERE);
  const selected = pick(SELECTED);
  const outline = pick(OUTLINE);
  const modes = pick(MODES);
  const editors = EDITORS.map((e) => ({
    e,
    parts: EDITOR_HINTS[e].filter((p) => matches(query, EDITOR_NAMES[e], p.key ?? "", p.text)),
  })).filter((x) => x.parts.length > 0);
  const none =
    !toolRows.length && !everywhere.length && !outline.length && !selected.length && !modes.length && !editors.length;

  const voiceGroups = VOICE_COMMANDS.map((g) => ({
    where: g.where,
    rows: g.rows.filter(([say, what]) => matches(query, g.where, say, what)),
  })).filter((g) => g.rows.length > 0);

  const column = "flex min-w-0 flex-col gap-6 px-6 py-5";
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Keyboard shortcuts"
      size="xl"
      initialFocus={start}
      closeOnBackdrop
      headerExtras={
        <>
          <label className="flex h-(--mc-size-target) w-75 items-center gap-2 rounded-(--mc-radius) bg-surface ps-2.5 pe-2 max-md:order-last max-md:w-full">
            <Search size={18} aria-hidden="true" className="shrink-0 text-muted" />
            <input
              className="min-h-(--mc-size-target) min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-muted"
              aria-label="Find a shortcut"
              placeholder="Find a shortcut"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <SegmentedControl
            label="Show"
            value={view}
            onValueChange={setView}
            options={[
              { value: "keys", label: "Keys" },
              { value: "voice", label: "Voice commands" },
            ]}
          />
        </>
      }
      footer={
        <p className="m-0 me-auto text-(length:--mc-text-sm) text-muted">
          The same keys show at the top of the board as you work.{" "}
          {onSettings ? (
            <button type="button" className="cursor-pointer text-fg underline" onClick={onSettings}>
              Turn single-letter keys off in Settings
            </button>
          ) : null}
        </p>
      }
    >
      <div ref={start} tabIndex={-1} className="h-full outline-none" aria-label="Shortcuts" role="group">
        {view === "keys" ? (
          <div
            className="grid min-h-full divide-line md:grid-cols-3 md:divide-x max-md:divide-y"
            data-testid="key-list"
          >
            <div className={column}>
              <Column title="Tools">
                {letters ? (
                  <Rows rows={toolRows} />
                ) : (
                  <p className="m-0 text-muted">Single-letter tool shortcuts are off. Turn them on in Settings.</p>
                )}
              </Column>
            </div>
            <div className={column}>
              {everywhere.length ? (
                <Column title="Everywhere">
                  <Rows rows={everywhere} />
                </Column>
              ) : null}
              {outline.length ? (
                <Column title="In the outline">
                  <Rows rows={outline} />
                </Column>
              ) : null}
            </div>
            <div className={column}>
              {selected.length ? (
                <Column title="With something selected">
                  <Rows rows={selected} />
                </Column>
              ) : null}
              {editors.map(({ e, parts }) => (
                <Column key={e} title={EDITOR_NAMES[e]}>
                  <Rows
                    rows={parts.map((p) => ({
                      what: p.text.charAt(0).toUpperCase() + p.text.slice(1),
                      keys: p.key ? [p.key.replace("+", " + ")] : [],
                    }))}
                  />
                </Column>
              ))}
              {modes.length ? (
                <Column title="In the modes">
                  {modes.map((m) => (
                    <details key={m.what} className="text-[0.9375rem]">
                      <summary className="cursor-pointer">{m.what}</summary>
                      <p className="m-0 mt-2 text-(length:--mc-text-sm) leading-snug text-muted">{m.detail}</p>
                    </details>
                  ))}
                </Column>
              ) : null}
            </div>
            {none ? <p className="m-0 px-6 py-5 md:col-span-3">No shortcut matches “{query}”.</p> : null}
          </div>
        ) : (
          <div className="flex flex-col gap-6 px-6 py-5" data-testid="voice-commands">
            <p className="m-0 text-muted">
              {commands
                ? "Hold the mic (or Shift + Space) and say one of these on its own. Anything else is typed as words, or as math in a math field."
                : "Voice commands are off, so everything you say is typed. Turn them on in Settings."}
            </p>
            <div className="grid gap-x-10 gap-y-6 md:grid-cols-2">
              {voiceGroups.map((group) => (
                <Column key={group.where} title={group.where}>
                  <dl className="m-0 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-4 gap-y-2 text-[0.9375rem]">
                    {group.rows.map(([say, what]) => (
                      <div key={say} className="contents">
                        <dt className="font-bold">{say}</dt>
                        <dd className="m-0 text-muted">{what}</dd>
                      </div>
                    ))}
                  </dl>
                </Column>
              ))}
            </div>
            {!voiceGroups.length ? <p className="m-0">No voice command matches “{query}”.</p> : null}
          </div>
        )}
      </div>
    </Dialog>
  );
}

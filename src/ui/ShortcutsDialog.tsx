import { Search } from "lucide-react";
import { useRef, useState } from "react";
import { useSettings } from "../settings/settings";
import { VOICE_COMMANDS } from "../voice/commands";
import { Dialog, SegmentedControl } from "./base";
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

const EVERYWHERE: Shortcut[] = [
  {
    what: "What do you want to do?",
    keys: ["/", "Ctrl + K"],
    detail: "Type a command, an equation or a tool. Ctrl + K works away from the canvas and outline.",
  },
  {
    what: "Talk",
    keys: ["Shift + Space"],
    detail: "Hold it and say words, math or a voice command (Settings can turn this off).",
  },
  { what: "Undo", keys: ["Ctrl + Z"] },
  { what: "Redo", keys: ["Ctrl + Y", "Ctrl + Shift + Z"] },
  { what: "Jump between the toolbar, canvas, outline and details", keys: ["F6", "Shift + F6"] },
  { what: "This list", keys: ["?"] },
  { what: "Show or hide a grid", keys: ["Ctrl + '"] },
  {
    what: "Move around the board",
    keys: ["Arrows"],
    detail: "On the canvas with nothing selected. Add Shift to move further.",
  },
  { what: "Draw level, upright or at 45°", keys: ["Shift + drag"], detail: "With a shape or line tool." },
];

const SELECTED: Shortcut[] = [
  {
    what: "Edit it",
    keys: ["Enter"],
    detail:
      "An equation or graph edits on the board; a geometry opens in Geometry mode. Double-click or double-tap does the same.",
  },
  { what: "Delete it", keys: ["Delete"] },
  { what: "Nudge it", keys: ["Arrows"], detail: "In the outline, Alt + arrows move it 10 steps (add Shift for 1)." },
  { what: "Duplicate", keys: ["Ctrl + D"] },
  { what: "Lock or unlock", keys: ["Ctrl + Shift + L"], detail: "Locked objects stay put and clicks go through them." },
  { what: "Bring forward, send backward", keys: ["Ctrl + ]", "Ctrl + ["], detail: "Add Shift for the front or back." },
  { what: "Copy and paste styles", keys: ["Ctrl + Alt + C", "Ctrl + Alt + V"] },
  {
    what: "Link it to a web address",
    keys: ["Ctrl + K"],
    detail: "Canvas or outline, one object selected. Ctrl + click on the canvas opens a link.",
  },
  { what: "Everything you can do to it", keys: ["Right-click", "Shift + F10", "Menu"] },
  {
    what: "Bold, italics, underline",
    keys: ["Ctrl + B", "Ctrl + I", "Ctrl + U"],
    detail: "In text, on the canvas or while typing it.",
  },
  {
    what: "Outline: move, select, rename",
    keys: ["Arrows", "Space", "F2"],
    detail:
      "Arrows move between objects (Shift adds to the selection), Space selects, Enter edits details, F2 renames.",
  },
];

const EDITOR_NAMES: Record<EditorKind, string> = {
  text: "Editing text",
  formula: "Editing a formula",
  table: "Editing a table",
  graph: "Editing a graph",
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

function Keys({ keys }: { keys: readonly string[] }) {
  return (
    <span className="flex flex-wrap items-center justify-end gap-x-1 gap-y-1">
      {keys.map((combo, i) => (
        <span key={combo} className="flex items-center gap-1">
          {i > 0 ? <span className="text-(color:--mc-muted)">or</span> : null}
          {caps(combo).map((k) => (
            <kbd
              key={k}
              className="inline-block min-w-7 rounded-(--mc-radius-sm) border border-(color:--mc-border) bg-(color:--mc-surface) px-2 py-0.5 text-center font-sans text-(length:--mc-text-sm) text-(color:--mc-fg)"
            >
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
    <dl className="flex flex-col gap-3">
      {rows.map((r) => (
        <div key={r.what + r.keys.join()} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5">
          <dt>{r.what}</dt>
          <dd className="justify-self-end">{r.keys.length ? <Keys keys={r.keys} /> : null}</dd>
          {r.detail ? (
            <dd className="col-span-2 text-(length:--mc-text-sm) text-(color:--mc-muted)">{r.detail}</dd>
          ) : null}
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
      <h3 className="text-(length:--mc-text-base) font-bold">{title}</h3>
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
    what: "Interactive graphing or Geometry mode",
    keys: ["I"],
    detail: "For the selected graph, or the selected geometry.",
  });
  const pick = (rows: Shortcut[]) => rows.filter((r) => matches(query, r.what, r.detail ?? "", r.keys.join(" ")));
  const toolRows = letters ? pick(tools) : [];
  const everywhere = pick(EVERYWHERE);
  const selected = pick(SELECTED);
  const modes = pick(MODES);
  const editors = EDITORS.map((e) => ({
    e,
    parts: EDITOR_HINTS[e].filter((p) => matches(query, EDITOR_NAMES[e], p.key ?? "", p.text)),
  })).filter((x) => x.parts.length > 0);
  const none = !toolRows.length && !everywhere.length && !selected.length && !modes.length && !editors.length;

  const voiceGroups = VOICE_COMMANDS.map((g) => ({
    where: g.where,
    rows: g.rows.filter(([say, what]) => matches(query, g.where, say, what)),
  })).filter((g) => g.rows.length > 0);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Keyboard shortcuts"
      size="xl"
      initialFocus={start}
      closeOnBackdrop
      bodyClassName="flex flex-col gap-4"
      footer={
        <p className="mr-auto text-(length:--mc-text-sm) text-(color:--mc-muted)">
          The same keys show at the top of the board as you work.{" "}
          {onSettings ? (
            <button type="button" className="underline" onClick={onSettings}>
              Turn single-letter keys off in Settings
            </button>
          ) : null}
        </p>
      }
    >
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex min-w-60 flex-1 items-center gap-2 rounded-(--mc-radius-md) border border-(color:--mc-border) px-3">
          <Search size={18} aria-hidden="true" />
          <input
            className="min-h-(--mc-size-target) w-full bg-transparent outline-none"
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
      </div>
      <div ref={start} tabIndex={-1} className="outline-none" aria-label="Shortcuts" role="group">
        {view === "keys" ? (
          <div className="grid gap-6 md:grid-cols-3" data-testid="key-list">
            <div className="flex flex-col gap-6">
              {letters ? (
                toolRows.length ? (
                  <Column title="Tools">
                    <Rows rows={toolRows} />
                  </Column>
                ) : null
              ) : (
                <Column title="Tools">
                  <p className="text-(color:--mc-muted)">
                    Single-letter tool shortcuts are off. Turn them on in Settings.
                  </p>
                </Column>
              )}
            </div>
            <div className="flex flex-col gap-6">
              {everywhere.length ? (
                <Column title="Everywhere">
                  <Rows rows={everywhere} />
                </Column>
              ) : null}
            </div>
            <div className="flex flex-col gap-6">
              {selected.length ? (
                <Column title="With something selected">
                  <Rows rows={selected} />
                </Column>
              ) : null}
              {editors.map(({ e, parts }) => (
                <Column key={e} title={EDITOR_NAMES[e]}>
                  <Rows rows={parts.map((p) => ({ what: p.text, keys: p.key ? [p.key.replace("+", " + ")] : [] }))} />
                </Column>
              ))}
              {modes.length ? (
                <Column title="In the modes">
                  <Rows rows={modes} />
                </Column>
              ) : null}
            </div>
            {none ? <p className="md:col-span-3">No shortcut matches “{query}”.</p> : null}
          </div>
        ) : (
          <div className="flex flex-col gap-4" data-testid="voice-commands">
            {commands ? (
              <p className="text-(color:--mc-muted)">
                Hold the mic (or Shift + Space) and say one of these on its own. Anything else is typed as words, or as
                math in a math field.
              </p>
            ) : (
              <p className="text-(color:--mc-muted)">
                Voice commands are off, so everything you say is typed. Turn them on in Settings.
              </p>
            )}
            {voiceGroups.map((group) => (
              <Column key={group.where} title={group.where}>
                <dl className="grid grid-cols-1 gap-x-6 gap-y-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                  {group.rows.map(([say, what]) => (
                    <div key={say} className="contents">
                      <dt className="font-semibold">{say}</dt>
                      <dd>{what}</dd>
                    </div>
                  ))}
                </dl>
              </Column>
            ))}
            {!voiceGroups.length ? <p>No voice command matches “{query}”.</p> : null}
          </div>
        )}
      </div>
    </Dialog>
  );
}

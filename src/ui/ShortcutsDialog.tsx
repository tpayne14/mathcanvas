import { useSettings } from "../settings/settings";
import { VOICE_COMMANDS } from "../voice/commands";
import { Modal } from "./Modal";
import { TOOL_INFO, TOOLS } from "./tools";

const SHORTCUTS: [string, string][] = [
  [
    "/ (outside a field), or Ctrl + K away from the canvas and outline",
    "Open “What do you want to do?”: type a command, an equation or a tool",
  ],
  ["Ctrl + Z", "Undo"],
  ["Ctrl + Y or Ctrl + Shift + Z", "Redo"],
  ["F6 / Shift + F6", "Jump between the toolbar, canvas, outline and details"],
  ["Arrow keys (outline)", "Move between objects"],
  ["Shift + arrow keys (outline)", "Select more than one object"],
  ["Space (outline)", "Select or unselect the object"],
  ["Enter (outline)", "Edit the object's details"],
  ["F2 (outline)", "Rename the object"],
  ["Delete (outline)", "Delete the selected objects"],
  ["Alt + arrow keys (outline)", "Move the object 10 steps (add Shift for 1 step)"],
  ["Arrow keys (canvas, nothing selected)", "Move around the board (add Shift to move further)"],
  ["Enter (canvas, an equation or graph selected)", "Edit it on the board (or double-click or double-tap it)"],
  ["Enter (canvas, a geometry selected)", "Open it in Geometry mode (or double-click or double-tap it)"],
  ["Ctrl + K (canvas or outline, one object selected)", "Link it to a web address, in its details"],
  ["Ctrl + click (canvas)", "Open what an object links to, in a new tab"],
  ["Right-click, Shift + F10 or the Menu key (canvas)", "Everything you can do to what's selected, as in Excalidraw"],
  ["Ctrl + Shift + L (canvas)", "Lock or unlock what's selected: locked objects stay put and clicks go through them"],
  ["Ctrl + D (canvas)", "Duplicate what's selected"],
  ["Ctrl + ] and Ctrl + [ (canvas)", "Bring forward and send backward (add Shift: to the front or back)"],
  ["Ctrl + Alt + C and Ctrl + Alt + V (canvas)", "Copy and paste styles"],
  ["Ctrl + ' (canvas)", "Show or hide a grid on the board"],
  ["Ctrl + B, Ctrl + I, Ctrl + U (text, on the canvas or while typing it)", "Bold, italics, underline"],
  ["Click or drag with the Text tool", "Click: text as wide as you type. Drag: a text box its lines wrap in"],
  [
    "Editing a table (Tab, Enter, Esc)",
    "Tab: next cell. Enter: next row (a new one at the bottom). Arrow keys: move between cells, at the text's edge. Ctrl + Enter: insert a row below. Ctrl + Shift + Backspace: delete the row. Esc: done",
  ],
  ["Shift + drag (canvas, a shape or line tool)", "Squares, circles, and lines level, upright or at 45°"],
  ["Shift + Space (hold)", "Talk: say words, math into a math field, or a voice command (Settings can turn this off)"],
  [
    "Interactive graphing",
    "S: Select. M: Move and zoom. 1, 2, 3…: the pieces in the sidebar. Enter on a piece in the sidebar puts one in the middle; Tab to a piece, then arrow keys move it a gridline (Shift: 5 at a time), Enter opens its options, Delete removes it. Ctrl + A selects every piece; Delete or Backspace removes what's selected. Escape: back to Select, then Done.",
  ],
  [
    "Geometry mode",
    "S: Select. M: Move and zoom. 1–4: Triangle, Quadrilateral, Pentagon, Hexagon. 5: Polygon. 6: More shapes (ready-made shapes with whole-number sides). 7: Measure (pick two points for a distance, three for an angle). 8: Construct (midpoints, bisectors, parallel and perpendicular lines; then Tab to a point or a side's middle and press Enter to pick it). C: coordinates beside each point. O: Circle (Tab to its edge, then arrow keys change its radius). 9: Line (tap two points it goes through; Enter puts one across the middle). L and A: side lengths and angles written on the shapes selected (or all), or taken off. R: Reset angles, E: Reset sides, W: Snap to whole sides, for the shape selected (or the only one). Enter on a shape in the sidebar puts one in the middle; Enter on Polygon starts one at a cursor (arrow keys move it, Enter puts a corner there, Enter on the first corner closes it, Backspace takes one back). Tab to a shape, a corner or the middle of a side: arrow keys move it a gridline (Shift: 5), Enter opens the shape's options, Delete removes the shape. Tab to a measurement written on a shape: Enter to type a length or an angle (the shape changes to fit), hide it, or write something else in its place; Delete hides it. With Move and zoom, arrow keys move the view and + and − zoom. Ctrl + A selects every shape. Escape: back to Select, then Done.",
  ],
  [
    "Ctrl (⌘ on a Mac), held in Geometry mode",
    "Switches whole-number sides on or off while it's held, mid-drag too (and for arrow keys on a corner)",
  ],
  [
    "Ctrl and Alt (⌘ and Option on a Mac), held in Geometry mode",
    "A corner of a kept shape (a rectangle, a rhombus…) moves on its own, and the shape is freed",
  ],
  [
    "Ctrl (⌘ on a Mac), held while dragging a point or line",
    "Turns snapping to the gridlines off, so it goes just where you let go (Interactive graphing, and points in the graph editor)",
  ],
];

function ShortcutList({ rows }: { rows: readonly (readonly [string, string])[] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
      {rows.map(([keys, what]) => (
        <div key={keys} className="contents">
          <dt className="font-semibold">{keys}</dt>
          <dd>{what}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const letters = useSettings((s) => s.letterShortcuts);
  const commands = useSettings((s) => s.voiceCommands);
  return (
    <Modal open={open} title="Keyboard shortcuts and voice commands" onClose={onClose}>
      <section className="flex flex-col gap-2">
        <h3 className="text-lg font-bold">Tools</h3>
        {letters ? (
          <>
            <p className="text-muted">
              Press a tool's first letter while you're on the canvas or the toolbar. ? shows this list.
            </p>
            <ShortcutList
              rows={[
                ...TOOLS.map((t): [string, string] => [
                  TOOL_INFO[t].key,
                  `${TOOL_INFO[t].label}: ${TOOL_INFO[t].hint}`,
                ]),
                ["I", "Interactive graphing for the selected graph, or Geometry mode for the selected geometry"],
              ]}
            />
          </>
        ) : (
          <p className="text-muted">Single-letter tool shortcuts are off. Turn them on in Settings.</p>
        )}
      </section>
      <section className="flex flex-col gap-2">
        <h3 className="text-lg font-bold">Everywhere</h3>
        <ShortcutList rows={SHORTCUTS} />
      </section>
      <section className="flex flex-col gap-2" data-testid="voice-commands">
        <h3 className="text-lg font-bold">Voice commands</h3>
        {commands ? (
          <>
            <p className="text-muted">
              Hold the mic (or Shift + Space) and say one of these on its own. Anything else is typed as words, or as
              math in a math field.
            </p>
            {VOICE_COMMANDS.map((group) => (
              <section key={group.where} className="flex flex-col gap-1">
                <h4 className="font-bold">{group.where}</h4>
                <ShortcutList rows={group.rows} />
              </section>
            ))}
          </>
        ) : (
          <p className="text-muted">
            Voice commands are off, so everything you say is typed. Turn them on in Settings.
          </p>
        )}
      </section>
    </Modal>
  );
}

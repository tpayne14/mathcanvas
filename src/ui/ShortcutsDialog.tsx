import { useSettings } from "../settings/settings";
import { Modal } from "./Modal";
import { TOOL_INFO, TOOLS } from "./tools";

const SHORTCUTS: [string, string][] = [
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
  ["Enter (canvas, an equation or graph selected)", "Edit it on the board (or double-click it)"],
  ["Shift + Space (hold)", "Talk: say words, or math into a math field (Settings can turn this off)"],
];

function ShortcutList({ rows }: { rows: readonly [string, string][] }) {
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
  return (
    <Modal open={open} title="Keyboard shortcuts" onClose={onClose}>
      <section className="flex flex-col gap-2">
        <h3 className="text-lg font-bold">Tools</h3>
        {letters ? (
          <>
            <p className="text-muted">
              Press a tool's first letter while you're on the canvas or the toolbar. ? shows this list.
            </p>
            <ShortcutList rows={TOOLS.map((t) => [TOOL_INFO[t].key, `${TOOL_INFO[t].label}: ${TOOL_INFO[t].hint}`])} />
          </>
        ) : (
          <p className="text-muted">Single-letter tool shortcuts are off. Turn them on in Settings.</p>
        )}
      </section>
      <section className="flex flex-col gap-2">
        <h3 className="text-lg font-bold">Everywhere</h3>
        <ShortcutList rows={SHORTCUTS} />
      </section>
    </Modal>
  );
}

import { FileUp, Layers, ArrowDown, ArrowUp, ChevronLeft, ChevronRight, FilePlus2, Pencil, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { Button, ButtonGroup, Dialog, Field, Menu, type MenuItem } from "./base";
import type { WorkspaceActions } from "../doc/actions";
import { TEMPLATES } from "../doc/templates";
import { useSettings } from "../settings/settings";
import { openWorksheetPicker } from "./worksheetPicker";
import { registerRenamePageHandler } from "./pageRequest";
import { PAGE_NAME_MAX, type ObjectId, type Page } from "../doc/types";

export interface PageControlsProps {
  /** The board's pages, in order (always at least one). */
  pages: readonly Page[];
  /** The page being looked at (one of `pages`). */
  current: ObjectId;
  actions: Pick<WorkspaceActions, "goToPage" | "addPage" | "renamePage" | "deletePage" | "movePage" | "addTemplate">;
}

/** Where the page being looked at is, and what it is called, for a button's name: "Warm-up, page 2 of 3". */
function describePage({ pages, current }: PageControlsProps) {
  const at = Math.max(
    0,
    pages.findIndex((p) => p.id === current),
  );
  const place = `Page ${at + 1} of ${pages.length}`;
  const name = pages[at]?.name.trim() ?? "";
  return { at, place, name, label: name ? `${name}, ${place.toLowerCase()}` : place };
}

/** What a page says in the list: its place as an ordered list, then its name ("1. Warm-up", "3. Page 3"). */
const listName = (pages: readonly Page[], i: number) => `${i + 1}. ${pages[i]!.name.trim() || `Page ${i + 1}`}`;

/** What a page is called aloud, and in a dialog's words: its place, then its name ("Page 2, Warm-up", "Page 3"). */
const spokenName = (pages: readonly Page[], i: number) =>
  pages[i]!.name.trim() ? `Page ${i + 1}, ${pages[i]!.name.trim()}` : `Page ${i + 1}`;

/** The dialog that names a page: Enter saves it, an empty name takes the name off. */
function NamePageDialog(props: { open: boolean; initial: string; onClose(): void; onSave(name: string): void }) {
  const { open, initial, onClose, onSave } = props;
  const [name, setName] = useState(initial);
  const [seen, setSeen] = useState(open);
  // Starts from the page's own name each time it opens (adjusted while rendering, not in an effect).
  if (seen !== open) {
    setSeen(open);
    if (open) setName(initial);
  }
  const nameId = useId();
  const save = () => {
    onSave(name);
    onClose();
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Name this page"
      description="A name is read aloud when you come to the page. Leave it empty to go back to its number."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save}>
            Save name
          </Button>
        </>
      }
    >
      <Field
        id={nameId}
        label="Name of the page"
        value={name}
        maxLength={PAGE_NAME_MAX}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            save();
          }
        }}
      />
    </Dialog>
  );
}

/**
 * "Delete this page?" (owner list item 50): says what goes and that undo brings it back, and Cancel has the focus, so
 * Enter can't delete a page by accident. Deleting goes through the command layer, one undo step.
 */
function DeletePageDialog(props: {
  open: boolean;
  label: string;
  returnFocus?: RefObject<HTMLElement | null>;
  onClose(): void;
  onDelete(): void;
}) {
  const { open, label, returnFocus, onClose, onDelete } = props;
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Delete this page?"
      description={`${label} and everything on it will be deleted. You can undo it.`}
      initialFocus={cancel}
      returnFocus={returnFocus}
      footer={
        <>
          <Button ref={cancel} onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            icon={<Trash2 size={18} />}
            onClick={() => {
              onClose();
              onDelete();
            }}
          >
            Delete page
          </Button>
        </>
      }
    />
  );
}

/**
 * The dialog that names the page being looked at when the command box asks ("Rename this page"), wherever the page
 * controls are or aren't on screen.
 */
export function RenamePageHost(props: PageControlsProps) {
  const { actions } = props;
  const [open, setOpen] = useState(false);
  useEffect(() => registerRenamePageHandler(() => setOpen(true)), []);
  return (
    <NamePageDialog
      open={open}
      initial={describePage(props).name}
      onClose={() => setOpen(false)}
      onSave={(next) => void actions.renamePage(next)}
    />
  );
}

/**
 * "New page from template" (Track D, step D3): each template is a button that adds a page with it on its locked
 * background. A teacher's, since a template can't be removed by a student.
 */
function TemplatePageDialog({
  open,
  onClose,
  actions,
}: {
  open: boolean;
  onClose(): void;
  actions: Pick<WorkspaceActions, "addTemplate">;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New page from template"
      description="Adds a page with the template on its locked background, under whatever is written on it."
      footer={<Button onClick={onClose}>Cancel</Button>}
    >
      <ul aria-label="Templates" className="m-0 flex list-none flex-col gap-(--mc-size-gap) p-0">
        {TEMPLATES.map((t) => (
          <li key={t.id}>
            <Button
              className="w-full justify-start text-start"
              onClick={() => {
                actions.addTemplate(t.id, { newPage: true });
                onClose();
              }}
            >
              {t.name}
              <span className="sr-only">: {t.structure}</span>
              <span aria-hidden="true" className="ms-2 font-normal text-muted">
                {t.structure}
              </span>
            </Button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

const PREVIOUS = { label: "Previous page", shortcut: "Alt + Page Up", keys: "Alt+PageUp" };
const NEXT = { label: "Next page", shortcut: "Alt + Page Down", keys: "Alt+PageDown" };

/**
 * The page bar, in the island with undo and redo at the bottom right of the board (roadmap 2.12, Track D step D1;
 * Track Q, Q7): Previous page and Next page (only when there is more than one page), "Page 2 of 3", which opens a
 * menu of every page and of what can be done to the page being looked at, and New page (always). Items that can't
 * be used are left out, not disabled. Each is a button of the usual size, so keys, switch scanning and dwell reach
 * it, and none needs a drag. It has no island of its own: the History island holds it.
 */
export function PageBar(props: PageControlsProps) {
  const { pages, actions } = props;
  const [renaming, setRenaming] = useState(false);
  const [templating, setTemplating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const teacher = useSettings((s) => s.mode) === "teacher";
  const { at, label, place, name } = describePage(props);
  const only = pages.length < 2;
  const items: MenuItem[] = [
    // Every page by number and name, the one being looked at checked: the way to a page by its number.
    ...(only
      ? []
      : pages.map((p, i) => ({
          label: listName(pages, i),
          check: { on: p.id === props.current, kind: "radio" as const },
          data: { "data-page-item": String(i + 1) } as Record<`data-${string}`, string>,
          onSelect: () => void actions.goToPage(p.id),
        }))),
    ...(teacher
      ? [
          {
            label: "New page from template…",
            icon: <Layers size={18} />,
            groupStart: !only,
            onSelect: () => setTemplating(true),
          },
          {
            label: "New pages from a worksheet…",
            icon: <FileUp size={18} />,
            onSelect: () => void openWorksheetPicker(),
          },
        ]
      : []),
    { label: "Rename this page…", icon: <Pencil size={18} />, groupStart: true, onSelect: () => setRenaming(true) },
    ...(at > 0
      ? [{ label: "Move this page earlier", icon: <ArrowUp size={18} />, onSelect: () => void actions.movePage(at) }]
      : []),
    ...(!only && at < pages.length - 1
      ? [
          {
            label: "Move this page later",
            icon: <ArrowDown size={18} />,
            onSelect: () => void actions.movePage(at + 2),
          },
        ]
      : []),
    ...(only ? [] : [{ label: "Delete this page…", icon: <Trash2 size={18} />, onSelect: () => setDeleting(true) }]),
  ];
  return (
    <div data-testid="page-bar" className="flex items-center gap-(--mc-size-gap)">
      <ButtonGroup label="Pages">
        {only ? null : (
          <Button
            iconOnly
            icon={<ChevronLeft size={20} />}
            aria-label={PREVIOUS.label}
            tooltip={PREVIOUS.label}
            shortcut={PREVIOUS.shortcut}
            aria-keyshortcuts={PREVIOUS.keys}
            disabled={at === 0}
            onClick={() => void actions.goToPage("previous")}
          />
        )}
        <Menu
          items={items}
          data-testid="page-menu"
          aria-label={`Pages, ${label}`}
          title="Pages: go to a page, rename, move or delete this one"
        >
          <span className="tabular-nums">{place}</span>
        </Menu>
        {only ? null : (
          <Button
            iconOnly
            icon={<ChevronRight size={20} />}
            aria-label={NEXT.label}
            tooltip={NEXT.label}
            shortcut={NEXT.shortcut}
            aria-keyshortcuts={NEXT.keys}
            disabled={at === pages.length - 1}
            onClick={() => void actions.goToPage("next")}
          />
        )}
        <Button
          iconOnly
          icon={<FilePlus2 size={20} />}
          aria-label="New page"
          tooltip="New page"
          onClick={() => void actions.addPage()}
        />
      </ButtonGroup>
      <NamePageDialog
        open={renaming}
        initial={name}
        onClose={() => setRenaming(false)}
        onSave={(next) => void actions.renamePage(next)}
      />
      <TemplatePageDialog open={templating} onClose={() => setTemplating(false)} actions={actions} />
      <DeletePageDialog
        open={deleting}
        label={spokenName(pages, at)}
        onClose={() => setDeleting(false)}
        onDelete={() => void actions.deletePage()}
      />
    </div>
  );
}

import {
  FileUp,
  Layers,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FilePlus2,
  Pencil,
  Trash2,
} from "lucide-react";
import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { Button, ButtonGroup, Dialog, Field, Menu, type MenuItem } from "./base";
import { ISLAND } from "./base/styles";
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
 * The page switcher at the bottom left of the board, beside the zoom bar, on every board (roadmap 2.12, Track D
 * step D1; a one-page board's has Add a page and Name this page, since the List's pages panel went in Track Q, Q5): Previous page, a menu of what can be done to the page being looked at, Next
 * page. Each is a button of the usual size, so keys, switch scanning and dwell reach it, and none needs a drag.
 * Going to a page by its number is the List drawer's list, "go to page 3" said or typed, and the keys Alt + Page
 * Down and Alt + Page Up.
 */
export function PageBar(props: PageControlsProps) {
  const { pages, actions } = props;
  const [renaming, setRenaming] = useState(false);
  const [templating, setTemplating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const teacher = useSettings((s) => s.mode) === "teacher";
  const { at, label, place, name } = describePage(props);
  // On a one-page board there is nothing to go to, move or delete, and Add a page is how the second page is made (the
  // List no longer has the pages panel; Q7 redesigns this bar).
  const only = pages.length < 2;
  const items: MenuItem[] = [
    // Every page by number and name, the one being looked at checked: the way to a page by its number now that the
    // List no longer has the pages panel (Q7 shapes this menu).
    ...(only
      ? []
      : pages.map((p, i) => ({
          label: listName(pages, i),
          check: { on: p.id === props.current, kind: "radio" as const },
          data: { "data-page-item": String(i + 1) } as Record<`data-${string}`, string>,
          onSelect: () => void actions.goToPage(p.id),
        }))),
    {
      label: "Add a page",
      icon: <FilePlus2 size={18} />,
      groupStart: pages.length > 1,
      onSelect: () => void actions.addPage(),
    },
    ...(teacher
      ? [
          { label: "New page from template…", icon: <Layers size={18} />, onSelect: () => setTemplating(true) },
          {
            label: "New pages from a worksheet…",
            icon: <FileUp size={18} />,
            onSelect: () => void openWorksheetPicker(),
          },
        ]
      : []),
    { label: "Name this page", icon: <Pencil size={18} />, onSelect: () => setRenaming(true) },
    ...(only
      ? []
      : [
          { label: "Move this page earlier", disabled: at === 0, onSelect: () => void actions.movePage(at) },
          {
            label: "Move this page later",
            disabled: at === pages.length - 1,
            onSelect: () => void actions.movePage(at + 2),
          },
          { label: "Delete this page", icon: <Trash2 size={18} />, onSelect: () => setDeleting(true) },
        ]),
  ];
  return (
    <div className={ISLAND} data-testid="page-bar">
      <ButtonGroup label="Pages">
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
        <Menu
          items={items}
          data-testid="page-menu"
          aria-label={`Pages, ${label}`}
          title="Pages: add, name, move or delete this page"
        >
          <span className="tabular-nums">{name || place}</span>
        </Menu>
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

/**
 * The pages at the top of the List drawer, on every board: Previous page, "Page 2 of 3" (which opens the list of
 * pages, each a button, the one being looked at marked in words and by `aria-current`), Next page and Add a page;
 * opened, it also names, moves and deletes the page being looked at. All inline, with no pop-up, so nothing is
 * cut off by the drawer, and a one-page board gets its second page from here.
 */
export function PagesPanel(props: PageControlsProps) {
  const { pages, current, actions } = props;
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [templating, setTemplating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const teacher = useSettings((s) => s.mode) === "teacher";
  const listId = useId();
  const { at, label, place, name } = describePage(props);
  const only = pages.length === 1;
  return (
    <section
      aria-label="Pages"
      data-testid="pages-panel"
      className="flex max-h-[60%] shrink-0 flex-col gap-2 overflow-y-auto border-b border-line p-2"
    >
      <ButtonGroup label="Go between pages">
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
        <Button
          ref={toggle}
          aria-label={`Pages, ${label}`}
          aria-expanded={open}
          aria-controls={listId}
          icon={open ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          onClick={() => setOpen((o) => !o)}
        >
          <span className="tabular-nums">{name || place}</span>
        </Button>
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
        <Button
          iconOnly
          icon={<FilePlus2 size={20} />}
          aria-label="Add a page"
          tooltip="Add a page"
          onClick={() => void actions.addPage()}
        />
        {teacher ? (
          <Button icon={<Layers size={18} />} onClick={() => setTemplating(true)}>
            New page from template
          </Button>
        ) : null}
        {teacher ? (
          <Button icon={<FileUp size={18} />} onClick={() => void openWorksheetPicker()}>
            New pages from a worksheet
          </Button>
        ) : null}
      </ButtonGroup>
      <div id={listId} hidden={!open} className="flex flex-col gap-2">
        <ol aria-label="Pages of this board" className="m-0 flex list-none flex-col gap-(--mc-size-gap) p-0">
          {pages.map((p, i) => (
            <li key={p.id}>
              <Button
                className="w-full justify-start text-start"
                aria-current={p.id === current ? "page" : undefined}
                aria-pressed={p.id === current}
                data-page-item={i + 1}
                onClick={() => void actions.goToPage(p.id)}
              >
                {/* Shown as "1. Name"; said as "Page 1, Name" (the number is not read twice). */}
                <span aria-hidden="true">{listName(pages, i)}</span>
                <span className="sr-only">
                  {spokenName(pages, i)}
                  {p.id === current ? ", this page" : ""}
                </span>
              </Button>
            </li>
          ))}
        </ol>
        <ButtonGroup label="This page">
          <Button icon={<Pencil size={18} />} onClick={() => setRenaming(true)}>
            Name this page
          </Button>
          <Button disabled={at === 0} onClick={() => void actions.movePage(at)}>
            Move this page earlier
          </Button>
          <Button disabled={at === pages.length - 1} onClick={() => void actions.movePage(at + 2)}>
            Move this page later
          </Button>
          {only ? null : (
            <Button variant="danger" icon={<Trash2 size={18} />} onClick={() => setDeleting(true)}>
              Delete this page
            </Button>
          )}
        </ButtonGroup>
      </div>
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
        returnFocus={toggle}
        onClose={() => setDeleting(false)}
        onDelete={() => void actions.deletePage()}
      />
    </section>
  );
}

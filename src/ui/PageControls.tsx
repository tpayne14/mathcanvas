import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  FileUp,
  Layers,
  Lock,
  LockOpen,
  Pencil,
  Trash2,
} from "lucide-react";
import { announce } from "../a11y/announcer";
import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { Button, ButtonGroup, Dialog, Field, Menu, type MenuItem } from "./base";
import type { WorkspaceActions } from "../doc/actions";
import { TEMPLATES } from "../doc/templates";
import { useSettings } from "../settings/settings";
import { FOCUS_RING, PRESS, TRANSITION } from "./base/styles";
import { TemplateIcon } from "./TemplateIcon";
import { openWorksheetPicker } from "./worksheetPicker";
import { registerRenamePageHandler } from "./pageRequest";
import { PAGE_NAME_MAX, type ObjectId, type Page } from "../doc/types";

export interface PageControlsProps {
  /** The board's pages, in order (always at least one). */
  pages: readonly Page[];
  /** The page being looked at (one of `pages`). */
  current: ObjectId;
  actions: Pick<WorkspaceActions, "goToPage" | "addPage" | "renamePage" | "deletePage" | "movePage" | "addTemplate"> &
    Partial<Pick<WorkspaceActions, "editBackground">>;
  /** The page has a background a teacher can change (a template or a worksheet): locked behind the work, or open. */
  background?: "locked" | "open" | undefined;
  /** The board can't be changed here (a replay, a board a teacher shows): only going from page to page is offered. */
  looking?: boolean;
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
      {/* Each by its picture, as it is chosen by its shape: three to a row, or one under another on a phone. */}
      <ul
        aria-label="Templates"
        className="m-0 grid list-none gap-2 md:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] md:gap-3 p-0"
      >
        {TEMPLATES.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              className={`flex h-full w-full cursor-pointer items-center gap-3 rounded-(--mc-radius-lg) border border-solid border-line bg-raised p-2 text-start md:flex-col md:items-stretch md:gap-2 md:pb-3 font-[inherit] text-fg hover:border-border hover:bg-surface ${TRANSITION} ${FOCUS_RING} ${PRESS}`}
              onClick={() => {
                actions.addTemplate(t.id, { newPage: true });
                onClose();
              }}
            >
              <span className="flex size-16 shrink-0 items-center justify-center rounded-(--mc-radius) bg-surface text-muted md:h-24 md:w-auto">
                <TemplateIcon id={t.id} size={56} line={1.5} />
              </span>
              <span className="flex min-w-0 flex-col gap-0.5 px-1">
                <span className="text-(length:--mc-text-base) font-semibold">{t.name}</span>
                <span className="sr-only">: </span>
                <span className="text-(length:--mc-text-sm) text-muted">{t.structure}</span>
              </span>
            </button>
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
 * Track Q, Q7): Previous page and Next page (only when there is more than one page), "2 of 3", which opens a
 * menu of every page and of what can be done to the page being looked at, and New page (always). Items that can't
 * be used are left out, not disabled. Each is a button of the usual size, so keys, switch scanning and dwell reach
 * it, and none needs a drag. It has no island of its own: the History island holds it. On a board that is only looked at
 * (`looking`) it goes from page to page and changes nothing.
 */
export function PageBar(props: PageControlsProps) {
  const { pages, actions, background, looking } = props;
  const [renaming, setRenaming] = useState(false);
  const [templating, setTemplating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const teacher = useSettings((s) => s.mode) === "teacher";
  const { at, label, name } = describePage(props);
  const only = pages.length < 2;
  // Every page by number and name, the one being looked at checked: the way to a page by its number.
  const going: MenuItem[] = only
    ? []
    : pages.map((p, i) => ({
        label: listName(pages, i),
        check: { on: p.id === props.current, kind: "radio" as const },
        data: { "data-page-item": String(i + 1) } as Record<`data-${string}`, string>,
        onSelect: () => void actions.goToPage(p.id),
      }));
  const changing: MenuItem[] = [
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
    ...(background
      ? [
          background === "locked"
            ? {
                label: "Unlock the background",
                icon: <LockOpen size={18} />,
                onSelect: () => {
                  actions.editBackground?.(true);
                  announce("Background unlocked: select and change it like anything else");
                },
              }
            : {
                label: "Lock the background",
                icon: <Lock size={18} />,
                onSelect: () => {
                  actions.editBackground?.(false);
                  announce("Background locked");
                },
              },
        ]
      : []),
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
    <div data-testid="page-bar" className="flex min-w-0 flex-auto items-center">
      <ButtonGroup label="Pages" className="flex-auto [&>div]:flex-auto [&>div>button]:w-full">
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
          items={looking ? going : [...going, ...changing]}
          preferAbove
          data-testid="page-menu"
          aria-label={`Pages, ${label}`}
          title={looking ? "Go to a page" : "Pages: go to a page, rename, move or delete this one"}
        >
          <span className="whitespace-nowrap tabular-nums">{only ? "Page 1" : `${at + 1} of ${pages.length}`}</span>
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
        {looking ? null : (
          <Button
            iconOnly
            icon={<FilePlus2 size={20} />}
            aria-label="New page"
            tooltip="New page"
            onClick={() => void actions.addPage()}
          />
        )}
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

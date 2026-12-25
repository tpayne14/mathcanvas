import {
  BookOpen,
  Braces,
  Calculator,
  CircleHelp,
  Frame as FrameIcon,
  FileUp,
  Grid2x2,
  Image as ImageIcon,
  Layers,
} from "lucide-react";
import { useCallback, useMemo, type ReactNode, type RefObject } from "react";
import type { StickerKind } from "../doc/stickers";
import { useSettings } from "../settings/settings";
import { STICKER_ICONS } from "./stickerIcons";
import { SearchMenu, type SearchMenuGroup, type SearchMenuOption } from "./base";
import { ADD_GROUPS, addItemsFor, matchAddItems, type AddItem, type AddKind } from "./addObject";
import { TOOL_INFO } from "./tools";

const ICONS: Partial<Record<AddKind, ReactNode>> = {
  rectangle: TOOL_INFO.rectangle.icon,
  ellipse: TOOL_INFO.ellipse.icon,
  diamond: TOOL_INFO.diamond.icon,
  line: TOOL_INFO.line.icon,
  arrow: TOOL_INFO.arrow.icon,
  text: TOOL_INFO.text.icon,
  note: TOOL_INFO.note.icon,
  equation: TOOL_INFO.formula.icon,
  system: <Braces size={20} />,
  graph: TOOL_INFO.graph.icon,
  numberLine: TOOL_INFO.numberLine.icon,
  table: TOOL_INFO.table.icon,
  tiles: <Grid2x2 size={20} />,
  gridMath: TOOL_INFO.gridMath.icon,
  calculator: <Calculator size={20} />,
  geometry: TOOL_INFO.geometry.icon,
  frame: <FrameIcon size={20} />,
  glossaryCard: <BookOpen size={20} />,
  picture: <ImageIcon size={20} />,
  template: <Layers size={20} />,
  worksheet: <FileUp size={20} />,
  question: <CircleHelp size={20} />,
};

function stickerIcon(kind: StickerKind): ReactNode {
  const Icon = STICKER_ICONS[kind];
  return <Icon size={20} />;
}

type Row = SearchMenuOption & { item: AddItem };

export interface AddMenuProps {
  open: boolean;
  /** The + button: the menu opens above it and gives focus back to it. */
  anchor: RefObject<HTMLElement | null>;
  id: string;
  onChoose(item: AddItem): void;
  onClose(returnFocus: boolean): void;
  /** Rows of whoever opened the board, shown before the rest. */
  extra?: readonly AddItem[] | undefined;
  /** Ids of rows not offered here (a test without a calculator). */
  hide?: readonly string[] | undefined;
}

/**
 * The Add menu (Track Q, Q10): everything that can go on the board, in groups, with a search box. Templates and
 * worksheets are a teacher's to add, so a student doesn't see them.
 */
export function AddMenu({ open, anchor, id, onChoose, onClose, extra, hide }: AddMenuProps) {
  const teacher = useSettings((s) => s.mode) === "teacher";
  const scanning = useSettings((s) => s.scanning) !== "off";
  const rows = useMemo(
    () =>
      [...(extra ?? []), ...addItemsFor(teacher)]
        .filter((item) => !hide?.includes(item.id))
        .map((item): Row => ({
          id: item.id,
          label: item.label,
          icon: item.sticker ? stickerIcon(item.sticker) : ICONS[item.kind],
          item,
        })),
    [teacher, extra, hide],
  );
  const groups = useMemo(
    (): SearchMenuGroup<Row>[] =>
      (["Questions", "Stickers", ...ADD_GROUPS] as const)
        .map((label) => ({ label, options: rows.filter((r) => r.item.group === label) }))
        .filter((g) => g.options.length),
    [rows],
  );
  const search = useCallback(
    (query: string) => {
      const byId = new Map(rows.map((r) => [r.id, r]));
      return matchAddItems(
        rows.map((r) => r.item),
        query,
      ).map((i) => byId.get(i.id)!);
    },
    [rows],
  );
  return (
    <SearchMenu
      open={open}
      anchor={anchor}
      id={id}
      label="Add"
      placeholder="Search what to add"
      groups={groups}
      search={search}
      onChoose={(row) => onChoose(row.item)}
      onClose={onClose}
      focusSearch={!scanning}
      empty="Nothing fits that. Try another word, like graph, note or picture."
    />
  );
}

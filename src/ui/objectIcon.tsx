import {
  ChartSpline,
  Circle,
  CircleHelp,
  Diamond,
  Frame as FrameIcon,
  Image as ImageIcon,
  Minus,
  MoveHorizontal,
  MoveRight,
  Pencil,
  Braces,
  StickyNote,
  BookOpen,
  Radical,
  Square,
  Grid2x2,
  Grid3x3,
  X as XIcon,
  Calculator as CalculatorIcon,
  Table as TableIcon,
  Triangle,
  Type,
} from "lucide-react";
import type { ReactNode } from "react";
import { showsNumberLine } from "../math/numberLine";
import type { DocObject } from "../doc/types";
import { STICKER_ICONS } from "./stickerIcons";

const ICON_SIZE = 18;

/** The icon for an object in the list and in the Board panel's Details header. */
export function iconFor(obj: DocObject): ReactNode {
  if (obj.type === "text") return <Type size={ICON_SIZE} />;
  if (obj.type === "note") return <StickyNote size={ICON_SIZE} />;
  if (obj.type === "glossaryCard") return <BookOpen size={ICON_SIZE} />;
  if (obj.type === "freehand") return <Pencil size={ICON_SIZE} />;
  if (obj.type === "equation") return <Radical size={ICON_SIZE} />;
  if (obj.type === "system") return <Braces size={ICON_SIZE} />;
  if (obj.type === "image") return <ImageIcon size={ICON_SIZE} />;
  if (obj.type === "frame") return <FrameIcon size={ICON_SIZE} />;
  if (obj.type === "geometry") return <Triangle size={ICON_SIZE} />;
  if (obj.type === "table") return <TableIcon size={ICON_SIZE} />;
  if (obj.type === "tiles") return <Grid2x2 size={ICON_SIZE} />;
  if (obj.type === "xbox") return <XIcon size={ICON_SIZE} />;
  if (obj.type === "calculator") return <CalculatorIcon size={ICON_SIZE} />;
  if (obj.type === "gridMath") return <Grid3x3 size={ICON_SIZE} />;
  if (obj.type === "sticker") {
    const Icon = STICKER_ICONS[obj.sticker];
    return <Icon size={ICON_SIZE} />;
  }
  if (obj.type === "question") return <CircleHelp size={ICON_SIZE} />;
  if (obj.type === "graph") {
    return showsNumberLine(obj.display, obj.functions) ? (
      <MoveHorizontal size={ICON_SIZE} />
    ) : (
      <ChartSpline size={ICON_SIZE} />
    );
  }
  switch (obj.kind) {
    case "rectangle":
      return <Square size={ICON_SIZE} />;
    case "ellipse":
      return <Circle size={ICON_SIZE} />;
    case "diamond":
      return <Diamond size={ICON_SIZE} />;
    case "arrow":
      return <MoveRight size={ICON_SIZE} />;
    case "line":
      return <Minus size={ICON_SIZE} />;
  }
}

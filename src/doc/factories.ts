import { nanoid } from "nanoid";
import { sizeOfPoints } from "./geometry";
import { STROKE_COLORS } from "./palette";
import {
  isLineKind,
  type Freehand,
  type ObjectStyle,
  type Point,
  type Shape,
  type ShapeKind,
  type Size,
  type TextBlock,
} from "./types";

export const DEFAULT_STYLE: ObjectStyle = {
  stroke: STROKE_COLORS[0]!.value,
  fill: null,
  strokeWidth: 2,
};

export const DEFAULT_FONT_SIZE = 28;
export const DEFAULT_BOX_SIZE: Size = { width: 160, height: 100 };
export const DEFAULT_LINE_LENGTH = 160;

export function newId(): string {
  return nanoid(12);
}

export function createText(init: {
  text: string;
  position: Point;
  fontSize?: number;
  label?: string;
  id?: string;
}): TextBlock {
  return {
    id: init.id ?? newId(),
    type: "text",
    position: init.position,
    rotation: 0,
    label: init.label ?? "",
    style: DEFAULT_STYLE,
    text: init.text,
    fontSize: init.fontSize ?? DEFAULT_FONT_SIZE,
  };
}

export function createShape(init: {
  kind: ShapeKind;
  position: Point;
  size?: Size;
  points?: readonly Point[];
  text?: string;
  label?: string;
  style?: Partial<ObjectStyle>;
  id?: string;
}): Shape {
  const style = { ...DEFAULT_STYLE, ...init.style };
  if (isLineKind(init.kind)) {
    const points = init.points ?? [
      { x: 0, y: 0 },
      { x: init.size?.width ?? DEFAULT_LINE_LENGTH, y: init.size?.height ?? 0 },
    ];
    return {
      id: init.id ?? newId(),
      type: "shape",
      kind: init.kind,
      position: init.position,
      rotation: 0,
      label: init.label ?? "",
      style: { ...style, fill: null },
      size: sizeOfPoints(points),
      points,
      text: init.text ?? "",
    };
  }
  return {
    id: init.id ?? newId(),
    type: "shape",
    kind: init.kind,
    position: init.position,
    rotation: 0,
    label: init.label ?? "",
    style,
    size: init.size ?? DEFAULT_BOX_SIZE,
    points: [],
    text: init.text ?? "",
  };
}

export function createFreehand(init: {
  position: Point;
  points: readonly Point[];
  label?: string;
  id?: string;
}): Freehand {
  return {
    id: init.id ?? newId(),
    type: "freehand",
    position: init.position,
    rotation: 0,
    label: init.label ?? "",
    style: DEFAULT_STYLE,
    size: sizeOfPoints(init.points),
    points: init.points,
  };
}

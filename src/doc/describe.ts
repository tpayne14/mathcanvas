import { directionName, distance, formatPoint, roundForDisplay } from "./geometry";
import { displayName, typeName } from "./naming";
import { colorName } from "./palette";
import { isLineKind, type DocObject, type Shape } from "./types";

function rotationPhrase(rotation: number): string {
  const deg = Math.round(((rotation % 360) + 360) % 360);
  return deg === 0 ? "" : `, rotated ${deg} degrees`;
}

function stylePhrase(obj: DocObject): string {
  const parts: string[] = [];
  const stroke = colorName(obj.style.stroke);
  if (stroke !== "black") parts.push(obj.type === "text" ? `in ${stroke}` : `${stroke} outline`);
  if (obj.style.fill && obj.type !== "text") parts.push(`filled ${colorName(obj.style.fill)}`);
  return parts.length ? `, ${parts.join(", ")}` : "";
}

function quoted(text: string): string {
  return `“${text.trim()}”`;
}

function describeLine(obj: Shape): string {
  const start = obj.position;
  const last = obj.points[obj.points.length - 1] ?? { x: 0, y: 0 };
  const end = { x: start.x + last.x, y: start.y + last.y };
  const kind = typeName(obj);
  const bends = obj.points.length > 2 ? ` with ${obj.points.length - 2} bend${obj.points.length > 3 ? "s" : ""}` : "";
  const heading = directionName(last.x, last.y);
  const length = roundForDisplay(distance(start, end));
  const pointing = obj.kind === "arrow" ? `pointing ${heading}` : `going ${heading}`;
  return `${kind}${bends} from ${formatPoint(start)} to ${formatPoint(end)}, ${pointing}, ${length} long`;
}

/**
 * Plain-language description of an object, used as its accessible description
 * in the outline and later for read-aloud. Keep it short and concrete.
 */
export function describe(obj: DocObject): string {
  const rotation = rotationPhrase(obj.rotation);
  const style = stylePhrase(obj);
  switch (obj.type) {
    case "text": {
      const content = obj.text.trim() ? `: ${quoted(obj.text)}` : ", empty";
      return `Text at ${formatPoint(obj.position)}${style}${rotation}${content}`;
    }
    case "freehand": {
      const { width, height } = obj.size;
      return `Freehand drawing about ${roundForDisplay(width)} wide by ${roundForDisplay(height)} tall, starting at ${formatPoint(obj.position)}${style}${rotation}`;
    }
    case "shape": {
      const text = obj.text.trim() ? `, with text ${quoted(obj.text)}` : "";
      if (isLineKind(obj.kind)) return `${describeLine(obj)}${style}${rotation}${text}`;
      const { width, height } = obj.size;
      return `${typeName(obj)} ${roundForDisplay(width)} wide by ${roundForDisplay(height)} tall at ${formatPoint(obj.position)}${style}${rotation}${text}`;
    }
  }
}

/** Name and description together, for announcements. */
export function summarize(obj: DocObject): string {
  return `${displayName(obj)}. ${describe(obj)}.`;
}

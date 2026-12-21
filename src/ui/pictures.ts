/**
 * Pictures chosen from a file (Add object → Picture), and pasted or dropped on
 * MathCanvas's own board. On the Excalidraw board, pasted and dropped ones are
 * read by Excalidraw, which makes them smaller the same way.
 */

/** A picture's longest side is at most this many pixels; bigger ones are made smaller as they're read. */
export const MAX_PICTURE_SIDE = 1440;

/** Without other room to go by, a new picture fits inside this box on the board. */
const BOARD_FIT = { width: 480, height: 360 };

function dataUrlOf(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("The file couldn't be read."));
    reader.readAsDataURL(file);
  });
}

function loaded(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("That file isn't a picture this browser can show."));
    img.src = src;
  });
}

/**
 * A picture file as a data: URL, with its size in pixels. One wider or taller
 * than MAX_PICTURE_SIDE is made smaller first, so boards stay quick to save.
 */
export async function readPicture(file: File): Promise<{ src: string; width: number; height: number }> {
  if (!file.type.startsWith("image/")) throw new Error("That file isn't a picture. Choose a PNG, JPEG, GIF or SVG.");
  const src = await dataUrlOf(file);
  const img = await loaded(src);
  // An SVG may not say how big it is.
  const width = img.naturalWidth || 300;
  const height = img.naturalHeight || 150;
  const scale = Math.min(1, MAX_PICTURE_SIDE / Math.max(width, height));
  const vector = file.type === "image/svg+xml" || file.type === "image/gif";
  if (scale === 1 || vector) return { src, width, height };
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
  const smaller = canvas.toDataURL(file.type === "image/jpeg" ? "image/jpeg" : "image/png", 0.9);
  return { src: smaller, width: canvas.width, height: canvas.height };
}

/** How big a new picture is on the board: its own size, made smaller to fit if it's big, never stretched. */
export function boardSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, BOARD_FIT.width / width, BOARD_FIT.height / height);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/**
 * Opens the browser's own file chooser for a picture (the Add menu's Picture) and gives the file chosen to `onFile`.
 * A chooser can only be opened from a press or a key, so call this from one. Cancelling the chooser does nothing.
 */
export function pickPictureFile(onFile: (file: File) => void): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  input.hidden = true;
  input.setAttribute("aria-label", "Picture file");
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    input.remove();
    if (file) onFile(file);
  });
  input.addEventListener("cancel", () => input.remove());
  document.body.append(input);
  input.click();
}

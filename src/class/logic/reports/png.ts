/**
 * An SVG drawing as a PNG picture, for Word (which can't read SVG): drawn on a canvas in this page at twice the size.
 * As a picture's source, SVG runs no script and reaches nothing outside itself.
 */
import type { Picture } from "./docx";

export async function pngOf(svg: string, width: number, height: number): Promise<Picture> {
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = width * 2;
  canvas.height = height * 2;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The graph couldn't be drawn."))), "image/png"),
  );
  return { type: "png", data: new Uint8Array(await blob.arrayBuffer()), width, height };
}

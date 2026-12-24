/** Chromium's fake camera, fed a made-up picture of a QR code (a one-frame YUV4MPEG2 video, which it repeats). */
import { writeFile } from "node:fs/promises";
import { chromium, type BrowserContextOptions } from "@playwright/test";
import encodeQR from "qr";

const WIDTH = 640;
const HEIGHT = 480;

/** Writes the video the camera will show: the code saying `text`, or a plain gray picture for null. */
export async function writeVideo(file: string, text: string | null) {
  const luma = Buffer.alloc(WIDTH * HEIGHT, text === null ? 128 : 255);
  if (text !== null) {
    const squares = encodeQR(text, "raw", { ecc: "quartile", border: 4 });
    const side = Math.floor(HEIGHT / squares.length);
    const left = Math.floor((WIDTH - side * squares.length) / 2);
    const top = Math.floor((HEIGHT - side * squares.length) / 2);
    squares.forEach((row, y) =>
      row.forEach((dark, x) => {
        if (!dark) return;
        for (let dy = 0; dy < side; dy++) {
          const from = (top + y * side + dy) * WIDTH + left + x * side;
          luma.fill(0, from, from + side);
        }
      }),
    );
  }
  const color = Buffer.alloc((WIDTH / 2) * (HEIGHT / 2) * 2, 128);
  const header = `YUV4MPEG2 W${WIDTH} H${HEIGHT} F10:1 Ip A1:1 C420jpeg\n`;
  await writeFile(file, Buffer.concat([Buffer.from(header), Buffer.from("FRAME\n"), luma, color]));
}

/** A browser of its own whose camera shows that file, allowed to use it. */
export async function browserWithCamera(file: string, options: BrowserContextOptions) {
  const browser = await chromium.launch({
    executablePath: process.env.PW_CHROMIUM || undefined,
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      `--use-file-for-fake-video-capture=${file}`,
    ],
  });
  const context = await browser.newContext({ ...options, permissions: ["camera"] });
  return { page: await context.newPage(), close: () => browser.close() };
}

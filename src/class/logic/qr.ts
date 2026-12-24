/**
 * QR codes: making and reading, both with the `qr` package (MIT or Apache-2.0, no dependencies, no WebAssembly). Each
 * half is downloaded only when it is first needed.
 */

/** The code's squares, row by row (true: dark), with the blank border a reader needs. */
export async function qrSquares(text: string): Promise<boolean[][]> {
  const { default: encodeQR } = await import("qr");
  return encodeQR(text, "raw", { ecc: "quartile", border: 4 });
}

/** The dark squares as one SVG path, a square a unit. */
export const qrPath = (squares: boolean[][]) =>
  squares.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : []))).join("");

export type ReadFrame = (frame: { width: number; height: number; data: Uint8ClampedArray }) => string | null;

/** A reader of one picture: what a QR code in it says, or null. The picture is not kept. */
export async function qrReader(): Promise<ReadFrame> {
  const { default: decodeQR } = await import("qr/decode.js");
  return (frame) => {
    try {
      // No time limit worth the name: the next frame follows anyway.
      return decodeQR(frame, { timeLimit: 200 });
    } catch {
      return null;
    }
  };
}

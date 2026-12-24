/**
 * The camera, for reading a card. Asked for only when the student says so; its picture stays in this page's memory,
 * is never kept or sent, and every track is stopped as soon as it isn't needed.
 */
import { secretFromScan } from "./cardLink";
import { qrReader, type ReadFrame } from "./qr";

export type CameraProblem = "refused" | "missing" | "busy" | "failed";

export class CameraError extends Error {
  override name = "CameraError";
  constructor(readonly problem: CameraProblem) {
    super(problem);
  }
}

export function cameraProblem(caught: unknown): CameraProblem {
  const name = caught instanceof Error || caught instanceof DOMException ? caught.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "refused";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "missing";
  if (name === "NotReadableError" || name === "AbortError") return "busy";
  return "failed";
}

export interface Scan {
  stop(): void;
}

export interface ScanEvents {
  /** A card of this site was read. The camera is already stopped. */
  found(secret: string): void;
  /** A code that isn't one of our cards was seen. */
  notOurs(): void;
  /** The camera was stopped because the page was put away. */
  hidden(): void;
}

const EVERY = 150;

/**
 * The site's headers allow the camera on the joining page only (public/_headers), and a page keeps the headers it
 * arrived with. One that arrived somewhere else has to be loaded again before it can scan.
 */
export function arrivedWithCamera(): boolean {
  const [arrival] = performance.getEntriesByType("navigation");
  return !arrival || new URL(arrival.name).pathname.startsWith("/join");
}

/** Shows the camera in `video` and reads cards from it until stopped. Rejects with a CameraError. */
export async function startScan(video: HTMLVideoElement, events: ScanEvents, stopped: AbortSignal): Promise<Scan> {
  if (!navigator.mediaDevices?.getUserMedia) throw new CameraError("missing");
  let read: ReadFrame;
  let stream: MediaStream;
  try {
    read = await qrReader();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: "environment" } },
    });
  } catch (caught) {
    throw new CameraError(cameraProblem(caught));
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  let done = false;
  const canvas = document.createElement("canvas");
  const stop = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    for (const track of stream.getTracks()) track.stop();
    video.srcObject = null;
    // Lets the last picture go.
    canvas.width = canvas.height = 0;
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", stop);
    stopped.removeEventListener("abort", stop);
  };
  const onVisibility = () => {
    if (document.visibilityState !== "hidden") return;
    stop();
    events.hidden();
  };
  // Left, or cancelled, while the browser was still asking.
  if (stopped.aborted) {
    stop();
    return { stop };
  }
  stopped.addEventListener("abort", stop);
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", stop);
  onVisibility();
  if (done) return { stop };

  video.srcObject = stream;
  try {
    await video.play();
  } catch {
    // Stopped meanwhile, or the browser holds it back: reading carries on once it plays.
  }

  const context = canvas.getContext("2d", { willReadFrequently: true });
  let toldNotOurs = false;
  const look = () => {
    if (done || !context) return;
    const { videoWidth: width, videoHeight: height } = video;
    if (width && height) {
      canvas.width = width;
      canvas.height = height;
      context.drawImage(video, 0, 0);
      const said = read(context.getImageData(0, 0, width, height));
      if (said !== null) {
        const secret = secretFromScan(said);
        if (secret) {
          stop();
          events.found(secret);
          return;
        }
        if (!toldNotOurs) events.notOurs();
        toldNotOurs = true;
      }
    }
    timer = setTimeout(look, EVERY);
  };
  look();
  return { stop };
}

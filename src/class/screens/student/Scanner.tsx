/** Scanning a card with the camera: started by a tap, and stopped on success, cancel, leaving or a hidden page. */
import { useEffect, useRef, useState } from "react";
import { Button } from "../../../ui/base";
import { announce } from "../../../a11y/announcer";
import { arrivedWithCamera, CameraError, startScan, type CameraProblem } from "../../logic/camera";
import type { Card } from "../../logic/cardLink";
import { CAMERA_PROBLEMS } from "./words";

export function Scanner({ onFound, onClose }: { onFound(card: Card): void; onClose(): void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<CameraProblem | null>(null);
  const [said, setSaid] = useState("Hold your card up to the camera.");
  const [paused, setPaused] = useState(false);
  const [go, setGo] = useState(0);
  const found = useRef(onFound);
  useEffect(() => {
    found.current = onFound;
  });

  useEffect(() => {
    // The camera is only allowed to a page that was loaded as the joining page.
    if (!arrivedWithCamera()) {
      window.location.reload();
      return;
    }
    const stop = new AbortController();
    startScan(
      video.current!,
      {
        found: (card) => found.current(card),
        notOurs: () => setSaid("That isn't a MathCanvas card. Hold up the card your teacher gave you."),
        hidden: () => setPaused(true),
      },
      stop.signal,
    ).catch((caught) => setProblem(caught instanceof CameraError ? caught.problem : "failed"));
    return () => stop.abort();
  }, [go]);

  useEffect(() => announce(said), [said]);

  return (
    <div className="flex flex-col items-start gap-3">
      {problem ? (
        <p role="alert" className="m-0 rounded-(--mc-radius) bg-warn-bg p-3">
          {CAMERA_PROBLEMS[problem]}
        </p>
      ) : (
        <p className="m-0">{paused ? "The camera is off." : said}</p>
      )}
      {!problem && !paused ? (
        <video
          ref={video}
          muted
          playsInline
          aria-label="What the camera sees"
          className="max-h-[50dvh] w-full max-w-md rounded-(--mc-radius) bg-surface-2"
        />
      ) : null}
      <p className="m-0 flex flex-wrap gap-(--mc-size-gap)">
        {problem || paused ? (
          <Button
            variant="primary"
            onClick={() => {
              setProblem(null);
              setPaused(false);
              setGo(go + 1);
            }}
          >
            Try the camera again
          </Button>
        ) : null}
        <Button onClick={onClose}>Stop scanning</Button>
      </p>
    </div>
  );
}

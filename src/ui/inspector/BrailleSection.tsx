import { Copy } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { announce } from "../../a11y/announcer";
import type { Braille } from "../../braille/nemeth";
import { Button } from "../base/Button";

/**
 * Nemeth braille for a formula (roadmap 2.17, Track H step H2): a button that shows the cells, a Copy button, and a
 * plain note that no braille transcriber has checked them. The engine loads only when this is first opened. The
 * cells are Unicode braille, so a screen reader sends them to a braille display as they are.
 */
export function BrailleSection({ latex }: { latex: string }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<{ latex: string; result: Braille } | null>(null);
  const result = done?.latex === latex ? done.result : null;
  const noteId = useId();
  useEffect(() => {
    if (!open) return;
    let current = true;
    void import("../../braille/nemeth").then(({ toNemeth }) =>
      toNemeth(latex).then((r) => {
        if (current) setDone({ latex, result: r });
      }),
    );
    return () => {
      current = false;
    };
  }, [open, latex]);
  const copy = () => {
    if (result?.ok) {
      void navigator.clipboard?.writeText(result.cells);
      announce("Copied the braille", "polite");
    }
  };
  return (
    <div className="flex flex-col gap-2" data-testid="braille-section">
      <div className="flex flex-wrap gap-2">
        <Button aria-expanded={open} onClick={() => setOpen(!open)} data-braille-toggle="">
          {open ? "Hide braille" : "Show braille"}
        </Button>
        {open && result?.ok ? (
          <Button icon={<Copy size={20} />} onClick={copy} data-braille-copy="">
            Copy the braille
          </Button>
        ) : null}
      </div>
      {open ? (
        <div role="status" className="flex flex-col gap-1">
          {result === null ? (
            <p className="text-sm text-muted">Writing it in braille…</p>
          ) : result.ok ? (
            <>
              <p lang="en" className="m-0 break-all text-xl" data-testid="braille-cells">
                {result.cells}
              </p>
              <p className="m-0 text-sm text-muted">
                Nemeth braille, {[...result.cells].filter((c) => c !== " " && c !== "⠀").length} cells.
              </p>
            </>
          ) : (
            <p className="m-0 text-sm" data-testid="braille-error">
              {result.error}
            </p>
          )}
          <p id={noteId} className="m-0 text-sm text-muted">
            Not yet checked by a braille transcriber. Check it before you rely on it.
          </p>
        </div>
      ) : null}
    </div>
  );
}

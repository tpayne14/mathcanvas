import { useState } from "react";
import type { WorkspaceActions } from "../../doc/actions";
import { XBOX_MAX, type XBox, type XBoxEntries } from "../../doc/types";
import { BOX_LABELS, BOX_NAMES, quadraticSpoken, xboxChecks, xboxDone, xboxFactored, xboxHint } from "../../doc/xbox";
import { runTypedCommand } from "../../voice/voice";
import { Button } from "../base/Button";
import { useHintsAllowed } from "../classRules";
import { TextField } from "../fields";

const MARKS = { right: "✓ Right", wrong: "✗ Not yet", empty: "? Empty" } as const;

/**
 * The X-box's details (roadmap 2.10, B3): the four boxes as number fields, each with its check said in words and a
 * mark (never color alone), a Hint button that says the next step, and Write factored form. Each change is one undo
 * step. The same things can be said ("x box product 6") or typed in the command box.
 */
export function XBoxDetails({
  box,
  actions,
  registerFirstField,
}: {
  box: XBox;
  actions: WorkspaceActions;
  registerFirstField(el: HTMLElement | null): void;
}) {
  const [hint, setHint] = useState("");
  const hintsAllowed = useHintsAllowed();
  const checks = xboxChecks(box);
  const factored = xboxFactored(box);
  const commit = (name: keyof XBoxEntries, text: string) => {
    const trimmed = text.trim().replace("−", "-");
    const next: Record<string, number> = { ...box.entries };
    if (!trimmed) delete next[name];
    else {
      const n = Number(trimmed);
      if (!Number.isInteger(n) || Math.abs(n) > XBOX_MAX) return;
      next[name] = n;
    }
    actions.update(box.id, { entries: next as XBoxEntries }, `Set the ${name} box of the X-box`);
  };
  /** A box one more or one less: for a switch or dwell user, who can't type a number into the field. */
  const step = (name: keyof XBoxEntries, by: number) => {
    const next = (box.entries[name] ?? 0) + by;
    if (Math.abs(next) > XBOX_MAX) return;
    actions.update(box.id, { entries: { ...box.entries, [name]: next } }, `Set the ${name} box of the X-box`);
  };
  return (
    <div className="flex flex-col gap-3" data-testid="xbox-details">
      <p className="m-0">
        Factor <span data-testid="xbox-quadratic">{quadraticSpoken(box)}</span>. The top box is the number in front of
        x² times the number on its own, the bottom box is the number in front of x, and the left and right boxes
        multiply to the top and add to the bottom.
      </p>
      {BOX_NAMES.map((name, i) => (
        <div key={name} className="flex flex-col gap-1" data-testid={`xbox-field-${name}`}>
          <TextField
            label={BOX_LABELS[name]}
            value={box.entries[name] === undefined ? "" : String(box.entries[name])}
            onCommit={(v) => commit(name, v)}
            inputRef={i === 0 ? registerFirstField : undefined}
          />
          <div className="flex flex-wrap gap-(--mc-size-gap)" role="group" aria-label={`Change the ${name} box`}>
            <Button aria-label={`−1 from the ${name} box`} onClick={() => step(name, -1)}>
              −1
            </Button>
            <Button aria-label={`+1 to the ${name} box`} onClick={() => step(name, 1)}>
              +1
            </Button>
          </div>
          <p
            className="m-0 text-(length:--mc-text-sm)"
            data-testid={`xbox-note-${name}`}
            data-state={checks[name].state}
          >
            <strong>{MARKS[checks[name].state]}</strong>
            {checks[name].state === "empty" ? "" : `. ${checks[name].note}`}
          </p>
        </div>
      ))}
      <div className="flex flex-wrap gap-(--mc-size-gap)">
        {hintsAllowed ? <Button onClick={() => setHint(xboxHint(box))}>Hint</Button> : null}
        <Button
          onClick={() => {
            runTypedCommand("write the factored form");
          }}
          disabled={!factored}
        >
          Write factored form
        </Button>
        <Button onClick={() => actions.update(box.id, { entries: {} }, "Cleared the X-box")}>Clear the boxes</Button>
      </div>
      <p className="m-0" role="status" data-testid="xbox-hint">
        {hint}
        {xboxDone(box) && factored ? ` Factored form: ${factored.replace(/\^2/g, "²")}.` : ""}
      </p>
    </div>
  );
}

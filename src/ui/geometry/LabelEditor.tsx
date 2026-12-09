import { Eye, EyeOff, X } from "lucide-react";
import { useEffect, useId, useState, type FormEvent } from "react";
import { MAX_HAND_MARKS, type LabelOverride } from "../../doc/types";
import { Button, ToggleButton } from "../base";
import { FIELD_LOOK, FIELD_SIZE } from "../fields";
import { useBesideSpot, useCloseOnOutsidePress, type Spot } from "../floatingMenu";

const INPUT =
  `${FIELD_SIZE} w-24 ${FIELD_LOOK}`;

/**
 * A measurement's own options, beside it (docs/geometry-spec.md, sections 4.3
 * and 5): type a side's length or an angle and the shape changes to make it so;
 * hide it (a puzzle: "side AB, hidden"); write text like "x" or "2x+1" in
 * its place; or choose how many arcs the angle (or tick marks the side) has.
 * Escape, × or pressing elsewhere closes it.
 */
export function LabelEditor({
  title,
  which,
  value,
  override,
  anchor,
  onSolve,
  onHide,
  onShow,
  onWrite,
  handMark,
  onHandMark,
  onClose,
}: {
  /** "Side AB of Triangle ABC", "Angle B of Triangle ABC". */
  title: string;
  which: "side" | "angle";
  /** Its value now, as it reads ("5", "53.13"). */
  value: string;
  override: LabelOverride | undefined;
  anchor: Spot;
  /** Makes it this; returns why it can't, or null when it's done. Missing: it can't be typed (where lines cross). */
  onSolve?(typed: string, keepCenter: boolean): string | null;
  onHide(): void;
  onShow(): void;
  onWrite(text: string): void;
  /** The arcs (or tick marks) chosen for it by hand; undefined: automatic. */
  handMark: number | undefined;
  /** Chooses how many (0: none), or null: automatic. */
  onHandMark(count: number | null): void;
  onClose(): void;
}) {
  const { menu, at } = useBesideSpot(anchor);
  const [text, setText] = useState(override && "text" in override ? override.text : "");
  // Text written in its place, emptied: the value shows again, as with Show (the owner's request, 2 December 2026).
  const emptied = !text.trim() && override !== undefined && "text" in override;
  const close = () => (emptied ? onShow() : onClose());
  useCloseOnOutsidePress(menu, close);
  const valueId = useId();
  const textId = useId();
  const centerId = useId();
  const errorId = useId();
  const [typed, setTyped] = useState(value);
  const [keepCenter, setKeepCenter] = useState(false);
  const [error, setError] = useState("");
  const side = which === "side";

  // Opens with the value selected, ready to type over.
  useEffect(() => {
    const input = menu.current?.querySelector<HTMLInputElement>("input");
    input?.focus();
    input?.select();
  }, [menu]);

  const solve = (e: FormEvent) => {
    e.preventDefault();
    if (!onSolve) return;
    const problem = onSolve(typed, keepCenter);
    setError(problem ?? "");
  };
  const write = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim()) onWrite(text.trim());
    else if (emptied) onShow();
    else setError("Type what to write instead, like x.");
  };

  return (
    <div
      ref={menu}
      role="dialog"
      aria-label={`${title} options`}
      data-testid="label-editor"
      className="fixed z-[40] flex w-[min(20rem,calc(100vw-1rem))] flex-col gap-2 rounded-lg border-2 border-accent bg-bg p-2 text-fg shadow-lg"
      style={{ left: at.left, top: at.top }}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-bold">{title}</p>
        <Button
          variant="quiet"
          iconOnly
          icon={<X size={18} />}
          aria-label="Close options"
          tooltip="Close"
          onClick={close}
        />
      </div>
      {onSolve ? (
        <>
          <form onSubmit={solve} className="flex flex-wrap items-end gap-2">
            <div className="flex flex-col gap-1">
              <label htmlFor={valueId} className="text-sm font-semibold">
                {side ? "Length" : "Angle, in degrees"}
              </label>
              <input
                id={valueId}
                className={INPUT}
                inputMode="decimal"
                autoComplete="off"
                value={typed}
                aria-describedby={error ? errorId : undefined}
                aria-invalid={error ? true : undefined}
                onChange={(e) => setTyped(e.target.value)}
              />
            </div>
            <Button type="submit" variant="primary">
              {side ? "Set length" : "Set angle"}
            </Button>
          </form>
          {side ? (
            <label htmlFor={centerId} className="flex min-h-(--mc-size-target) items-center gap-2 text-sm">
              <input
                id={centerId}
                type="checkbox"
                className="size-5"
                checked={keepCenter}
                onChange={(e) => setKeepCenter(e.target.checked)}
              />
              Keep its middle still (both ends move)
            </label>
          ) : null}
          <p className="text-sm text-muted">
            {side ? "Like 5, 2.5, 3/2 or sqrt(2)." : "Like 90 or 22.5."} The shape changes to fit.
          </p>
        </>
      ) : (
        <p className="text-sm">
          {side ? "Length" : "Angle"}: <strong>{value}</strong>
        </p>
      )}
      {error ? (
        <p id={errorId} role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      ) : null}
      <form
        onSubmit={write}
        className={`flex flex-wrap items-end gap-2${onSolve ? " border-t-2 border-border pt-2" : ""}`}
      >
        <div className="flex flex-col gap-1">
          <label htmlFor={textId} className="text-sm font-semibold">
            Write instead
          </label>
          <input
            id={textId}
            className={INPUT}
            autoComplete="off"
            placeholder="x"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        <Button type="submit">Write it</Button>
      </form>
      <div role="group" aria-label={side ? "Tick marks" : "Arcs"} className="flex flex-wrap items-center gap-1">
        <span aria-hidden="true" className="min-w-16 text-sm text-muted">
          {side ? "Ticks" : "Arcs"}
        </span>
        {[null, 0, ...Array.from({ length: MAX_HAND_MARKS }, (_, i) => i + 1)].map((count) => (
          <ToggleButton
            key={String(count)}
            pressed={handMark === (count ?? undefined)}
            aria-label={count ? `${count} ${side ? "tick mark" : "arc"}${count === 1 ? "" : "s"}` : undefined}
            title={
              count === null
                ? side
                  ? "Tick marks only if it's as long as another side (with equal marks on)"
                  : "An arc while the angles are shown, a square at 90 degrees"
                : undefined
            }
            onPressedChange={() => onHandMark(count)}
          >
            {count === null ? "Auto" : count === 0 ? "None" : String(count)}
          </ToggleButton>
        ))}
      </div>
      {override ? (
        <Button icon={<Eye size={18} />} onClick={onShow} className="self-start">
          Show the {side ? "length" : "angle"}
        </Button>
      ) : (
        <Button icon={<EyeOff size={18} />} onClick={onHide} className="self-start">
          Hide the {side ? "length" : "angle"}
        </Button>
      )}
    </div>
  );
}

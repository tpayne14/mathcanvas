import { Fragment } from "react";
import { DWELL_HINT, hintFor, scanningHint, touchHintFor, type Hint, type HintContext } from "../hints";
import { useConnectMode } from "../connectMode";
import { useSettings, useMediaQuery } from "../../settings/settings";

/**
 * A key hint (docs/design-system.md, "Key hint"): one quiet line saying how to use what's in hand. No box,
 * no shadow; `--mc-hint` text at --mc-text-sm (`--mc-fg` with Accessible sizes) with the keys in regular weight; parts separated by " · ". `aria-hidden`,
 * because the same help is in the labels and #canvas-help. It never takes the pointer.
 */
export function KeyHint({
  hint,
  className = "",
  testId,
  max,
  ellipsisOk,
}: {
  hint: Hint;
  className?: string;
  testId?: string;
  /** Show only the first parts (a phone has room for two). */
  max?: number;
  /** Why this line may end in an ellipsis, for the layout check (scripts/check-overlap.mjs). */
  ellipsisOk?: string;
}) {
  const parts = max ? hint.slice(0, max) : hint;
  return (
    <p
      aria-hidden="true"
      data-testid={testId}
      data-ellipsis-ok={ellipsisOk}
      className={`mc-key-hint pointer-events-none text-center text-(length:--mc-text-sm) text-(color:--mc-hint) names:text-fg ${className}`}
    >
      {parts.map((part, i) => (
        <Fragment key={i}>
          {i ? " · " : null}
          {part.key ? (
            <kbd className="rounded-(--mc-radius-sm) border border-(color:--mc-hint) px-1 py-px font-mono">
              {part.key}
            </kbd>
          ) : null}
          {part.key ? " " : null}
          {part.text}
        </Fragment>
      ))}
    </p>
  );
}

/** While one end of a connection is chosen (Track N, step N2): what to do next. */
const CONNECTING_HINT: Hint = [{ text: "Tap the other end, marked +" }, { key: "Esc", text: "to cancel" }];

/** While a function label beside a graph has the focus: how to move it. */
const LABEL_HINT: Hint = [
  { key: "Arrows", text: "move the label along its side" },
  { key: "M", text: "to the next side" },
  { text: "Or drag it" },
];

/**
 * The shell's hint, in the top row between the two corner islands (owner's review, 8 December 2026): it truncates
 * with an ellipsis when short of room. It follows the context the shell gives it, fades with --mc-duration, and goes while the command
 * field, a menu or a dialog is open (index.css) or when the Key hints setting is off.
 */
export function ShellKeyHint({ context }: { context: HintContext | null }) {
  const on = useSettings((s) => s.keyHints);
  const phone = useMediaQuery("(width < 48rem)");
  // A phone or tablet with only touch has no keys: the hint says what a finger does.
  const touchOnly = useMediaQuery("(pointer: coarse) and (hover: none)");
  const dwell = useSettings((s) => s.dwell);
  const connecting = useConnectMode((s) => s.from !== null);
  const labelFocused = useConnectMode((s) => s.labelFocused);
  const own = connecting
    ? CONNECTING_HINT
    : labelFocused
      ? LABEL_HINT
      : context
        ? touchOnly
          ? touchHintFor(context)
          : hintFor(context)
        : null;
  // With dwell on, the line starts by saying how to press (the keys are still there to read after it).
  const scanning = useSettings((s) => s.scanning);
  const nextKey = useSettings((s) => s.scanKeyNext);
  const selectKey = useSettings((s) => s.scanKeySelect);
  const scan = scanning === "off" ? [] : scanningHint(scanning, nextKey, selectKey);
  const hint = dwell || scan.length ? [...scan, ...(dwell ? DWELL_HINT : []), ...(own ?? [])] : own;
  if (!on || !hint) return null;
  return (
    <KeyHint
      hint={hint}
      max={phone ? 2 : undefined}
      className="relative z-(--mc-z-hint) -my-1 mx-auto truncate py-1"
      testId="key-hint"
      ellipsisOk="a hint for the eyes only; the same help is in the labels and the canvas's description"
    />
  );
}

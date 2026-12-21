import { Button } from "../base";

export interface SizeChoice {
  value: number;
  /** What the readout says for this size ("Large"); the number itself when absent. */
  label?: string;
}

/**
 * How big writing is, in Details' Look section (Track Q, Q6): A− | the size | A+, three equal parts at least the
 * target size. A− and A+ step to the next smaller and larger size in `options`; at the smallest or largest the
 * button is unavailable. A size from a file that isn't one of the options is shown as it is and steps to its neighbours.
 */
export function TextSizeControl(props: {
  label: string;
  value: number;
  options: readonly SizeChoice[];
  onChange(value: number): void;
}) {
  const sorted = [...props.options].sort((a, b) => a.value - b.value);
  const smaller = [...sorted].reverse().find((o) => o.value < props.value);
  const larger = sorted.find((o) => o.value > props.value);
  const here = sorted.find((o) => o.value === props.value);
  const word = props.label.toLowerCase();
  return (
    <div role="group" aria-label={props.label} className="flex min-w-0 flex-col gap-1" data-testid="text-size">
      <span aria-hidden="true" className="text-(length:--mc-text-sm) text-muted">
        {props.label}
      </span>
      <div className="grid grid-cols-3 gap-(--mc-size-gap)">
        <Button
          disabled={!smaller}
          onClick={() => smaller && props.onChange(smaller.value)}
          data-testid="text-size-smaller"
        >
          A−<span className="sr-only"> smaller {word}</span>
        </Button>
        <span
          className="flex min-h-(--mc-size-target) items-center justify-center font-bold"
          data-testid="text-size-value"
        >
          {here?.label ?? String(Math.round(props.value))}
        </span>
        <Button
          disabled={!larger}
          onClick={() => larger && props.onChange(larger.value)}
          data-testid="text-size-larger"
        >
          A+<span className="sr-only"> larger {word}</span>
        </Button>
      </div>
    </div>
  );
}

import { useRef, type ComponentPropsWithRef, type KeyboardEvent, type ReactNode } from "react";
import { stepIndex } from "./behaviour";
import { FOCUS_RING, TRANSITION } from "./styles";
import { tabId, tabPanelId } from "./tabIds";

export type TabOption<T extends string = string> = {
  value: T;
  /** The words on the tab. Always given. */
  label: string;
  /** A short count or note after the words ("5"), shown as "List · 5" and part of the tab's name. */
  note?: ReactNode;
};

export type TabsProps<T extends string = string> = Omit<
  ComponentPropsWithRef<"div">,
  "role" | "aria-label" | "aria-labelledby" | "children" | "onChange" | "defaultValue"
> & {
  /** What the tabs are about, read by screen readers ("Board panel"). */
  label: string;
  /** Two to four tabs, in order. */
  tabs: readonly TabOption<T>[];
  /** The chosen tab. Controlled: the tabs only ask for a change, through `onValueChange`. */
  value: NoInfer<T>;
  onValueChange: (value: NoInfer<T>) => void;
  /** Gives each tab the id `${idPrefix}-tab-${value}` and `aria-controls` of `${idPrefix}-panel-${value}`. */
  idPrefix: string;
};

const KEY_STEPS: Record<string, 1 | -1> = { ArrowRight: 1, ArrowLeft: -1 };

/**
 * Tabs (docs/design-system.md, section 9), following the WAI-ARIA tabs pattern: a `role="tablist"` of
 * `role="tab"` buttons with `aria-selected`, one tab stop (the chosen tab), and the left and right arrow
 * keys, Home and End moving to a tab and choosing it (automatic activation: the panels are already there,
 * so choosing is instant). Each tab's panel is `role="tabpanel"`, named by its tab, with the ids above.
 *
 * Looks (sections 5 and 7): at least --mc-size-target tall, --mc-size-gap apart; the chosen tab is bold with
 * the `selected` fill and a 2px `accent` underline, so not color alone.
 */
export function Tabs<T extends string>(props: TabsProps<T>) {
  const { label, tabs, value, onValueChange, idPrefix, className = "", ...rest } = props;
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const chosen = Math.max(
    0,
    tabs.findIndex((t) => t.value === value),
  );

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, from: number) => {
    const step = KEY_STEPS[event.key];
    let to: number;
    if (step) to = stepIndex(tabs.length, from, step, () => true);
    else if (event.key === "Home") to = 0;
    else if (event.key === "End") to = tabs.length - 1;
    else return;
    event.preventDefault();
    const tab = tabs[to];
    if (!tab) return;
    buttons.current[to]?.focus();
    if (tab.value !== value) onValueChange(tab.value);
  };

  return (
    <div role="tablist" aria-label={label} className={`flex items-center gap-(--mc-size-gap) ${className}`} {...rest}>
      {tabs.map((tab, index) => {
        const selected = index === chosen;
        return (
          <button
            key={tab.value}
            ref={(el) => {
              buttons.current[index] = el;
            }}
            id={tabId(idPrefix, tab.value)}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={tabPanelId(idPrefix, tab.value)}
            tabIndex={selected ? 0 : -1}
            onClick={() => {
              if (tab.value !== value) onValueChange(tab.value);
            }}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={[
              "inline-flex min-h-(--mc-size-target) min-w-(--mc-size-target) items-center justify-center gap-1 px-3 font-sans leading-tight whitespace-nowrap",
              "rounded-(--mc-radius) border-0 border-b-2 border-solid border-transparent bg-transparent text-(length:--mc-text-base) text-fg",
              TRANSITION,
              FOCUS_RING,
              "aria-selected:border-accent aria-selected:bg-selected aria-selected:font-bold",
              "not-aria-selected:hover:bg-surface-2",
            ].join(" ")}
          >
            {tab.label}
            {tab.note !== undefined ? <span className="font-normal"> · {tab.note}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

import { ArrowLeft, Layers } from "lucide-react";
import { useEffect, useMemo, useRef, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { Button, Drawer, Tabs } from "../base";
import { tabId, tabPanelId } from "../base/tabIds";
import type { DocObject } from "../../doc/types";
import { iconFor } from "../objectIcon";

export type BoardTab = "list" | "details";

export const BOARD_PANEL_ID = "board-panel";

/**
 * The Board panel (Track Q, Q5; docs/design-system.md, section 9, "Floating panel" and "Tabs"): the List and the
 * Details of what's on the board as two tabs of one panel, opened and closed by one button in the top bar. On a
 * wide screen it floats over the board at its right edge without moving anything; on a portrait phone it is the
 * bottom sheet the drawers were (`phoneClassName`).
 *
 * Both tabs stay on the page (the inactive one `hidden`), so what's typed in Find, the open stroke groups and the
 * details' fields are still there when the tab comes back. Escape inside a field being edited leaves the field for
 * the tab; Escape anywhere else closes the panel and returns focus to its button.
 */
export function BoardPanel(props: {
  tab: BoardTab;
  onTab(tab: BoardTab): void;
  onClose(): void;
  /** How many things are on this page: "List · 5". */
  count: number;
  /** The selected objects, for the Details tab's header. */
  selected: readonly DocObject[];
  /** The tab's content. */
  list: ReactNode;
  details: ReactNode;
  /** The selected object's name, edited in place (Details' heading), when one thing is selected. */
  name?: ReactNode;
  /** Back to list: shows the list again with the selected row focused. */
  onBack(): void;
  /** The panel's button, which gets focus back on closing. */
  returnFocus: RefObject<HTMLElement | null>;
  /** Opened by the student: move focus into the tab. Otherwise (it was saved open) leave it where it is. */
  takeFocus: boolean;
  /** Classes for where it sits on a phone (a bottom sheet under the top row). Absent: it floats. */
  phoneClassName?: string;
  /** Where a floating panel sits and how tall it can be. */
  floatingClassName: string;
  inert?: boolean;
}) {
  const { tab, selected } = props;
  const latest = useRef(tab);
  useEffect(() => {
    latest.current = tab;
  }, [tab]);
  const body = useRef<HTMLElement | null>(typeof document === "undefined" ? null : document.body);
  // Where focus goes on opening, worked out when the panel mounts: the list's selected (or first) row, or Details' first field.
  const initialFocus = useMemo<RefObject<HTMLElement | null>>(
    () => ({
      get current() {
        if (!props.takeFocus) return body.current;
        return latest.current === "list"
          ? document.querySelector<HTMLElement>('#outline [role="option"][tabindex="0"]')
          : document.querySelector<HTMLElement>(
              "#details-region input, #details-region textarea, #details-region math-field",
            );
      },
      set current(_value) {},
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once, as the panel opens
    [],
  );

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    const target = event.target as HTMLElement;
    const editing = target.matches('input, textarea, math-field, [contenteditable=""], [contenteditable="true"]');
    if (!editing) return;
    // A field being edited keeps Escape for itself: it leaves the field, for the tab. A second Escape closes.
    event.preventDefault();
    event.stopPropagation();
    document.getElementById(tabId(BOARD_PANEL_ID, latest.current))?.focus();
  };

  const only = selected.length === 1 ? selected[0]! : null;
  return (
    <Drawer
      open
      id={BOARD_PANEL_ID}
      title="Board"
      onClose={props.onClose}
      floating={!props.phoneClassName}
      floatingClassName={props.floatingClassName}
      className={props.phoneClassName ?? ""}
      bodyClassName="flex flex-col p-0"
      headerExtra={
        <Tabs
          label="Board panel"
          idPrefix={BOARD_PANEL_ID}
          value={tab}
          onValueChange={props.onTab}
          tabs={[
            { value: "list", label: "List", note: props.count },
            { value: "details", label: "Details" },
          ]}
        />
      }
      initialFocus={initialFocus}
      returnFocus={props.returnFocus}
      onKeyDown={onKeyDown}
      inert={props.inert}
    >
      <div
        role="tabpanel"
        id={tabPanelId(BOARD_PANEL_ID, "list")}
        aria-labelledby={tabId(BOARD_PANEL_ID, "list")}
        hidden={tab !== "list"}
        className="flex min-h-0 flex-1 flex-col"
      >
        <div id="outline-region" tabIndex={-1} className="flex min-h-0 flex-1 flex-col">
          {props.list}
        </div>
      </div>
      <div
        role="tabpanel"
        id={tabPanelId(BOARD_PANEL_ID, "details")}
        aria-labelledby={tabId(BOARD_PANEL_ID, "details")}
        hidden={tab !== "details"}
        className="flex min-h-0 flex-1 flex-col"
      >
        <div className="flex items-center gap-2 border-0 border-b border-solid border-line px-2 py-2">
          <Button
            variant="quiet"
            iconOnly
            icon={<ArrowLeft size={20} />}
            aria-label="Back to list"
            data-testid="details-back"
            onClick={props.onBack}
          />
          <span aria-hidden="true" className="flex shrink-0 text-muted">
            {only ? iconFor(only) : <Layers size={18} />}
          </span>
          {only && props.name ? (
            props.name
          ) : (
            <span className="min-w-0 truncate font-bold" data-testid="details-title">
              {selected.length > 1 ? `${selected.length} things` : "Nothing selected"}
            </span>
          )}
        </div>
        <div id="details-region" className="min-h-0 flex-1 overflow-y-auto">
          {props.details}
        </div>
      </div>
    </Drawer>
  );
}

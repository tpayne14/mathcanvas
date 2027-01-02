import { PanelRight, Users, Volume2 } from "lucide-react";
import type { ReactNode, RefObject } from "react";
import { CLASSES_ON } from "../../classesOn";
import { ToolButton, Tooltip } from "../base";
import { ISLAND, OPENED } from "../base/styles";
import { MainMenu, type MenuItem } from "../MainMenu";
import { useSettings } from "../../settings/settings";
import { QuickSettings } from "./QuickSettings";
import { CommandField, type CommandFieldProps } from "./CommandField";

export interface TopCornersProps extends Pick<
  CommandFieldProps,
  "onRun" | "onReturnFocus" | "focusRequest" | "selected"
> {
  /** The main menu's items and its save-status footer. */
  menuItems: readonly MenuItem[];
  menuFooter: ReactNode;
  /** The board's name, if it has one. */
  boardName?: string;
  /** A quiet mark that says whether the work is saved, first in the right island, where it stays in sight. */
  saved?: ReactNode;
  /** "Read selected" or "Read board". */
  readLabel: string;
  speechSupported: boolean;
  onRead(): void;
  /** The Board panel (the List and Details as two tabs): open or not, and its one button. */
  panelOpen: boolean;
  onTogglePanel(): void;
  /**
   * The Class button (Teacher mode): a signed-in teacher's class panel, else the page about the paid version.
   * `classOpen` says whether the panel is open; left out when the button leads to the page.
   */
  onClass(): void;
  classOpen?: boolean;
  classRef?: RefObject<HTMLButtonElement | null>;
  /** Opens the full Settings. */
  onAllSettings(): void;
  /** A portrait phone: the command field is a search icon, and the key hint has a line of its own. */
  phone: boolean;
  /** The Board panel button, which the panel returns focus to when it closes. */
  panelRef?: RefObject<HTMLButtonElement | null>;
  /** The key hint, shown in the top row between the islands. */
  hint?: ReactNode;
  /** The hint goes on a line of its own under the islands (a phone, where there is no room between them). */
  hintBelow?: boolean;
  inert?: boolean;
}

/**
 * The top corners (docs/design-system.md; Compact UI, Step 6), two islands over the board in place of a bar. Top left:
 * the menu (the logo), the board's name and the command field with the mic inside. Top right, the same on every screen:
 * Read aloud, the Board panel, Class (Teacher only) and Settings. Both carry `data-canvas-bar="top"`, which F6, the
 * letter shortcuts and the graph panel look for. On a portrait phone the command field is a search icon that spreads
 * the field across the top, and the key hint goes on a line of its own under the islands.
 */
export function TopCorners(props: TopCornersProps) {
  const { phone, panelRef, classRef } = props;
  const mode = useSettings((s) => s.mode);
  return (
    <div className="flex w-full flex-wrap items-start justify-between gap-2" data-testid="top-corners">
      <header
        data-canvas-bar="top"
        data-scan-clear=""
        inert={props.inert}
        className={`${ISLAND} items-start ${phone ? "z-(--mc-z-top) has-[[role=combobox]]:z-[calc(var(--mc-z-top)+1)]" : "z-(--mc-z-top)"}`}
      >
        <MainMenu items={props.menuItems} footer={props.menuFooter} />
        {phone ? null : (
          <>
            {props.boardName ? (
              <Tooltip label={props.boardName}>
                <span className="flex min-h-(--mc-size-target) max-w-48 items-center truncate px-1.5 font-bold">
                  {props.boardName}
                </span>
              </Tooltip>
            ) : null}
            <span aria-hidden="true" className="mx-1 w-px self-stretch bg-line" />
          </>
        )}
        <CommandField
          phone={phone}
          focusRequest={props.focusRequest}
          selected={props.selected}
          onRun={props.onRun}
          onReturnFocus={props.onReturnFocus}
        />
      </header>
      <div
        data-hint-slot=""
        className={`min-w-0 self-center ${
          // Clear of the scanning panel at the row's end, while there is one.
          props.hintBelow ? "order-last basis-full" : "flex-1 pe-[var(--mc-scan-room,0px)]"
        }`}
      >
        {props.hint}
      </div>
      <div data-canvas-bar="top" data-scan-anchor="" inert={props.inert} className={`${ISLAND} z-(--mc-z-top) ms-auto`}>
        {props.saved}
        <ToolButton
          nameBySize
          tooltipPlacement="bottom"
          label={props.readLabel}
          shortLabel="Read"
          icon={<Volume2 size={20} />}
          pressed={null}
          onSelect={props.onRead}
          disabled={!props.speechSupported}
          title={props.speechSupported ? undefined : "This browser can't read aloud"}
          className="shrink-0"
        />
        <ToolButton
          ref={panelRef}
          nameBySize
          tooltipPlacement="bottom"
          label="Board panel"
          shortLabel="Board"
          icon={<PanelRight size={20} />}
          pressed={null}
          aria-expanded={props.panelOpen}
          aria-controls="board-panel"
          title="Board panel: list and details"
          onSelect={props.onTogglePanel}
          className={`shrink-0 ${OPENED}`}
        />
        {CLASSES_ON && mode === "teacher" ? (
          <ToolButton
            ref={classRef}
            nameBySize
            tooltipPlacement="bottom"
            label="Class"
            icon={<Users size={20} />}
            pressed={null}
            aria-expanded={props.classOpen}
            aria-controls={props.classOpen === undefined ? undefined : "class-panel"}
            onSelect={props.onClass}
            className={`shrink-0 ${OPENED}`}
          />
        ) : null}
        <QuickSettings onAllSettings={props.onAllSettings} />
      </div>
    </div>
  );
}

import { List, PanelRight, Users, Volume2 } from "lucide-react";
import type { ReactNode, RefObject } from "react";
import { ToolButton, Tooltip } from "../base";
import { ISLAND } from "../base/styles";
import { MainMenu, type MenuItem } from "../MainMenu";
import { useSettings } from "../../settings/settings";
import { AaMenu } from "./AaMenu";
import { CommandField, type CommandFieldProps } from "./CommandField";

export interface TopCornersProps extends Pick<CommandFieldProps, "onRun" | "onReturnFocus" | "focusRequest"> {
  /** The main menu's items and its save-status footer. */
  menuItems: readonly MenuItem[];
  menuFooter: ReactNode;
  /** The board's name, if it has one. */
  boardName?: string;
  /** "Read selected" or "Read board". */
  readLabel: string;
  speechSupported: boolean;
  onRead(): void;
  listOpen: boolean;
  onToggleList(): void;
  detailsOpen: boolean;
  onToggleDetails(): void;
  /** The Class button (Teacher mode): opens what says classes are coming. */
  onClass(): void;
  /** Whether the page's locked background is unlocked for editing, and the switch for it (Teacher mode, in Aa). */
  backgroundEditing?: boolean;
  onBackgroundEditing?(on: boolean): void;
  /** A portrait phone: Menu and a search icon at the top left, and List, Details and Class inside Aa. */
  phone: boolean;
  /** The List and Details buttons, which the drawers return focus to when they close. */
  listRef?: RefObject<HTMLButtonElement | null>;
  detailsRef?: RefObject<HTMLButtonElement | null>;
  /** The key hint, shown in the top row between the islands. */
  hint?: ReactNode;
  inert?: boolean;
}

/** A button in the top-right island: its icon, with a tooltip, or with Accessible sizes its name under it. */
const OPEN = "aria-expanded:border-accent aria-expanded:bg-selected aria-expanded:font-bold";

/**
 * The top corners (docs/design-system.md; Compact UI, Step 6), two islands over the board in place of a bar:
 * top left, the menu, the board's name and the command field with the mic inside; top right, Read aloud,
 * List, Details, Class (Teacher only) and Aa. Both carry `data-canvas-bar="top"`, which F6, the letter
 * shortcuts and the graph panel look for. On a portrait phone the top left is Menu and a search icon that
 * spreads the field across the top, and List, Details and Class are in the Aa panel.
 */
export function TopCorners(props: TopCornersProps) {
  const { phone, listRef, detailsRef } = props;
  const mode = useSettings((s) => s.mode);
  return (
    <div className="flex w-full items-start justify-between gap-2" data-testid="top-corners">
      <header data-canvas-bar="top" inert={props.inert} className={`${ISLAND} z-(--mc-z-top) items-start`}>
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
          onRun={props.onRun}
          onReturnFocus={props.onReturnFocus}
        />
      </header>
      <div className="min-w-0 flex-1 self-center">{props.hint}</div>
      <div data-canvas-bar="top" inert={props.inert} className={`${ISLAND} z-(--mc-z-top)`}>
        <ToolButton
          nameBySize
          label={props.readLabel}
          icon={<Volume2 size={20} />}
          pressed={null}
          onSelect={props.onRead}
          disabled={!props.speechSupported}
          title={props.speechSupported ? undefined : "This browser can't read aloud"}
          className="shrink-0"
        />
        {phone ? null : (
          <>
            <ToolButton
              ref={listRef}
              nameBySize
              label="List"
              icon={<List size={20} />}
              pressed={null}
              aria-expanded={props.listOpen}
              aria-controls="list-drawer"
              onSelect={props.onToggleList}
              className={`shrink-0 ${OPEN}`}
            />
            <ToolButton
              ref={detailsRef}
              nameBySize
              label="Details"
              icon={<PanelRight size={20} />}
              pressed={null}
              aria-expanded={props.detailsOpen}
              aria-controls="details-drawer"
              onSelect={props.onToggleDetails}
              className={`shrink-0 ${OPEN}`}
            />
            {mode === "teacher" ? (
              <ToolButton
                nameBySize
                label="Class"
                icon={<Users size={20} />}
                pressed={null}
                aria-haspopup="dialog"
                onSelect={props.onClass}
                className="shrink-0"
              />
            ) : null}
          </>
        )}
        <AaMenu
          phone={phone}
          listRef={listRef}
          detailsRef={detailsRef}
          listOpen={props.listOpen}
          detailsOpen={props.detailsOpen}
          onToggleList={props.onToggleList}
          onToggleDetails={props.onToggleDetails}
          onClass={props.onClass}
          backgroundEditing={props.backgroundEditing}
          onBackgroundEditing={props.onBackgroundEditing}
        />
      </div>
    </div>
  );
}

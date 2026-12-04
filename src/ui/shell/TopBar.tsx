import { Command, Fullscreen, List, Minimize, PanelRight, Square, Users, Volume2 } from "lucide-react";
import type { ReactNode, RefObject } from "react";
import { Button } from "../base";
import { MainMenu, type MenuItem } from "../MainMenu";
import { useFullscreen } from "../useFullscreen";
import { VoiceButton } from "../VoiceControls";
import { WorkspaceSelect } from "./WorkspaceSelect";
import { useSettings } from "../../settings/settings";
import { AaMenu } from "./AaMenu";

export interface TopBarProps {
  /** The Class button (Teacher mode): opens what says classes are coming. */
  onClass(): void;
  /** The main menu's items and its save-status footer. */
  menuItems: readonly MenuItem[];
  menuFooter: ReactNode;
  /** The board's name, if it has one. */
  boardName?: string;
  /** Opens the "What do you want to do?" box (Step 3 builds it; until then, Add object). */
  onCommand(): void;
  /** "Read selected" or "Read board". */
  readLabel: string;
  speechSupported: boolean;
  speaking: boolean;
  onRead(): void;
  onStopReading(): void;
  /** The outline list (a sidebar for now, a drawer in Step 2). */
  listOpen: boolean;
  onToggleList(): void;
  /** Opens the Details drawer (until the contextual bar's More menu has Details, in Step 5). */
  detailsOpen: boolean;
  onToggleDetails(): void;
  /** A phone either way up: every button is its icon, and the wordmark and board name are hidden. */
  compact: boolean;
  /** The List and Details buttons, which the drawers return focus to when they close. */
  listRef?: RefObject<HTMLButtonElement | null>;
  detailsRef?: RefObject<HTMLButtonElement | null>;
  inert?: boolean;
}

/**
 * The top bar (docs/design-system.md, prototype `header.top`): a solid bar above the board, not floating.
 * Left to right: menu, brand, the board's name, the command box, read aloud, hold to talk, full screen,
 * List and Aa. The course workspace select and the Student/Teacher control join it in Steps 11 and 12.
 * It is the `<header data-canvas-bar="top">` that F6, the letter shortcuts and the graph panel look for.
 * At 44 px or more per control, 8 px apart; on a narrow screen it wraps to a second row and drops the
 * wordmark and the board's name.
 */
export function TopBar(props: TopBarProps) {
  const fullscreen = useFullscreen();
  const { compact } = props;
  const mode = useSettings((s) => s.mode);
  /** A button with its word, or (compact) only its icon, the word kept as its name. */
  const words = (label: string, icon: ReactNode, extra: ButtonExtra = {}) =>
    compact ? (
      <Button iconOnly icon={icon} aria-label={label} title={extra.title ?? label} {...extra.props} />
    ) : (
      <Button icon={icon} title={extra.title} {...extra.props}>
        {label}
      </Button>
    );
  return (
    <header
      data-canvas-bar="top"
      inert={props.inert}
      className="relative z-(--mc-z-top) flex shrink-0 flex-wrap items-center gap-2 border-b-2 border-border bg-bg p-2"
    >
      <MainMenu items={props.menuItems} footer={props.menuFooter} />
      {compact ? null : (
        <span aria-hidden="true" className="px-1 text-lg font-bold">
          MathCanvas
        </span>
      )}
      {props.boardName && !compact ? (
        <span className="max-w-48 truncate font-semibold" title={props.boardName}>
          {props.boardName}
        </span>
      ) : null}
      {compact ? (
        <Button
          iconOnly
          icon={<Command size={20} />}
          aria-label="What do you want to do?"
          onClick={props.onCommand}
          aria-haspopup="dialog"
          aria-keyshortcuts="/"
        />
      ) : (
        <Button
          icon={<Command size={20} />}
          onClick={props.onCommand}
          aria-haspopup="dialog"
          aria-keyshortcuts="/"
          className="min-w-0 flex-[1_1_16rem] justify-start text-muted sm:max-w-md"
        >
          <span className="truncate">What do you want to do?</span>
          <kbd aria-hidden="true" className="ms-auto rounded border border-border px-1.5 text-sm">
            /
          </kbd>
        </Button>
      )}
      {compact ? null : <WorkspaceSelect />}
      <div className="ms-auto flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Read aloud" className="flex items-center gap-2">
          {words(props.readLabel, <Volume2 size={20} />, {
            title: props.speechSupported ? props.readLabel : "This browser can't read aloud",
            props: { onClick: props.onRead, disabled: !props.speechSupported },
          })}
          <Button
            iconOnly
            icon={<Square size={20} />}
            aria-label="Stop"
            title="Stop reading"
            onClick={props.onStopReading}
            disabled={!props.speaking}
          />
        </div>
        <VoiceButton compact={compact} />
        {fullscreen.supported ? (
          <Button
            iconOnly
            icon={fullscreen.on ? <Minimize size={20} /> : <Fullscreen size={20} />}
            aria-label={fullscreen.on ? "Leave full screen" : "Full screen"}
            aria-pressed={fullscreen.on}
            data-testid="fullscreen"
            onClick={fullscreen.toggle}
          />
        ) : null}
        {words("List", <List size={20} />, {
          props: {
            ref: props.listRef,
            "aria-expanded": props.listOpen,
            "aria-controls": "list-drawer",
            onClick: props.onToggleList,
          },
        })}
        {words("Details", <PanelRight size={20} />, {
          props: {
            ref: props.detailsRef,
            "aria-expanded": props.detailsOpen,
            "aria-controls": "details-drawer",
            onClick: props.onToggleDetails,
          },
        })}
        {mode === "teacher" && !compact
          ? words("Class", <Users size={20} />, {
              props: { onClick: props.onClass, "aria-haspopup": "dialog" },
            })
          : null}
        <AaMenu compact={compact} />
      </div>
    </header>
  );
}

interface ButtonExtra {
  title?: string;
  props?: Record<string, unknown>;
}

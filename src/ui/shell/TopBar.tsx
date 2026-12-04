import { Command, Fullscreen, List, Minimize, Square, Volume2 } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "../base";
import { MainMenu, type MenuItem } from "../MainMenu";
import { useFullscreen } from "../useFullscreen";
import { VoiceButton } from "../VoiceControls";
import { AaMenu } from "./AaMenu";

export interface TopBarProps {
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
  return (
    <header
      data-canvas-bar="top"
      inert={props.inert}
      className="relative z-[25] flex shrink-0 flex-wrap items-center gap-2 border-b-2 border-border bg-bg p-2"
    >
      <MainMenu items={props.menuItems} footer={props.menuFooter} />
      <span aria-hidden="true" className="px-1 text-lg font-bold max-[48rem]:hidden">
        MathCanvas
      </span>
      {props.boardName ? (
        <span className="max-w-48 truncate font-semibold max-[48rem]:hidden" title={props.boardName}>
          {props.boardName}
        </span>
      ) : null}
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
      <div className="ms-auto flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Read aloud" className="flex items-center gap-2">
          <Button
            icon={<Volume2 size={20} />}
            onClick={props.onRead}
            disabled={!props.speechSupported}
            title={props.speechSupported ? props.readLabel : "This browser can't read aloud"}
          >
            {props.readLabel}
          </Button>
          <Button
            iconOnly
            icon={<Square size={20} />}
            aria-label="Stop"
            title="Stop reading"
            onClick={props.onStopReading}
            disabled={!props.speaking}
          />
        </div>
        <VoiceButton />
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
        <Button
          icon={<List size={20} />}
          aria-expanded={props.listOpen}
          aria-controls="sidebar-content"
          onClick={props.onToggleList}
        >
          List
        </Button>
        <AaMenu />
      </div>
    </header>
  );
}

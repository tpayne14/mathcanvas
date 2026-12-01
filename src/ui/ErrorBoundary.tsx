import { Component, type ErrorInfo, type ReactNode } from "react";
import { workspace } from "../doc/workspace";
import { announce } from "../a11y/announcer";
import { useSaveStatus } from "../persistence/autosave";
import { downloadDocument } from "../persistence/file";
import { Button } from "./base";

/**
 * The safety net for errors (the owner's request, 1 December 2026): an error while something is drawn no
 * longer takes the whole page down (the blank page of 30 November). Around the board, the toolbars and panels
 * stay and the board's place says what happened, with a button that brings it back; around the whole app, a
 * page that says what happened, with Reload. Either way the work is kept: the board's document lives in the
 * store, not in what's drawn, and autosave writes what's waiting when the app stops.
 *
 * Nothing about the error leaves the device (Guiding rule 2): it goes to the browser's console only.
 */

type Props = {
  /** "board": in the board's place, keeping the rest of the app; "app": the whole page. */
  scope: "board" | "app";
  children: ReactNode;
};

type State = { failed: boolean };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`MathCanvas caught an error (${this.props.scope}).`, error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return this.props.scope === "board" ? (
      <BoardStopped onRetry={() => this.setState({ failed: false })} />
    ) : (
      <AppStopped />
    );
  }
}

/** What's said about the work: kept, and saved on this device when it can be. */
function workKept(): string {
  return useSaveStatus.getState().status === "unavailable"
    ? "Your work is still here, but this browser can't keep it after a reload: save a copy to a file first."
    : "Your work is saved on this device.";
}

/** Saves the board to a file, as the menu's Save file does: always possible, whatever stopped. */
function SaveCopy() {
  return (
    <Button
      onClick={() => {
        const name = downloadDocument(workspace.store.getState().doc);
        announce(`Saved a copy named ${name} to your downloads.`);
      }}
    >
      Save a copy to a file
    </Button>
  );
}

function BoardStopped({ onRetry }: { onRetry(): void }) {
  return (
    <div className="flex h-full items-center justify-center p-4 pt-32" data-testid="board-stopped">
      <div
        role="alert"
        className="max-w-prose space-y-4 rounded-(--mc-radius-lg) border border-border bg-bg p-6 text-fg"
      >
        <p className="text-(length:--mc-text-lg) font-bold">The board ran into a problem and stopped.</p>
        <p>{workKept()} Show the board again to carry on. If it keeps stopping, reload the page.</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={onRetry}>
            Show the board again
          </Button>
          <Button onClick={() => window.location.reload()}>Reload the page</Button>
          <SaveCopy />
        </div>
      </div>
    </div>
  );
}

function AppStopped() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-bg p-4 text-fg" data-testid="app-stopped">
      <div role="alert" className="max-w-prose space-y-4 rounded-(--mc-radius-lg) border border-border p-6">
        <h1 className="text-(length:--mc-text-lg) font-bold">MathCanvas ran into a problem and stopped.</h1>
        <p>{workKept()} Reload the page to carry on where you left off.</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => window.location.reload()}>
            Reload the page
          </Button>
          <SaveCopy />
        </div>
      </div>
    </main>
  );
}

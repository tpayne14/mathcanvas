import { Button } from "../ui/base";
import { dismissUpdate, takeUpdate, useUpdate } from "./update";
import { UPDATE_WORDS } from "./words";

/**
 * "A new version is ready": at the bottom of the page, out of the way, without taking focus. The live region is on
 * the page from the start so that what appears in it is announced, politely.
 */
export function UpdateNotice() {
  const { waiting, otherTabs, dismissed } = useUpdate();
  const shown = waiting !== null && !dismissed;
  return (
    <div
      role="status"
      data-scan-region="update"
      data-testid="update-notice"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center p-2 print:hidden"
    >
      {shown ? (
        <div
          role="group"
          aria-label={UPDATE_WORDS.label}
          className="pointer-events-auto flex max-w-full flex-wrap items-center gap-2 rounded-(--mc-radius-lg) border-(length:--mc-border-width) border-solid border-border bg-bg p-3 font-sans text-(length:--mc-text-base) leading-(--mc-leading) text-fg shadow-(--mc-shadow)"
        >
          <p className="m-0 max-w-full">{otherTabs ? UPDATE_WORDS.otherTabs : UPDATE_WORDS.ready}</p>
          <Button variant="primary" size="key" onClick={takeUpdate}>
            {UPDATE_WORDS.reload}
          </Button>
          <Button variant="quiet" size="key" onClick={dismissUpdate}>
            {UPDATE_WORDS.later}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

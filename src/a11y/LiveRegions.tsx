import { renderMessage, useAnnouncements } from "./announcer";

/** The two live regions every announcement goes through. Render once, near the end of the page. */
export function LiveRegions() {
  const { polite, assertive } = useAnnouncements();
  return (
    <>
      <div className="sr-only" aria-live="polite" aria-atomic="true" data-testid="announcer-polite">
        {renderMessage(polite)}
      </div>
      <div className="sr-only" aria-live="assertive" aria-atomic="true" data-testid="announcer-assertive">
        {renderMessage(assertive)}
      </div>
    </>
  );
}

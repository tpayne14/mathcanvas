/** A very quiet icon that says whether the latest marks are saved, with the same words on hover and focus. */
import { useEffect, useRef } from "react";
import { announce } from "../../../a11y/announcer";
import { BUTTON_BASE } from "../../../ui/base/styles";
import { Tooltip } from "../../../ui/base/Tooltip";
import { SAVE_MARK, type SaveMarkState } from "./words";

/**
 * Said aloud only when something goes wrong (`trouble`; null where it is already said elsewhere), and when all is
 * saved again after that: never at each save.
 */
export function SaveMark({ state, trouble }: { state: SaveMarkState; trouble: string | null }) {
  const { words, icon: Icon } = SAVE_MARK[state];
  const wrong = useRef(false);
  useEffect(() => {
    if (state === "unsaved") {
      if (!wrong.current && trouble) announce(trouble);
      wrong.current = true;
    } else if (state === "saved" && wrong.current) {
      wrong.current = false;
      announce(SAVE_MARK.saved.words);
    }
  }, [state, trouble]);
  return (
    <Tooltip label={words}>
      <button
        type="button"
        aria-label={words}
        data-save-mark={state}
        className={`${BUTTON_BASE} min-h-(--mc-size-target-key) min-w-(--mc-size-target-key) shrink-0 border-transparent bg-transparent ${state === "unsaved" ? "text-fg" : "text-muted"}`}
      >
        <Icon aria-hidden="true" className="size-(--mc-size-icon)" />
      </button>
    </Tooltip>
  );
}

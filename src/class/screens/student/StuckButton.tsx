/** "I'm stuck", one for each class the page is in; the teacher sees who asked, and can clear it. */
import { Hand } from "lucide-react";
import { announce } from "../../../a11y/announcer";
import { ToggleButton } from "../../../ui/base";
import { stuckOf } from "../../logic/live/rooms";
import { sayStuck, useRooms } from "./useRooms";
import { stuckWords } from "./words";

/** `names`: the classes' names, to tell several apart. */
export function StuckButtons({ names }: { names?: Record<string, string> }) {
  const { classes } = useRooms();
  const all = Object.entries(classes);
  return (
    <>
      {all.map(([classId, now]) => {
        const stuck = stuckOf(now);
        return (
          <ToggleButton
            key={classId}
            className="max-w-full whitespace-normal"
            icon={<Hand size={20} />}
            pressed={stuck}
            aria-disabled={!now.room || undefined}
            onPressedChange={(on) => now.room && announce(sayStuck(classId, on))}
          >
            {stuckWords(stuck, all.length > 1 ? names?.[classId] : undefined)}
          </ToggleButton>
        );
      })}
    </>
  );
}

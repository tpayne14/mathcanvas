/**
 * The warnings before the yearly deletion (from 1 August, stronger in the last week), on the class list and on each
 * class that goes. It can be put away until tomorrow, never for good.
 */
import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import type { MeBody } from "../../../../shared/auth";
import type { ClassBody } from "../../../../shared/classes";
import { Button } from "../../../ui/base";
import { deletionWarning, hideWarning, warningHidden } from "../../logic/keeping";
import { Go, WRAP } from "../ui";
import { day } from "../words";
import { DownloadClass } from "./Download";
import { daysLeft, WARNING } from "./words";

/** With `c`, only for that class, with its download here; without, every class that goes, each with a link. */
export function YearEndWarning({ me, c }: { me: MeBody; c?: ClassBody }) {
  const [hidden, setHidden] = useState(() => warningHidden(me.user.id));
  const warning = deletionWarning(me);
  if (!warning || hidden || (c && !warning.classes.some((d) => d.classId === c.id))) return null;
  const heading = warning.lastWeek ? WARNING.last : WARNING.first;
  return (
    <section
      aria-label={heading}
      className={`mb-3 flex flex-col items-start gap-(--mc-size-gap) rounded-(--mc-radius) border-solid bg-warn-bg p-3 ${warning.lastWeek ? "border-4 border-danger" : "border-(length:--mc-border-width) border-border"}`}
    >
      <h2 className="m-0 flex items-center gap-2 text-(length:--mc-text-lg)">
        <TriangleAlert size={24} aria-hidden="true" className="shrink-0" />
        {heading}
      </h2>
      <p className={`m-0 ${WRAP} ${warning.lastWeek ? "font-bold" : ""}`}>
        {c ? "This class is" : "These classes are"} deleted on {day(warning.deleteOn)}, {daysLeft(warning.daysLeft)},
        with their work, goals and reports. Download what you need to keep.
      </p>
      {c ? (
        <DownloadClass c={c} userId={me.user.id} />
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {warning.classes.map((d) => (
            <li key={d.classId}>
              <Go to={{ name: "class-settings", classId: d.classId }}>Download {d.name}</Go>
            </li>
          ))}
        </ul>
      )}
      <Button
        onClick={() => {
          hideWarning(me.user.id);
          setHidden(true);
        }}
      >
        Hide for today
      </Button>
    </section>
  );
}

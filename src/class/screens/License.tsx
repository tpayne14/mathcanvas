/** What the Class button opens for someone without a license: the paid version in a few lines, and the demo class. */
import { LICENSE_PATH } from "../../persistence/teacherDevice";
import { ShellKeyHint } from "../../ui/shell/KeyHint";
import { DEMO_CLASS } from "../logic/demo/names";
import { DEMO, LICENSE } from "./licenseWords";
import { Go, LINK, PRIMARY_LINK, Screen, WRAP } from "./ui";

const HINT = { kind: "mode", mode: "license" } as const;

export function License() {
  return (
    <Screen heading={LICENSE.heading}>
      <div className="min-w-0 [&>p]:mx-0 [&>p]:w-full">
        <ShellKeyHint context={HINT} />
      </div>
      <p className={`m-0 ${WRAP}`}>{LICENSE.what}</p>
      <p className={`m-0 ${WRAP}`}>{LICENSE.unchanged}</p>
      {/* A new page, so the demo is set up before anything is asked. */}
      <p className="m-0">
        <a href={`/class/demo/${DEMO_CLASS}/work`} className={PRIMARY_LINK}>
          {LICENSE.demo}
        </a>
      </p>
      <p className="m-0 text-muted">{LICENSE.demoNote}</p>
      <h2 className="m-0 text-(length:--mc-text-lg)">{LICENSE.howHeading}</h2>
      <p className={`m-0 ${WRAP}`}>
        {LICENSE.price} {LICENSE.school} {LICENSE.contact}
      </p>
      <p className="m-0">
        <Go to={{ name: "about-for-schools" }}>{LICENSE.forSchools}</Go>
      </p>
      {/* Off until classes are switched on: there is no server to sign in to. */}
      {import.meta.env.VITE_CLASSES === "on" ? (
        <p className="m-0">
          <a href="/class" className={LINK}>
            {LICENSE.signIn}
          </a>
        </p>
      ) : null}
    </Screen>
  );
}

/** The banner over every screen of the demo. */
export function DemoBanner({ hint }: { hint: boolean }) {
  return (
    <>
      <div
        data-print="hide"
        role="note"
        aria-label={DEMO.title}
        className="mx-2 mt-2 flex flex-wrap items-center gap-(--mc-size-gap) rounded-(--mc-radius) bg-warn-bg p-3"
      >
        <p className={`m-0 font-bold ${WRAP}`}>{DEMO.banner}</p>
        {/* A new page: the demo's stand-in for the server goes with this one. */}
        <a href={LICENSE_PATH} className={LINK}>
          {DEMO.leave}
        </a>
      </div>
      {hint ? (
        <div className="min-w-0 px-2 [&>p]:mx-0 [&>p]:w-full">
          <ShellKeyHint context={{ kind: "mode", mode: "demo" }} />
        </div>
      ) : null}
    </>
  );
}

export function NotInDemo() {
  return (
    <Screen heading={DEMO.missing}>
      <p className="m-0">{DEMO.missingWhat}</p>
      <p className="m-0">
        <Go to={{ name: "live", classId: DEMO_CLASS }}>{DEMO.back}</Go>
      </p>
    </Screen>
  );
}

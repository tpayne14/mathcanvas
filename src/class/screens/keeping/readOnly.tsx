/**
 * A class whose license has ended: read-only (the controls ask useReadOnly.ts). The notice says why, until when the
 * class is kept and where the download is.
 */
import { useContext, useId, type ReactNode } from "react";
import { readOnly } from "../../logic/keeping";
import type { ClassBody } from "../../../../shared/classes";
import { Lock } from "lucide-react";
import { Hint } from "../goals/fields";
import { useSession } from "../../logic/session";
import { may } from "../../logic/permissions";
import { readOnlyWords } from "./words";
import { ReadOnlyContext } from "./useReadOnly";
import { DownloadClass } from "./Download";

export function ReadOnly({ organizationId, children }: { organizationId: string; children: ReactNode }) {
  const id = useId();
  const off = useSession((s) => s.session.status === "signed-in" && readOnly(s.session.me, organizationId));
  return <ReadOnlyContext value={off ? id : null}>{children}</ReadOnlyContext>;
}

export function ReadOnlyNotice({ c }: { c: ClassBody }) {
  const id = useContext(ReadOnlyContext);
  const me = useSession((s) => (s.session.status === "signed-in" ? s.session.me : null));
  if (!id || !me) return null;
  const until = me.organizations.find((o) => o.id === c.organizationId)?.license?.until ?? null;
  return (
    <>
      <div className="flex flex-col items-start gap-(--mc-size-gap) rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border bg-warn-bg p-3">
        <p id={id} className="m-0 flex items-start gap-2 [overflow-wrap:anywhere]">
          <Lock size={20} aria-hidden="true" className="mt-1 shrink-0" />
          <span>{readOnlyWords(until, c.deleteOn)}</span>
        </p>
        {may(c).manage ? <DownloadClass c={c} userId={me.user.id} /> : null}
      </div>
      <Hint context={{ kind: "mode", mode: "keeping" }} />
    </>
  );
}

/** A teacher on their own confirms their school or district approved MathCanvas, with a document to give them. */
import { useState, type FormEvent } from "react";
import type { MeBody } from "../../../shared/auth";
import { Button } from "../../ui/base";
import { confirmApproval, keptDraft, makeClass } from "../logic/newClass";
import { navigate } from "../logic/router";
import { useSession } from "../logic/session";
import { useAction } from "./hooks";
import { setNotice } from "./notice";
import { CHECK, CHECKBOX, Go, Problem, Screen, STACK } from "./ui";

export function Approval({ me, organizationId }: { me: MeBody; organizationId: string }) {
  const testSite = useSession((s) => s.testSite);
  const [approved, setApproved] = useState(false);
  const [needsTick, setNeedsTick] = useState(false);
  const { busy, failure, run } = useAction();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!approved) return setNeedsTick(true);
    await run(async () => {
      await confirmApproval(organizationId, testSite);
      const draft = keptDraft(organizationId);
      const made = draft && (await makeClass(draft));
      if (made?.kind === "made") {
        setNotice("Thank you. Your class is made. Now add your students.");
        navigate({ name: "students", classId: made.value.id });
      } else {
        setNotice("Thank you. You can make your class now.");
        navigate({ name: "new-class" });
      }
    });
  };

  if (!me.organizations.some((o) => o.id === organizationId && o.kind === "individual" && o.admin)) {
    return (
      <Screen heading="There's nothing to confirm">
        <Go to={{ name: "classes" }}>Go to your classes</Go>
      </Screen>
    );
  }
  return (
    <Screen heading="Before students use a class">
      {testSite ? (
        <p>
          This is a test site, for made-up students only. Don't add a real student. Before real students, your school or
          district has to approve MathCanvas.
        </p>
      ) : (
        <p>Your school or district has to approve MathCanvas first. Getting that approval is your responsibility.</p>
      )}
      <p>
        <Go to={{ name: "approval-document" }}>Show a document to give your administrator</Go>
      </p>
      <form noValidate className={STACK} onSubmit={(e) => void submit(e)}>
        <label className={CHECK}>
          <input
            type="checkbox"
            className={CHECKBOX}
            checked={approved}
            aria-describedby={needsTick && !approved ? "tick-first" : undefined}
            onChange={(e) => setApproved(e.target.checked)}
          />
          <span>
            {testSite ? "I will use only made-up students here" : "My school or district has approved MathCanvas"}
          </span>
        </label>
        {needsTick && !approved ? (
          <p id="tick-first" role="alert" className="m-0 text-danger">
            Tick the box first.
          </p>
        ) : null}
        <Problem failure={failure} />
        <Button type="submit" variant="primary" aria-disabled={busy}>
          Confirm and go on
        </Button>
        <p className="m-0 text-muted">The date you confirm is recorded.</p>
      </form>
    </Screen>
  );
}

/** A short summary; the document itself is one, at /class/about-for-schools (docs/admin-review.md). */
export function ApprovalDocument() {
  return (
    <Screen heading="A document for your administrator">
      <p className="text-muted">Draft: not yet checked by a lawyer.</p>
      <p>
        It says what MathCanvas stores about students and staff, how long it is kept, who can see it and which other
        companies are involved, including the browser's speech services for voice input and read aloud.
      </p>
      <p>
        <Go to={{ name: "about-for-schools" }}>Read or print the document</Go>
      </p>
      <p className="flex flex-wrap gap-(--mc-size-gap)">
        <Button onClick={() => window.history.back()}>Back</Button>
      </p>
    </Screen>
  );
}

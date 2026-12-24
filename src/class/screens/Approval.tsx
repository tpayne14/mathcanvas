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

const SECTIONS: [string, string][] = [
  [
    "What it does",
    "MathCanvas is a math whiteboard. With classes, teachers give assignments, see class work, keep goals and make progress reports.",
  ],
  [
    "What is stored",
    "For a student: a display name, their class work, supports, goals and data. No email, birthday or address. For a teacher: name, email and the sign-in provider's account number.",
  ],
  [
    "How long",
    "A class is deleted on August 31, with warnings on August 1 and August 24. A student's goals and reports are deleted with their last class. A teacher who needs to keep something downloads it first. Deleted data can stay recoverable for up to 30 days.",
  ],
  [
    "Who can read it",
    "The student's teachers and aides, and a case manager for linked students. The server can read what it stores.",
  ],
  ["Where", "Stored in the United States."],
  [
    "Vendors",
    "Cloudflare (hosting and storage), Google (teacher sign-in), and a payment company for purchases, which gets no student data.",
  ],
  [
    "Security",
    "Encrypted in transit and at rest, with access rules enforced by the server. We check it ourselves; an outside security test is done when a school or district asks for one.",
  ],
  ["Accessibility", "Keyboard, screen reader, switch, eye gaze and voice support, text to 200% and large buttons."],
  ["Contact", "To be filled in."],
];

export function ApprovalDocument() {
  return (
    <Screen heading="MathCanvas: information for school review">
      <p className="text-muted">Draft: not yet checked by a lawyer.</p>
      <p data-print="hide" className="flex flex-wrap gap-(--mc-size-gap)">
        <Button variant="primary" onClick={() => window.print()}>
          Print or save as PDF
        </Button>
        <Button onClick={() => window.history.back()}>Back</Button>
      </p>
      {SECTIONS.map(([heading, words]) => (
        <section key={heading}>
          <h2 className="text-(length:--mc-text-lg)">{heading}</h2>
          <p>{words}</p>
        </section>
      ))}
    </Screen>
  );
}

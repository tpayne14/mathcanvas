/** Deleting one's own account: what goes and what stays, what to do first when refused, and a word to type. */
import { useState, type FormEvent } from "react";
import type { MeBody } from "../../../../shared/auth";
import { Button, Field } from "../../../ui/base";
import { ShellKeyHint } from "../../../ui/shell/KeyHint";
import { failureOf, type Failure } from "../../logic/api";
import { onlyAdminOf, onlyTeacherOf } from "../../logic/accountBlockers";
import { deleteAccount } from "../../logic/session";
import { setNotice } from "../notice";
import { Go, Problem, Screen, STACK, WRAP } from "../ui";

const WORD = "DELETE";

interface Blocked {
  why: "last_teacher" | "last_admin";
  classes: { id: string; name: string }[];
  schools: { id: string; name: string; school: boolean }[];
}

export function DeleteAccount({ me }: { me: MeBody }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [blocked, setBlocked] = useState<Blocked | null>(null);
  const ready = typed.trim() === WORD;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setFailure(null);
    setBlocked(null);
    try {
      setNotice("Your account is deleted.");
      await deleteAccount();
    } catch (caught) {
      setNotice("");
      const why = failureOf(caught);
      if (why === "last_teacher" || why === "last_admin") {
        const classes = why === "last_teacher" ? await onlyTeacherOf(me.user.id).catch(() => []) : [];
        const schools = why === "last_admin" ? await onlyAdminOf(me).catch(() => []) : [];
        setBlocked({
          why,
          classes,
          schools: schools.map((o) => ({ id: o.id, name: o.name, school: o.kind === "school" })),
        });
      } else setFailure(why);
      setBusy(false);
    }
  };

  return (
    <Screen heading="Delete my account">
      <h2 className="m-0 text-(length:--mc-text-lg)">What is deleted</h2>
      <ul className="m-0">
        <li>Your boards, their pictures and your assignments and share links.</li>
        <li>Your sign-in, and your place in every school and class.</li>
        <li>Your own space, if nothing of anyone else's is in it.</li>
      </ul>
      <h2 className="m-0 text-(length:--mc-text-lg)">What stays</h2>
      <ul className="m-0">
        <li>Classes, their students, the work you gave them and their marks and goals.</li>
        <li>The access log, where your lines read "a deleted account".</li>
      </ul>
      <p className="m-0 font-bold">It can't be undone. Download what you need to keep first.</p>
      {blocked ? (
        <div role="alert" className={`flex flex-col gap-1 rounded-(--mc-radius) bg-warn-bg p-3 ${WRAP}`}>
          <p className="m-0 font-bold">
            {blocked.why === "last_teacher"
              ? "Your account wasn't deleted: you are the only teacher of a class."
              : "Your account wasn't deleted: you are the only admin of a school."}
          </p>
          <p className="m-0">
            {blocked.why === "last_teacher"
              ? "First add a co-teacher to each class (its People tab), or delete the class."
              : "First make someone else an admin (invite one), or remove the other members of your own space."}
          </p>
          <ul className="m-0">
            {blocked.classes.map((c) => (
              <li key={c.id}>
                <Go to={{ name: "people", classId: c.id }}>Add a co-teacher to {c.name}</Go>
              </li>
            ))}
            {blocked.schools.map((o) => (
              <li key={o.id}>
                {o.school ? <Go to={{ name: "school", organizationId: o.id }}>Open {o.name}</Go> : o.name}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {/* The page's policy blocks form submission; this is handled here. */}
      <form noValidate className={STACK} onSubmit={(e) => void submit(e)}>
        <Field
          label={`Type ${WORD} to confirm`}
          value={typed}
          autoComplete="off"
          autoCapitalize="characters"
          data-text-entry=""
          containerClassName="w-full max-w-md"
          onChange={(e) => setTyped(e.target.value)}
        />
        <Problem failure={failure} />
        <Button type="submit" variant="danger" aria-disabled={!ready || busy}>
          Delete my account
        </Button>
        <ShellKeyHint context={{ kind: "mode", mode: "deleteAccount" }} />
      </form>
    </Screen>
  );
}

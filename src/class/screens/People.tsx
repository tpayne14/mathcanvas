/** Who teaches and helps in a class. */
import { useState, type FormEvent } from "react";
import type { MeBody } from "../../../shared/auth";
import type { ClassBody, StaffBody } from "../../../shared/classes";
import { Button, Dialog } from "../../ui/base";
import { api } from "../logic/endpoints";
import { may } from "../logic/permissions";
import { useAction, useLoad } from "./hooks";
import { useReadOnly } from "./keeping/useReadOnly";
import { Confirm, LIST, Problem, ROW, Select, STACK, WRAP, NameField } from "./ui";
import { focusHeading } from "./focus";
import { ROLES } from "./words";

export function People({ c, school }: { c: ClassBody; school: MeBody["organizations"][number] | undefined }) {
  const allowed = may(c);
  const { off } = useReadOnly();
  const { data, failure, reload } = useLoad(c.id, async () => (allowed.manage ? api.staff(c.id) : { staff: [] }));
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<StaffBody | null>(null);
  const [said, setSaid] = useState("");
  const action = useAction();

  if (!allowed.manage) return <p>Only teachers and co-teachers see who else is in the class.</p>;
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0">
        A co-teacher can do everything. An aide sees work and helps, and can't change the class. A case manager sees
        only the students linked to them: link one from the student's menu.
      </p>
      {school?.kind === "individual" ? (
        <p className="m-0">You work on your own here, so there is nobody else to add yet.</p>
      ) : null}
      {allowed.change && school?.kind !== "individual" ? (
        <p className="m-0">
          <Button variant="primary" aria-haspopup="dialog" onClick={() => setAdding(true)} {...off}>
            Add a person
          </Button>
        </p>
      ) : null}
      <p role="status" className="m-0 font-bold">
        {said}
      </p>
      <Problem failure={failure} onRetry={() => void reload()} />
      <ul className={LIST} aria-label="Teachers and helpers">
        {data?.staff.map((person) => (
          <li key={person.userId} className={ROW}>
            <span className={WRAP}>
              <b>{person.name}</b>
              <br />
              {person.email}
              <br />
              {ROLES[person.role]}
            </span>
            <Button aria-label={`Remove ${person.name}`} aria-haspopup="dialog" onClick={() => setRemoving(person)}>
              Remove
            </Button>
          </li>
        ))}
      </ul>
      {adding ? (
        <AddPerson
          c={c}
          onClose={() => setAdding(false)}
          onAdded={async () => {
            setAdding(false);
            setSaid("Added.");
            await reload();
          }}
        />
      ) : null}
      {removing ? (
        <Confirm
          heading="Remove this person from the class?"
          confirm="Remove"
          keep="Keep them"
          onClose={() => {
            setRemoving(null);
            action.clear();
          }}
          busy={action.busy}
          failure={action.failure}
          onConfirm={() =>
            void action.run(async () => {
              await api.removeStaff(c.id, removing.userId);
              setRemoving(null);
              setSaid(`${removing.name} is no longer in this class.`);
              await reload();
              focusHeading();
            })
          }
        >
          <p>
            {removing.name} can no longer see {c.name} or its students' work. Their account stays.
          </p>
        </Confirm>
      ) : null}
    </div>
  );
}

function AddPerson({ c, onClose, onAdded }: { c: ClassBody; onClose(): void; onAdded(): void }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"co-teacher" | "aide">("aide");
  const action = useAction();

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!email.trim()) return;
    await action.run(async () => {
      await api.addStaff(c.id, email.trim().toLowerCase(), role);
      onAdded();
    });
  };

  return (
    <Dialog
      open
      title="Add a person"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" aria-disabled={action.busy || !email.trim()} onClick={() => void submit()}>
            Add
          </Button>
        </>
      }
    >
      <form noValidate className={STACK} onSubmit={(e) => void submit(e)}>
        <NameField
          label="Their email address"
          hint="Someone already in your school."
          inputMode="email"
          maxLength={320}
          value={email}
          onChange={setEmail}
        />
        <Select
          label="What they do"
          value={role}
          onChange={(value) => setRole(value as "co-teacher" | "aide")}
          options={[
            { value: "aide", label: "Aide" },
            { value: "co-teacher", label: "Co-teacher" },
          ]}
        />
      </form>
      {action.failure === "not_found" ? (
        <p role="alert" className="rounded-(--mc-radius) bg-warn-bg p-3">
          Nobody in your school has that address. They need to be invited and sign in first.
        </p>
      ) : (
        <Problem failure={action.failure} />
      )}
    </Dialog>
  );
}

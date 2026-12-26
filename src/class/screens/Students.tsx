/** A class's students: the list, and what can be done with one. */
import { MoreHorizontal } from "lucide-react";
import { useRef, useState, type FormEvent, type RefObject } from "react";
import type { ClassBody, StudentBody } from "../../../shared/classes";
import { checkName } from "../../../shared/roster";
import { Button, Dialog } from "../../ui/base";
import { ApiFailure } from "../logic/api";
import { save } from "../logic/changes";
import { api } from "../logic/endpoints";
import type { PrintedCard } from "../logic/joining";
import { may } from "../logic/permissions";
import { CardSheet } from "./CardSheet";
import { DownloadRecord } from "./keeping/Download";
import { useReadOnly } from "./keeping/useReadOnly";
import { JoinWays } from "./JoinWays";
import { Supports } from "./assignments/Supports";
import { useAction, useLoad } from "./hooks";
import { Confirm, Go, LIST, NameField, PRIMARY_LINK, Problem, ROW, STACK, WRAP } from "./ui";
import { focusHeading } from "./focus";
import { NAME_PROBLEMS } from "./words";

type Asking = {
  what: "actions" | "join" | "rename" | "supports" | "helpers" | "record" | "take-out" | "delete";
  student: StudentBody;
};

export function Students({ c, userId }: { c: ClassBody; userId: string }) {
  const { data, failure, reload } = useLoad(c.id, () => api.students(c.id));
  const [asking, setAsking] = useState<Asking | null>(null);
  const [said, setSaid] = useState("");
  const action = useAction();
  const allowed = may(c);
  const { ro, off } = useReadOnly();
  // The row's button, where focus goes back when a dialog about that student closes.
  const opener = useRef<HTMLElement | null>(null);

  const [sheet, setSheet] = useState<PrintedCard[] | null>(null);

  const close = () => {
    setAsking(null);
    action.clear();
  };
  /** After someone is gone from the list, focus has nowhere to go back to: the heading gets it. */
  const gone = async (words: string) => {
    close();
    setSaid(words);
    await reload();
    focusHeading();
  };

  if (sheet) {
    return (
      <CardSheet
        cards={sheet}
        className={c.name}
        onDone={() => {
          setSheet(null);
          focusHeading();
        }}
      />
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {allowed.change ? (
        <p className="m-0">
          {ro ? (
            <Button variant="primary" {...off}>
              Add students
            </Button>
          ) : (
            <Go to={{ name: "add-students", classId: c.id }} className={PRIMARY_LINK}>
              Add students
            </Go>
          )}
        </p>
      ) : null}
      <p role="status" className="m-0 font-bold">
        {said}
      </p>
      <Problem failure={failure} onRetry={() => void reload()} />
      {data && data.students.length === 0 ? <p>No students yet.</p> : null}
      <ul className={LIST} aria-label="Students">
        {data?.students.map((student) => (
          <li key={student.id} className={ROW}>
            <span className={`font-bold ${WRAP}`}>{student.name}</span>
            {allowed.manage ? (
              <Button
                iconOnly
                icon={<MoreHorizontal size={20} />}
                aria-label={`Actions for ${student.name}`}
                aria-haspopup="dialog"
                onClick={(event) => {
                  opener.current = event.currentTarget;
                  setAsking({ what: "actions", student });
                }}
              />
            ) : null}
          </li>
        ))}
      </ul>

      {asking?.what === "actions" ? (
        <Dialog open title={asking.student.name} onClose={close} returnFocus={opener}>
          <div className={`${STACK} items-stretch`}>
            {(
              [
                ["join", "Cards and code"],
                ["rename", "Rename"],
                ["supports", "Supports"],
                ["helpers", "Case managers"],
                ["record", "Download their record"],
                ["take-out", "Take out of this class"],
                ["delete", "Delete the student"],
              ] as const
            )
              // An ended class: only the download is left.
              .filter(([what]) => allowed.change || what === "record")
              .map(([what, words]) => (
                <Button
                  key={what}
                  variant={what === "delete" ? "danger" : "default"}
                  onClick={() => setAsking({ what, student: asking.student })}
                  {...(what === "rename" ? off : {})}
                >
                  {words}
                </Button>
              ))}
          </div>
        </Dialog>
      ) : null}
      {asking?.what === "record" ? (
        <DownloadRecord c={c} userId={userId} student={asking.student} returnFocus={opener} onClose={close} />
      ) : null}
      {asking?.what === "supports" ? <Supports student={asking.student} userId={userId} onClose={close} /> : null}
      {asking?.what === "join" ? (
        <JoinWays
          classId={c.id}
          student={asking.student}
          returnFocus={opener}
          onClose={close}
          onCard={(card) => {
            close();
            setSheet([card]);
          }}
        />
      ) : null}
      {asking?.what === "rename" ? (
        <Rename
          student={asking.student}
          classId={c.id}
          returnFocus={opener}
          onClose={close}
          onSaved={async (name) => {
            close();
            setSaid(`Renamed to ${name}.`);
            await reload();
          }}
          onReload={reload}
        />
      ) : null}
      {asking?.what === "helpers" ? (
        <CaseManagers student={asking.student} onClose={close} returnFocus={opener} />
      ) : null}
      {asking?.what === "take-out" ? (
        <Confirm
          heading="Take this student out of the class?"
          confirm="Take out"
          keep="Keep them"
          returnFocus={opener}
          onClose={close}
          busy={action.busy}
          failure={action.failure}
          onConfirm={() =>
            void action.run(async () => {
              await api.takeOut(c.id, asking.student.id);
              await gone(`${asking.student.name} is no longer in this class.`);
            })
          }
        >
          <p>
            {asking.student.name} leaves {c.name}. Their other classes aren't touched. If this is their only class,
            delete them instead.
          </p>
        </Confirm>
      ) : null}
      {asking?.what === "delete" ? (
        <Confirm
          heading="Delete this student?"
          confirm="Delete the student"
          keep="Keep them"
          returnFocus={opener}
          onClose={close}
          busy={action.busy}
          failure={action.failure}
          onConfirm={() =>
            void action.run(async () => {
              await api.deleteStudent(asking.student.id);
              await gone(`${asking.student.name} has been deleted.`);
            })
          }
        >
          <p>
            This deletes everything about {asking.student.name}, in every class: their card and code, their class work,
            supports, goals and reports. It can't be undone.
          </p>
        </Confirm>
      ) : null}
    </div>
  );
}

function Rename({
  student,
  classId,
  returnFocus,
  onClose,
  onSaved,
  onReload,
}: {
  student: StudentBody;
  classId: string;
  returnFocus: RefObject<HTMLElement | null>;
  onClose(): void;
  onSaved(name: string): void;
  onReload(): Promise<unknown>;
}) {
  const [name, setName] = useState(student.name);
  const [version, setVersion] = useState(student.version);
  const [error, setError] = useState("");
  const action = useAction();
  const { off } = useReadOnly();

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    const checked = checkName(name);
    if ("problem" in checked) return setError(`The name ${NAME_PROBLEMS[checked.problem]}.`);
    setError("");
    await action.run(async () => {
      const outcome = await save(
        () => api.renameStudent(student.id, checked.name, version),
        async () => (await api.students(classId)).students.find((s) => s.id === student.id) ?? null,
      );
      if (outcome.kind === "saved") onSaved(outcome.value.name);
      else if (outcome.kind === "failed") throw new ApiFailure(outcome.failure);
      else if (outcome.now) {
        setVersion(outcome.now.version);
        setError(`Someone else changed this name. It is now ${outcome.now.name}. Save again to use yours.`);
        await onReload();
      } else {
        await onReload();
        throw new ApiFailure("not_found");
      }
    });
  };

  return (
    <Dialog
      open
      title="Rename"
      returnFocus={returnFocus}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" aria-disabled={action.busy} onClick={() => void submit()} {...off}>
            Save
          </Button>
        </>
      }
    >
      <form noValidate onSubmit={(e) => void submit(e)}>
        <NameField
          label="Name"
          hint="A first name and last initial is enough."
          value={name}
          error={error}
          maxLength={80}
          onChange={setName}
        />
      </form>
      <Problem failure={action.failure} />
    </Dialog>
  );
}

/** Who else in the school sees this student, and only this student. */
function CaseManagers({
  student,
  returnFocus,
  onClose,
}: {
  student: StudentBody;
  returnFocus: RefObject<HTMLElement | null>;
  onClose(): void;
}) {
  const { data, failure, reload } = useLoad(student.id, () => api.caseManagers(student.id));
  const [email, setEmail] = useState("");
  const [said, setSaid] = useState("");
  const action = useAction();
  const { off } = useReadOnly();

  const add = async (event: FormEvent) => {
    event.preventDefault();
    setSaid("");
    await action.run(async () => {
      await api.addCaseManager(student.id, email.trim().toLowerCase());
      setEmail("");
      setSaid("Added.");
      await reload();
    });
  };

  return (
    <Dialog open title={`Case managers for ${student.name}`} returnFocus={returnFocus} onClose={onClose}>
      <div className={STACK}>
        <p className="m-0">A case manager sees only the students linked to them.</p>
        <Problem failure={failure} onRetry={() => void reload()} />
        {data && data.caseManagers.length === 0 ? <p className="m-0">None yet.</p> : null}
        <ul className={`${LIST} w-full`} aria-label="Case managers">
          {data?.caseManagers.map((person) => (
            <li key={person.userId} className={ROW}>
              <span className={WRAP}>
                <b>{person.name}</b>
                <br />
                {person.email}
              </span>
              <Button
                aria-label={`Remove ${person.name}`}
                aria-disabled={action.busy}
                onClick={() =>
                  void action.run(async () => {
                    await api.removeCaseManager(student.id, person.userId);
                    setSaid(`${person.name} is removed.`);
                    await reload();
                  })
                }
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
        <p role="status" className="m-0 font-bold">
          {said}
        </p>
        <form noValidate className={STACK + " w-full"} onSubmit={(e) => void add(e)}>
          <NameField
            label="Their email address"
            hint="Someone already in your school."
            inputMode="email"
            maxLength={320}
            value={email}
            onChange={setEmail}
          />
          <Button type="submit" variant="primary" aria-disabled={action.busy || !email.trim()} {...off}>
            Add
          </Button>
        </form>
        {action.failure === "not_found" ? (
          <p role="alert" className="m-0 rounded-(--mc-radius) bg-warn-bg p-3">
            Nobody in your school has that address. They need to be invited and sign in first.
          </p>
        ) : (
          <Problem failure={action.failure} />
        )}
      </div>
    </Dialog>
  );
}

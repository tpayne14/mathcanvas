/** A teacher's assignments: make, open, copy, rename and delete them. */
import { useState, type FormEvent } from "react";
import type { MeBody } from "../../../../shared/auth";
import { announce } from "../../../a11y/announcer";
import { Button, Dialog } from "../../../ui/base";
import {
  deleteAssignment,
  duplicateAssignment,
  givenTo,
  loadAssignments,
  newAssignment,
  renameAssignment,
  type Assignments,
  type Listed,
} from "../../logic/assignments/manage";
import { ApiFailure } from "../../logic/api";
import { navigate } from "../../logic/router";
import { useAction, useLoad } from "../hooks";
import { CHECK, CHECKBOX, Go, LIST, NameField, Problem, ROW, Screen, Select, WRAP } from "../ui";
import { ReadyMade } from "./ReadyMade";

type Open =
  | { what: "new" }
  | { what: "ready" }
  | { what: "menu" | "rename"; assignment: Listed }
  | { what: "delete"; assignment: Listed; classes: number };

const day = (at: number) =>
  new Date(at).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

function Naming({
  heading,
  confirm,
  start,
  places,
  onDone,
  onClose,
  busy,
  failure,
}: {
  heading: string;
  confirm: string;
  start: string;
  places?: MeBody["organizations"];
  onDone(title: string, organizationId: string): void;
  onClose(): void;
  busy: boolean;
  failure: Parameters<typeof Problem>[0]["failure"];
}) {
  const [title, setTitle] = useState(start);
  const [place, setPlace] = useState(places?.[0]?.id ?? "");
  const [missing, setMissing] = useState(false);
  const done = (event?: FormEvent) => {
    event?.preventDefault();
    if (busy) return;
    if (title.trim()) onDone(title.trim(), place);
    else setMissing(true);
  };
  return (
    <Dialog
      open
      title={heading}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" aria-disabled={busy} onClick={() => done()}>
            {confirm}
          </Button>
        </>
      }
    >
      <form className="flex flex-col gap-(--mc-size-gap)" onSubmit={done} noValidate>
        <NameField
          label="Title"
          value={title}
          maxLength={200}
          error={missing && !title.trim() ? "Give it a title." : undefined}
          onChange={setTitle}
        />
        {places && places.length > 1 ? (
          <Select
            label="Where it belongs"
            value={place}
            onChange={setPlace}
            options={places.map((o) => ({ value: o.id, label: o.name }))}
          />
        ) : null}
        <Problem failure={failure} />
      </form>
    </Dialog>
  );
}

/** Deleting says what stays, and offers the students' work separately, off unless ticked. */
function Deleting({
  assignment,
  classes,
  onConfirm,
  onClose,
  busy,
  failure,
}: {
  assignment: Listed;
  classes: number;
  onConfirm(withGiven: boolean): void;
  onClose(): void;
  busy: boolean;
  failure: Parameters<typeof Problem>[0]["failure"];
}) {
  const [work, setWork] = useState(false);
  return (
    <Dialog
      open
      title="Delete this assignment?"
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" onClick={onClose}>
            Keep it
          </Button>
          <Button variant="danger" aria-disabled={busy} onClick={() => !busy && onConfirm(work)}>
            {work ? "Delete it and the students' work" : "Delete assignment"}
          </Button>
        </>
      }
    >
      <div className={`flex flex-col gap-(--mc-size-gap) ${WRAP}`}>
        <p className="m-0">
          <b>{assignment.title}</b> is deleted, with its board. It can't be brought back.
          {assignment.waiting ? " It has changes on this device that were never sent: they go too." : ""}
        </p>
        {classes ? (
          <>
            <p className="m-0">
              What you gave to {classes === 1 ? "a class" : `${classes} classes`} stays there, with the students' work.
            </p>
            <label className={CHECK}>
              <input type="checkbox" className={CHECKBOX} checked={work} onChange={(e) => setWork(e.target.checked)} />
              <span className={WRAP}>Also delete what was given, and the students' work on it</span>
            </label>
          </>
        ) : null}
        <Problem failure={failure} />
      </div>
    </Dialog>
  );
}

export function AssignmentList({ me }: { me: MeBody }) {
  const userId = me.user.id;
  const { data, failure, reload } = useLoad<Assignments>("assignments", () => loadAssignments(userId));
  const [open, setOpen] = useState<Open | null>(null);
  const [notice, setNotice] = useState("");
  const action = useAction();
  const close = () => {
    setOpen(null);
    action.clear();
  };
  const done = (said: string) => {
    close();
    setNotice(said);
    announce(said);
    void reload();
  };
  const current = open && "assignment" in open ? open.assignment : null;
  return (
    <Screen heading="Assignments" notice={notice}>
      {data?.failure ? (
        <p role="status" className="m-0 rounded-(--mc-radius) bg-warn-bg p-3">
          {data.failure === "offline" ? "No internet." : "The list couldn't be fetched."} These are the assignments on
          this device.
        </p>
      ) : null}
      <Problem failure={failure ?? (open ? null : action.failure)} onRetry={() => void reload()} />
      <p className="m-0 flex flex-wrap gap-(--mc-size-gap)">
        <Button variant="primary" onClick={() => setOpen({ what: "new" })}>
          New assignment
        </Button>
        <Button aria-haspopup="dialog" onClick={() => setOpen({ what: "ready" })}>
          Start from a ready-made set
        </Button>
      </p>
      {data && data.assignments.length === 0 ? <p>No assignments yet.</p> : null}
      <ul className={LIST} aria-label="Assignments">
        {data?.assignments.map((a) => (
          <li key={a.id} className={ROW}>
            <Go to={{ name: "assignment", assignmentId: a.id }}>{a.title}</Go>
            <span className={`text-muted ${WRAP}`}>
              {[a.updatedAt === null ? "" : `Changed ${day(a.updatedAt)}`, a.waiting ? "has changes waiting" : ""]
                .filter(Boolean)
                .join(". ")}
            </span>
            <Button aria-haspopup="dialog" onClick={() => setOpen({ what: "menu", assignment: a })}>
              Options<span className="sr-only"> for {a.title}</span>
            </Button>
          </li>
        ))}
      </ul>

      {open?.what === "new" ? (
        <Naming
          heading="New assignment"
          confirm="Make it"
          start=""
          places={me.organizations}
          onDone={(title, organizationId) =>
            void action.run(async () => {
              const id = await newAssignment(userId, organizationId, title);
              navigate({ name: "assignment", assignmentId: id });
            })
          }
          onClose={close}
          busy={action.busy}
          failure={action.failure}
        />
      ) : null}
      {open?.what === "ready" ? (
        <ReadyMade me={me} onAdded={(title) => done(`Added ${title}`)} onClose={close} />
      ) : null}
      {open?.what === "menu" && current ? (
        <Dialog open title="Assignment options" onClose={close}>
          <div className="flex flex-col items-start gap-(--mc-size-gap)">
            <p className={`m-0 font-bold ${WRAP}`}>{current.title}</p>
            <Button onClick={() => navigate({ name: "assignment-form", assignmentId: current.id })}>
              Open as a form
            </Button>
            <Button onClick={() => setOpen({ what: "rename", assignment: current })}>Rename</Button>
            <Button
              aria-disabled={action.busy}
              onClick={() =>
                void action.run(async () => {
                  await duplicateAssignment(userId, current.id);
                  done(`Copied ${current.title}`);
                })
              }
            >
              Duplicate
            </Button>
            <Button
              variant="danger"
              aria-disabled={action.busy}
              onClick={() =>
                void action.run(async () =>
                  setOpen({ what: "delete", assignment: current, classes: await givenTo(userId, current.id) }),
                )
              }
            >
              Delete
            </Button>
            <Problem failure={action.failure} />
          </div>
        </Dialog>
      ) : null}
      {open?.what === "rename" && current ? (
        <Naming
          heading="Rename assignment"
          confirm="Rename"
          start={current.title}
          onDone={(title) =>
            void action.run(async () => {
              const outcome = await renameAssignment(userId, current.id, title);
              if (outcome === "clash") return done("Changed in two places. Open it to choose which to keep.");
              if (outcome !== "saved") throw new ApiFailure(outcome);
              done(`Renamed to ${title}`);
            })
          }
          onClose={close}
          busy={action.busy}
          failure={action.failure}
        />
      ) : null}
      {open?.what === "delete" && current ? (
        <Deleting
          assignment={current}
          classes={open.classes}
          onConfirm={(withGiven) =>
            void action.run(async () => {
              await deleteAssignment(userId, current.id, withGiven);
              done(`Deleted ${current.title}`);
            })
          }
          onClose={close}
          busy={action.busy}
          failure={action.failure}
        />
      ) : null}
    </Screen>
  );
}

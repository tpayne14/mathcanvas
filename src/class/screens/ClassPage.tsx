/** One class: its students, people and settings. */
import { useState, type FormEvent, type ReactNode } from "react";
import type { MeBody } from "../../../shared/auth";
import type { ClassBody } from "../../../shared/classes";
import { Button } from "../../ui/base";
import { ApiFailure } from "../logic/api";
import { save } from "../logic/changes";
import { checkForm, formOf, type ClassForm, type FormProblem } from "../logic/classForm";
import { api } from "../logic/endpoints";
import { saveFile } from "../logic/download";
import { isOpen, may } from "../logic/permissions";
import { navigate, type Route } from "../logic/router";
import { AddStudents } from "./AddStudents";
import { Work } from "./assignments/Work";
import { GoalsTab } from "./goals/GoalsTab";
import { JoiningTab } from "./JoiningTab";
import { LiveTab } from "./live/LiveTab";
import { ClassFields } from "./Classes";
import { useAction, useLoad, type Loaded } from "./hooks";
import { setNotice } from "./notice";
import { People } from "./People";
import { Students } from "./Students";
import { Confirm, Go, Problem, Screen, STACK } from "./ui";
import { day, FAILURES } from "./words";

export type ClassPageName =
  "goals" | "live" | "work" | "students" | "add-students" | "joining" | "people" | "class-settings";

const PAGE_TITLES: Record<ClassPageName, string> = {
  students: "Students",
  work: "Work",
  live: "Live",
  goals: "Goals",
  "add-students": "Add students",
  people: "Teachers and helpers",
  joining: "Joining",
  "class-settings": "Class settings",
};

export function ClassPage({ me, page, classId }: { me: MeBody; page: ClassPageName; classId: string }) {
  const loaded = useLoad(classId, () => api.class(classId));
  const c = loaded.data;
  if (!c) {
    return (
      <Screen heading={loaded.failure ? "This class couldn't be opened" : null}>
        <Problem failure={loaded.failure} onRetry={() => void loaded.reload()} />
        <Go to={{ name: "classes" }}>Go to your classes</Go>
      </Screen>
    );
  }
  const school = me.organizations.find((o) => o.id === c.organizationId);
  const tab = (name: ClassPageName, words: string): ReactNode => (
    <li>
      <Go to={{ name, classId } as Route} current={page === name}>
        {words}
      </Go>
    </li>
  );
  return (
    <Screen heading={c.name} page={PAGE_TITLES[page]}>
      {!isOpen(c) ? (
        <p className="rounded-(--mc-radius) bg-warn-bg p-3">
          This class has ended, so it can only be read. It is deleted on {day(c.deleteOn)}.
        </p>
      ) : null}
      <nav aria-label="Class">
        <ul className="m-0 mb-4 flex list-none flex-wrap gap-(--mc-size-gap) border-0 border-b border-solid border-line p-0 pb-2">
          {tab("work", "Work")}
          {may(c).live ? tab("live", "Live") : null}
          {tab("goals", "Goals")}
          {tab("students", "Students")}
          {may(c).change ? tab("joining", "Joining") : null}
          {tab("people", "People")}
          {c.role && c.role !== "aide" ? tab("class-settings", "Class settings") : null}
        </ul>
      </nav>
      {page === "work" ? <Work me={me} c={c} /> : null}
      {page === "live" ? <LiveTab me={me} c={c} /> : null}
      {page === "goals" ? <GoalsTab me={me} c={c} /> : null}
      {page === "students" ? <Students c={c} userId={me.user.id} /> : null}
      {page === "add-students" ? <AddStudents c={c} /> : null}
      {page === "joining" ? <JoiningTab c={c} /> : null}
      {page === "people" ? <People c={c} school={school} /> : null}
      {page === "class-settings" ? <Settings loaded={loaded} c={c} /> : null}
    </Screen>
  );
}

function Settings({ loaded, c }: { loaded: Loaded<ClassBody>; c: ClassBody }) {
  const allowed = may(c);
  const [form, setForm] = useState<ClassForm>(() => formOf(c));
  const [version, setVersion] = useState(c.version);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [said, setSaid] = useState("");
  const [asking, setAsking] = useState<"end" | "delete" | null>(null);
  const change = useAction();
  const other = useAction();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaid("");
    const checked = checkForm(form);
    if ("problem" in checked) return setProblem(checked.problem);
    setProblem(null);
    await change.run(async () => {
      const outcome = await save(
        () => api.changeClass(c.id, { ...checked.details, version }),
        () => api.class(c.id),
      );
      if (outcome.kind === "saved") {
        setVersion(outcome.value.version);
        setSaid("Saved.");
        await loaded.reload();
      } else if (outcome.kind === "changed-elsewhere" && outcome.now) {
        setForm(formOf(outcome.now));
        setVersion(outcome.now.version);
        setSaid("Someone else changed this class. Here is what it says now. Change it again if you need to.");
        await loaded.reload();
      } else if (outcome.kind === "failed") setSaid(FAILURES[outcome.failure]);
    });
  };

  if (!allowed.manage) return <p>Only teachers and co-teachers can change the class.</p>;
  return (
    <div className={STACK}>
      {allowed.change ? (
        <form noValidate className={STACK} onSubmit={(e) => void submit(e)}>
          <h2 className="m-0 text-(length:--mc-text-lg)">Name and dates</h2>
          <ClassFields form={form} onChange={setForm} problem={problem} />
          <p role="status" className="m-0 font-bold">
            {said}
          </p>
          <Problem failure={change.failure} />
          <Button type="submit" variant="primary" aria-disabled={change.busy}>
            Save
          </Button>
        </form>
      ) : null}
      <h2 className="m-0 text-(length:--mc-text-lg)">Keep a copy, end or delete</h2>
      <Button
        aria-disabled={other.busy}
        onClick={() =>
          void other.run(async () => saveFile("class-list.csv", "text/csv;charset=utf-8", await api.classList(c.id)))
        }
      >
        Download the class list
      </Button>
      {allowed.change ? <Button onClick={() => setAsking("end")}>End the class</Button> : null}
      <Button variant="danger" onClick={() => setAsking("delete")}>
        Delete the class
      </Button>
      <Problem failure={other.failure} />
      {asking === "end" ? (
        <Confirm
          heading="End this class?"
          confirm="End the class"
          onClose={() => setAsking(null)}
          busy={other.busy}
          failure={other.failure}
          onConfirm={() =>
            void other.run(async () => {
              const outcome = await save(
                () => api.endClass(c.id, version),
                () => api.class(c.id),
              );
              if (outcome.kind === "changed-elsewhere" && outcome.now) {
                setVersion(outcome.now.version);
                setForm(formOf(outcome.now));
                await loaded.reload();
                throw new ApiFailure("conflict");
              }
              if (outcome.kind !== "saved")
                throw new ApiFailure(outcome.kind === "failed" ? outcome.failure : "not_found");
              await loaded.reload();
              setAsking(null);
              setNotice("The class has ended.");
              navigate({ name: "students", classId: c.id });
            })
          }
        >
          <p>
            {c.name} becomes read-only: nobody can add or change students, and students can no longer sign in to it. It
            is still deleted on {day(c.deleteOn)}.
          </p>
        </Confirm>
      ) : null}
      {asking === "delete" ? (
        <Confirm
          heading="Delete this class?"
          confirm="Delete the class"
          onClose={() => setAsking(null)}
          busy={other.busy}
          failure={other.failure}
          onConfirm={() =>
            void other.run(async () => {
              await api.deleteClass(c.id);
              setNotice("Class deleted.");
              navigate({ name: "classes" }, { replace: true });
            })
          }
        >
          <p>
            This deletes {c.name}, and everything about each student who is in no other class: their card and code,
            their class work, supports, goals and reports. Students in another class stay there.
          </p>
          <p>It can't be undone. Download what you need to keep first.</p>
        </Confirm>
      ) : null}
    </div>
  );
}

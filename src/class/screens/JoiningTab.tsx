/**
 * How students join a class: cards, personal codes and the class code as equal choices, who is waiting to be let in,
 * and when each student last joined.
 */
import { useEffect, useRef, useState } from "react";
import type { CardKind } from "../../../shared/join";
import type { ClassBody } from "../../../shared/classes";
import { Button, Dialog, SegmentedControl } from "../../ui/base";
import { failureOf, type Failure } from "../logic/api";
import { api } from "../logic/endpoints";
import { inHalves, makeClassCards, watchWaitingList, type Asking, type PrintedCard } from "../logic/joining";
import { may } from "../logic/permissions";
import { CardSheet } from "./CardSheet";
import { focusHeading, focusHeadingIfLost } from "./focus";
import { useAction, useLoad } from "./hooks";
import { useReadOnly } from "./keeping/useReadOnly";
import { Confirm, Go, LIST, Problem, ROW, Select, STACK, WRAP } from "./ui";
import { dayOf } from "./words";

const WAYS = {
  card: "with a card for their own device",
  "shared-card": "with a shared card",
  code: "with a personal code",
  "class-code": "with the class code",
} as const;

const CARD = `flex flex-col items-start gap-2 rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-line p-3`;

export function JoiningTab({ c }: { c: ClassBody }) {
  const [sheet, setSheet] = useState<PrintedCard[] | null>(null);
  if (!may(c).change) return <p>Only teachers and co-teachers of an open class can let students join.</p>;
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
    <div className="flex flex-col gap-4">
      <p className="m-0">All three ways work the same. Use whichever suits each student.</p>
      <ClassCards c={c} onCards={setSheet} />
      <section className={CARD} aria-labelledby="personal-heading">
        <h2 id="personal-heading" className="m-0 text-(length:--mc-text-lg)">
          Personal codes
        </h2>
        <p className="m-0">Each student can have a short code of their own, which they type.</p>
        <p className="m-0">
          Make one from the student's actions on the <Go to={{ name: "students", classId: c.id }}>Students tab</Go>
        </p>
      </section>
      <ClassCode classId={c.id} />
      <Waiting classId={c.id} />
      <LastJoined classId={c.id} />
    </div>
  );
}

function ClassCards({ c, onCards }: { c: ClassBody; onCards(cards: PrintedCard[]): void }) {
  const [kind, setKind] = useState<CardKind>("shared");
  const [asking, setAsking] = useState(false);
  const action = useAction();
  const { off } = useReadOnly();
  return (
    <section className={CARD} aria-labelledby="cards-heading">
      <h2 id="cards-heading" className="m-0 text-(length:--mc-text-lg)">
        QR cards
      </h2>
      <p className="m-0">A printed card the student shows to the camera.</p>
      <SegmentedControl<CardKind>
        label="Kind of card"
        className="seg w-full grid-flow-row! grid-cols-[repeat(auto-fit,minmax(min-content,1fr))]!"
        options={[
          { value: "shared", label: "Shared computers" },
          { value: "own", label: "Own devices" },
        ]}
        value={kind}
        onValueChange={setKind}
      />
      <Button aria-haspopup="dialog" onClick={() => setAsking(true)} {...off}>
        Make cards for the class
      </Button>
      {asking ? (
        <Confirm
          heading="Make new cards?"
          confirm="Make the cards"
          keep="Keep the old ones"
          onClose={() => {
            setAsking(false);
            action.clear();
          }}
          busy={action.busy}
          failure={action.failure}
          onConfirm={() => void action.run(async () => onCards(await makeClassCards(c.id, kind)))}
        >
          <p>
            Every student in {c.name} gets a new card for {kind === "own" ? "their own device" : "shared computers"}.
            Cards of that kind they already have stop working.
          </p>
        </Confirm>
      ) : null}
    </section>
  );
}

function ClassCode({ classId }: { classId: string }) {
  const { data, failure, reload } = useLoad(classId, () => api.classCode(classId));
  const [large, setLarge] = useState(false);
  const action = useAction();
  const { off } = useReadOnly();
  const open = data?.open;
  return (
    <section className={CARD} aria-labelledby="code-heading">
      <h2 id="code-heading" className="m-0 text-(length:--mc-text-lg)">
        Class code
      </h2>
      <p className="m-0">The student types the code and their name, and you let them in.</p>
      <Problem failure={failure ?? action.failure} />
      <p role="status" className={`m-0 ${WRAP}`}>
        {open ? (
          <>
            The class code is{" "}
            <b className="font-mono text-(length:--mc-text-xl)" data-testid="class-code">
              {inHalves(open.code)}
            </b>
            . It works until{" "}
            {new Date(open.closesAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}.
          </>
        ) : data ? (
          "No class code is running."
        ) : null}
      </p>
      <p className="m-0 flex flex-wrap gap-(--mc-size-gap)">
        {open ? (
          <>
            <Button variant="primary" aria-haspopup="dialog" onClick={() => setLarge(true)}>
              Show it large
            </Button>
            <Button
              aria-disabled={action.busy}
              onClick={() =>
                void action.run(async () => {
                  await api.closeClassCode(classId);
                  await reload();
                })
              }
            >
              Stop the code
            </Button>
          </>
        ) : (
          <Button
            variant="primary"
            aria-disabled={action.busy}
            onClick={() =>
              void action.run(async () => {
                await api.openClassCode(classId);
                await reload();
              })
            }
            {...off}
          >
            Start a class code
          </Button>
        )}
      </p>
      {large && open ? (
        <Dialog open size="xl" title="Class code" onClose={() => setLarge(false)}>
          <p className="m-0 text-center font-mono text-[min(14vw,7rem)] leading-tight font-bold">
            {inHalves(open.code)}
          </p>
        </Dialog>
      ) : null}
    </section>
  );
}

function Waiting({ classId }: { classId: string }) {
  type Person = Asking["waiting"][number];
  const [list, setList] = useState<Asking | null>(null);
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<Failure | null>(null);
  const [said, setSaid] = useState("");
  const [refused, setRefused] = useState<Failure | null>(null);
  const { off } = useReadOnly();
  const watch = useRef<ReturnType<typeof watchWaitingList> | null>(null);

  // Every few seconds, only while this is on screen.
  useEffect(() => {
    const watching = watchWaitingList(
      classId,
      (now) => {
        setList(now);
        setFailure(null);
      },
      setFailure,
    );
    watch.current = watching;
    return watching.stop;
  }, [classId]);
  const waiting = list?.waiting;
  const students = list?.students ?? [];

  // Not one at a time through useAction: a teacher may press the next person's button before this one is answered.
  const answer = (person: Person, admit: boolean) => {
    const watching = watch.current;
    if (!watching) return;
    setRefused(null);
    void watching.answer(person.id, admit, (admit && chosen[person.id]) || undefined).then(
      async (sent) => {
        if (!sent) return;
        setSaid(admit ? `${person.name} is in.` : `${person.name} was not let in.`);
        // A failed look says so itself.
        await watching.look().catch(() => {});
        focusHeadingIfLost();
      },
      (caught) => setRefused(failureOf(caught)),
    );
  };

  return (
    <section className={CARD} aria-labelledby="waiting-heading">
      <h2 id="waiting-heading" className="m-0 text-(length:--mc-text-lg)">
        Waiting to join
      </h2>
      <Problem failure={failure ?? refused} />
      <p role="status" className="m-0 font-bold">
        {said}
      </p>
      {waiting?.length === 0 ? <p className="m-0">Nobody is waiting.</p> : null}
      <ul className={`${LIST} w-full`} aria-label="Waiting to join">
        {waiting?.map((person) => (
          <li key={person.id} className={ROW}>
            <b className={WRAP}>{person.name}</b>
            {person.studentId ? (
              <span className={WRAP}>Already a student of yours, asking to join this class too.</span>
            ) : (
              <Select
                label={`Who is ${person.name}?`}
                value={chosen[person.id] ?? ""}
                onChange={(value) => setChosen({ ...chosen, [person.id]: value })}
                options={[
                  { value: "", label: "A new student" },
                  ...students.map((s) => ({ value: s.id, label: s.name })),
                ]}
              />
            )}
            <span className="flex flex-wrap gap-(--mc-size-gap)">
              <Button
                variant="primary"
                aria-label={`Let in ${person.name}`}
                onClick={() => answer(person, true)}
                {...off}
              >
                Let in
              </Button>
              <Button aria-label={`Not this class: ${person.name}`} onClick={() => answer(person, false)} {...off}>
                Not this class
              </Button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function LastJoined({ classId }: { classId: string }) {
  const { data, failure, reload } = useLoad(classId, () => api.joins(classId));
  const [said, setSaid] = useState("");
  const action = useAction();
  return (
    <section className={CARD} aria-labelledby="joins-heading">
      <h2 id="joins-heading" className="m-0 text-(length:--mc-text-lg)">
        When each student last joined
      </h2>
      <Problem failure={failure ?? action.failure} />
      <Button onClick={() => void reload()}>Look again</Button>
      <p role="status" className="m-0 font-bold">
        {said}
      </p>
      {data && data.joins.length === 0 ? <p className="m-0">No students yet.</p> : null}
      <ul className={`${LIST} w-full`} aria-label="When each student last joined">
        {data?.joins.map((student) => (
          <li key={student.studentId} className={ROW}>
            <span className={`${STACK} gap-1! ${WRAP}`}>
              <b>{student.name}</b>
              <span>
                {student.joinedAt && student.way ? `${dayOf(student.joinedAt)}, ${WAYS[student.way]}` : "Not yet"}
              </span>
            </span>
            <Button
              aria-label={`Sign out everywhere: ${student.name}`}
              aria-disabled={action.busy}
              onClick={() =>
                void action.run(async () => {
                  await api.signOutStudent(student.studentId);
                  setSaid(`${student.name} is signed out on every device.`);
                })
              }
            >
              Sign out everywhere
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

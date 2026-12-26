/** A student's supports that only a teacher sets (B7). They apply to every assignment by themselves. */
import { useState } from "react";
import type { StudentBody } from "../../../../shared/classes";
import type { ProfileBody } from "../../../../shared/work";
import { announce } from "../../../a11y/announcer";
import { Button, Dialog, Switch } from "../../../ui/base";
import { failureOf } from "../../logic/api";
import { api } from "../../logic/endpoints";
import { useAction, useLoad } from "../hooks";
import { useReadOnly } from "../keeping/useReadOnly";
import { Problem, Select, WRAP } from "../ui";

const TIMES = [1, 1.25, 1.5, 2, 3];
const WRAPS = "[&>span:first-child]:min-w-0 [&>span:first-child]:[overflow-wrap:anywhere]";

function Fields({
  start,
  student,
  userId,
  onDone,
  onStale,
  onClose,
}: {
  start: ProfileBody;
  student: StudentBody;
  userId: string;
  onDone(): void;
  onStale(): void;
  onClose(): void;
}) {
  const [profile, setProfile] = useState(start);
  const action = useAction();
  const { off } = useReadOnly();
  const save = () =>
    void action.run(async () => {
      try {
        await api.saveProfile(userId, student.id, profile);
      } catch (caught) {
        // Someone else saved first: theirs is shown, to change again.
        if (failureOf(caught) === "conflict") onStale();
        throw caught;
      }
      onDone();
    });
  const times = TIMES.includes(profile.extraTime) ? TIMES : [...TIMES, profile.extraTime].sort();
  return (
    <div className="flex flex-col items-start gap-(--mc-size-gap)">
      <p className={`m-0 font-bold ${WRAP}`}>{student.name}</p>
      <Select
        label="Time on timed work"
        value={String(profile.extraTime)}
        onChange={(value) => setProfile({ ...profile, extraTime: Number(value) })}
        options={times.map((t) => ({ value: String(t), label: t === 1 ? "The usual time" : `${t} times as long` }))}
      />
      <Switch
        className={WRAPS}
        label="Hints"
        checked={profile.hints}
        onCheckedChange={(hints) => setProfile({ ...profile, hints })}
      />
      <Switch
        className={WRAPS}
        label="Calculator"
        checked={profile.calculator}
        onCheckedChange={(calculator) => setProfile({ ...profile, calculator })}
      />
      <Switch
        className={WRAPS}
        label="Fewer questions"
        checked={profile.fewerQuestions}
        onCheckedChange={(fewerQuestions) => setProfile({ ...profile, fewerQuestions })}
      />
      <Problem failure={action.failure} />
      <div className="flex flex-wrap gap-(--mc-size-gap)">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" aria-disabled={action.busy} onClick={save} {...off}>
          Save
        </Button>
      </div>
    </div>
  );
}

export function Supports({ student, userId, onClose }: { student: StudentBody; userId: string; onClose(): void }) {
  const { data, failure, reload } = useLoad(student.id, () => api.profile(student.id));
  const [stale, setStale] = useState(false);
  return (
    <Dialog open title="Supports" onClose={onClose}>
      {stale ? (
        <p role="alert" className="rounded-(--mc-radius) bg-warn-bg p-3">
          Someone else changed these first. This is what they are now.
        </p>
      ) : null}
      {data ? (
        <Fields
          key={data.version}
          start={data}
          student={student}
          userId={userId}
          onClose={onClose}
          onStale={() => {
            setStale(true);
            void reload();
          }}
          onDone={() => {
            announce("Supports saved");
            onClose();
          }}
        />
      ) : (
        <Problem failure={failure} onRetry={() => void reload()} />
      )}
    </Dialog>
  );
}

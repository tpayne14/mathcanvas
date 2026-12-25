/** When answers are checked, tries, points, the due date, and the Test switch. Saved as each is changed. */
import { useState } from "react";
import { MINUTES_MAX } from "../../../../shared/questions";
import { SegmentedControl, Switch } from "../../../ui/base";
import { dateOf, endOf } from "../../logic/assignments/dates";
import type { OpenAssignment } from "../../logic/assignments/open";
import { NameField, WRAP } from "../ui";
import { DateField } from "./DateField";
import { ShareCopy } from "./ShareCopy";
import { NUMBERS_ONLY_IN_BOXES, SEEN_BY_STUDENTS } from "./words";

const WRAPS = "[&>span:first-child]:min-w-0 [&>span:first-child]:[overflow-wrap:anywhere]";
const CARD =
  "flex flex-col items-start gap-(--mc-size-gap) rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-line p-2";

/** A whole number or nothing; what isn't one is said and not saved. */
function Count({
  label,
  hint,
  value,
  max,
  onChange,
}: {
  label: string;
  hint: string;
  value: number | null;
  max: number;
  onChange(value: number | null): void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const text = typed ?? (value === null ? "" : String(value));
  const bad = text.trim() !== "" && !(/^\d+$/.test(text.trim()) && +text >= 1 && +text <= max);
  return (
    <NameField
      label={label}
      hint={hint}
      value={text}
      maxLength={4}
      error={bad ? `Write a number from 1 to ${max}.` : undefined}
      onChange={(next) => {
        setTyped(next);
        const trimmed = next.trim();
        if (trimmed === "") onChange(null);
        else if (/^\d+$/.test(trimmed) && +trimmed >= 1 && +trimmed <= max) onChange(Number(trimmed));
      }}
    />
  );
}

export function SettingsForm({
  userId,
  assignmentId,
  open,
}: {
  userId: string;
  assignmentId: string;
  open: OpenAssignment;
}) {
  const settings = open.state().saved.mine.settings;
  const set = open.setSettings;
  const test = settings.test;
  return (
    <div className="flex flex-col gap-4">
      <p className={`m-0 ${WRAP}`}>{SEEN_BY_STUDENTS}</p>
      <p className={`m-0 ${WRAP}`}>{NUMBERS_ONLY_IN_BOXES}</p>
      <div className={CARD}>
        {test ? (
          <p className="m-0">A test is checked after handing in, and can't be changed once handed in.</p>
        ) : (
          <SegmentedControl
            // Stacks when the two don't fit side by side (a narrow screen with large text).
            className="seg w-full grid-flow-row! grid-cols-[repeat(auto-fit,minmax(min-content,1fr))]!"
            label="When answers are checked"
            value={settings.check}
            options={[
              { value: "now", label: "Right away" },
              { value: "later", label: "After handing in" },
            ]}
            onValueChange={(check) => set({ check })}
          />
        )}
        <Count
          label="Tries for each question"
          hint="Leave empty for as many as they like"
          value={settings.tries}
          max={20}
          onChange={(tries) => set({ tries })}
        />
        <Switch
          className={WRAPS}
          label="Points"
          checked={settings.points}
          onCheckedChange={(points) => set({ points })}
        />
        <Switch
          className={WRAPS}
          label="Partial credit for right lines, cells, points or pairs"
          checked={settings.partial}
          onCheckedChange={(partial) => set({ partial })}
        />
        <DateField label="Due date" value={dateOf(settings.due)} onChange={(day) => set({ due: endOf(day) })} />
        <p className="m-0 text-muted">Work handed in later is marked late.</p>
        <Switch
          className={WRAPS}
          label="Also lock it after the due date"
          checked={settings.lockAfterDue}
          onCheckedChange={(lockAfterDue) => set({ lockAfterDue })}
        />
        {test ? null : (
          <Switch
            className={WRAPS}
            label="Students can change work after handing in"
            checked={settings.changeAfterHandIn}
            onCheckedChange={(changeAfterHandIn) => set({ changeAfterHandIn })}
          />
        )}
        <Switch
          className={WRAPS}
          label="Show one question at a time"
          checked={settings.oneAtATime}
          onCheckedChange={(oneAtATime) => set({ oneAtATime })}
        />
      </div>
      <div className={CARD}>
        <Switch
          className={WRAPS}
          label="Test"
          checked={test !== null}
          onCheckedChange={(on) =>
            set(
              on
                ? { test: { shuffle: true, numbers: false, minutes: null }, check: "later", changeAfterHandIn: false }
                : { test: null, changeAfterHandIn: true },
            )
          }
        />
        {test ? (
          <>
            <Switch
              className={WRAPS}
              label="Shuffle the questions and choices"
              checked={test.shuffle}
              onCheckedChange={(shuffle) => set({ test: { ...test, shuffle } })}
            />
            <Switch
              className={WRAPS}
              label="Different numbers for each student"
              checked={test.numbers}
              onCheckedChange={(numbers) => set({ test: { ...test, numbers } })}
            />
            <Count
              label="Time limit in minutes"
              hint="Leave empty for none. Extra time from a student's supports is added by itself."
              value={test.minutes}
              max={MINUTES_MAX}
              onChange={(minutes) => set({ test: { ...test, minutes } })}
            />
            <p className="m-0">Answers stay off the student's device until you release them.</p>
          </>
        ) : null}
      </div>
      <ShareCopy userId={userId} assignmentId={assignmentId} flush={() => open.flush()} />
    </div>
  );
}

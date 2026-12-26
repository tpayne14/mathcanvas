/**
 * /class/:classId/goals/:studentId/:goalId/report: choosing the dates and what goes in, changing the sentences, seeing
 * it, and printing, copying or downloading it. Nothing here is kept: every choice, the teacher's own sentences and
 * the format switch last only while the screen is open.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { announce } from "../../../a11y/announcer";
import { Button, Switch } from "../../../ui/base";
import { picturesReady, PRINT_ROOT_ID } from "../../../ui/print";
import { ShellKeyHint } from "../../../ui/shell/KeyHint";
import { failureOf, type Failure } from "../../logic/api";
import { saveFile } from "../../logic/download";
import { api } from "../../logic/endpoints";
import { loadGivenTo, loadWorks } from "../../logic/goals/load";
import { formatDate, isRange, thisQuarter, thisYear, type SchoolDates } from "../../logic/reports/dates";
import { toDocx } from "../../logic/reports/docx";
import { commentsOf, linkedWorkIds, localDay, mistakesOf, reportInput } from "../../logic/reports/fromGoals";
import { graphSvg } from "../../logic/reports/graph";
import {
  buildReport,
  DEFAULT_INCLUDE,
  layoutReport,
  SECTIONS,
  toCsv,
  toText,
  type Include,
  type Report,
  type ReportDocument,
} from "../../logic/reports/layout";
import type { NowMethod } from "../../logic/reports/numbers";
import { pngOf } from "../../logic/reports/png";
import type { SentenceId } from "../../logic/reports/sentences";
import { DateField } from "../assignments/DateField";
import { useLoad } from "../hooks";
import { CHECK, CHECKBOX, Go, Problem, Screen, Select, STACK, WRAP } from "../ui";
import { TextBox } from "./fields";
import { ReportView } from "./ReportView";
import type { OpenGoal } from "./useGoal";
import { IEP_NOTE, IEP_SWITCH, SECTION_WORDS, SENTENCE_WORDS } from "./words";

const HINT = { kind: "mode", mode: "report" } as const;
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** The report alone on the page, in the print view, then the browser's print dialog. */
function Printing({ report, onDone }: { report: ReportDocument; onDone(): void }) {
  const [root] = useState(() => {
    document.getElementById(PRINT_ROOT_ID)?.remove();
    const el = document.createElement("div");
    el.id = PRINT_ROOT_ID;
    el.setAttribute("data-testid", "print-root");
    return el;
  });
  useEffect(() => {
    document.body.append(root);
    window.addEventListener("afterprint", onDone, { once: true });
    let gone = false;
    // A frame for React to fill the view.
    const frame = requestAnimationFrame(
      () =>
        void picturesReady(root).then(() => {
          if (!gone) window.print();
        }),
    );
    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      window.removeEventListener("afterprint", onDone);
      root.remove();
    };
  }, [root, onDone]);
  return createPortal(
    <div className="mc-report">
      <ReportView report={report} level={1} theme="print" />
    </div>,
    root,
  );
}

export function ReportBuilder({ open }: { open: OpenGoal }) {
  const { me, c, student, goal, goals } = open;
  const [today] = useState(() => localDay(Date.now()));
  const school: SchoolDates = c.startsOn && c.endsOn ? { year: { from: c.startsOn, to: c.endsOn } } : {};
  const [range, setRange] = useState(() => thisYear(today, school));
  const [include, setInclude] = useState<Include>(DEFAULT_INCLUDE);
  const [now, setNow] = useState<NowMethod>("latest");
  const [edits, setEdits] = useState<Partial<Record<SentenceId, string>>>({});
  /** Starts off every time, and is kept nowhere. */
  const [iep, setIep] = useState(false);
  const [sampleIds, setSampleIds] = useState<string[]>([]);
  const [printing, setPrinting] = useState<ReportDocument | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [said, setSaid] = useState("");
  const [closePrinting] = useState(() => () => setPrinting(null));

  const profile = useLoad(student.id, () => api.profile(student.id));
  const valid = isRange(range);
  const workIds = valid && (include.comments || include.mistakes) ? linkedWorkIds(goal, range) : [];
  const key = workIds.join(" ");
  const works = useLoad(key, async () => ({ key, works: await loadWorks(me.user.id, workIds) }));
  const given = useLoad(`${c.id}/${student.id}`, () => loadGivenTo(c.id, student.id));
  const ready = profile.data !== null && (key === "" || works.data?.key === key);
  const marked = works.data?.key === key ? works.data.works : [];

  const samples = (given.data ?? [])
    .filter((g) => sampleIds.includes(g.givenId))
    .map((g) => ({ id: g.workId, title: `${g.title}, given ${formatDate(g.on)}` }));
  const input = reportInput(goal, {
    student: student.name,
    profile: profile.data,
    comments: commentsOf(goal, marked),
    mistakes: mistakesOf(goal, marked),
    samples,
  });
  const report: Report | null = valid ? buildReport(input, { range, include, now, edits }) : null;
  const shown = report ? layoutReport(report, { iep }) : null;
  const defaults = report
    ? layoutReport(buildReport(input, { range, include, now }), { iep }).sections.flatMap((s) =>
        s.blocks.flatMap((b) => (b.type === "paragraph" && b.sentence ? [{ id: b.sentence, text: b.text }] : [])),
      )
    : [];

  /** Every output is written to the access log first; if that can't be done, nothing is given out. */
  const output = async (run: () => Promise<string>) => {
    if (busy || !ready) return;
    setBusy(true);
    setSaid("");
    setFailure(null);
    const refused = await goals.exported().catch(failureOf);
    if (refused) setFailure(refused);
    else {
      try {
        const words = await run();
        setSaid(words);
        announce(words);
      } catch (caught) {
        console.warn(caught);
        setSaid("That didn't work. Try again.");
      }
    }
    setBusy(false);
  };

  const print = () =>
    output(async () => {
      setPrinting(shown);
      return "Opening the print window.";
    });
  const copy = () =>
    output(async () => {
      await navigator.clipboard.writeText(toText(report!, { iep }));
      return "Copied.";
    });
  const word = () =>
    output(async () => {
      const graph =
        include.graph && shown ? shown.sections.flatMap((s) => s.blocks).find((b) => b.type === "graph") : undefined;
      const picture =
        graph?.type === "graph" ? await pngOf(graphSvg(graph.graph, { theme: "print", iep }), 640, 360) : undefined;
      saveFile("progress-report.docx", DOCX, await toDocx(report!, { iep }, picture ? { graph: picture } : {}));
      return "Downloaded the Word file.";
    });
  const csv = () =>
    output(async () => {
      saveFile("progress-data.csv", "text/csv;charset=utf-8", toCsv(report!));
      return "Downloaded the data.";
    });

  return (
    <Screen heading={student.name} page="Report">
      <ShellKeyHint context={HINT} />
      <Go to={{ name: "goal", classId: c.id, studentId: student.id, goalId: goal.id }}>Back to the goal</Go>
      <p className={`m-0 ${WRAP}`}>{goal.body.text}</p>
      <section aria-labelledby="dates-heading" className={STACK}>
        <h2 id="dates-heading" className="m-0 text-(length:--mc-text-lg)">
          Dates
        </h2>
        <div className="flex flex-wrap gap-(--mc-size-gap)">
          <Button onClick={() => setRange(thisQuarter(today, school))}>This quarter</Button>
          <Button onClick={() => setRange(thisYear(today, school))}>This year</Button>
        </div>
        <DateField label="From" value={range.from} onChange={(from) => setRange((r) => ({ ...r, from }))} />
        <DateField label="To" value={range.to} onChange={(to) => setRange((r) => ({ ...r, to }))} />
        {valid ? null : (
          <p role="alert" className="m-0 rounded-(--mc-radius) bg-warn-bg p-3">
            Choose both dates, the first before the second.
          </p>
        )}
      </section>
      <fieldset className="m-0 flex flex-col items-start gap-(--mc-size-gap) border-0 p-0">
        <legend className="p-0 text-(length:--mc-text-lg) font-bold">What to include</legend>
        {SECTIONS.map((section) => (
          <label key={section} className={CHECK}>
            <input
              type="checkbox"
              className={CHECKBOX}
              checked={include[section]}
              onChange={(e) => setInclude((i) => ({ ...i, [section]: e.target.checked }))}
            />
            {SECTION_WORDS[section]}
          </label>
        ))}
      </fieldset>
      <Select
        label="“Now” is"
        value={now}
        onChange={(value) => setNow(value as NowMethod)}
        options={[
          { value: "latest", label: "The latest result" },
          { value: "meanLast3", label: "The average of the last three" },
        ]}
      />
      {include.samples ? (
        <fieldset className="m-0 flex flex-col items-start gap-(--mc-size-gap) border-0 p-0">
          <legend className="p-0 font-bold">Samples of work</legend>
          <p className="m-0 text-muted">Samples are listed by title; pictures of the boards aren't added yet.</p>
          <Problem failure={given.failure} onRetry={() => void given.reload()} />
          {given.data?.length === 0 ? <p className="m-0">No work from this class yet.</p> : null}
          {(given.data ?? []).map((g) => (
            <label key={g.givenId} className={CHECK}>
              <input
                type="checkbox"
                className={CHECKBOX}
                checked={sampleIds.includes(g.givenId)}
                onChange={(e) =>
                  setSampleIds((ids) => (e.target.checked ? [...ids, g.givenId] : ids.filter((i) => i !== g.givenId)))
                }
              />
              <span className={WRAP}>
                {g.title}, given {formatDate(g.on)}
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}
      {defaults.length ? (
        <section aria-labelledby="sentences-heading" className={STACK}>
          <h2 id="sentences-heading" className="m-0 text-(length:--mc-text-lg)">
            Sentences
          </h2>
          <p className="m-0 text-muted">Change any words. An empty box leaves the sentence out. Nothing is saved.</p>
          {defaults.map(({ id, text }) => (
            <TextBox
              key={id}
              label={`${SENTENCE_WORDS[id]} sentence`}
              rows={2}
              value={edits[id] ?? text}
              onChange={(value) =>
                setEdits((all) => {
                  const next = { ...all };
                  if (value === text) delete next[id];
                  else next[id] = value;
                  return next;
                })
              }
            />
          ))}
          {Object.keys(edits).length ? (
            <Button onClick={() => setEdits({})}>Put the original sentences back</Button>
          ) : null}
        </section>
      ) : null}
      <div data-report-format="">
        <Switch label={IEP_SWITCH} description={IEP_NOTE} checked={iep} onCheckedChange={setIep} />
      </div>
      <Problem
        failure={profile.failure ?? works.failure}
        onRetry={() => void Promise.all([profile.reload(), works.reload()])}
      />
      <div className="flex flex-wrap gap-(--mc-size-gap)">
        {(
          [
            ["Print or save as PDF", print],
            ["Copy text", copy],
            ["Word document", word],
            ["CSV of the data", csv],
          ] as const
        ).map(([label, run]) => (
          <Button key={label} aria-disabled={busy || !ready || !report} onClick={() => report && void run()}>
            {label}
          </Button>
        ))}
      </div>
      <p role="status" className="m-0 font-bold">
        {ready ? said : "Getting the report ready…"}
      </p>
      <Problem failure={failure} />
      <section aria-labelledby="preview-heading" className="flex min-w-0 flex-col gap-3">
        <h2 id="preview-heading" className="m-0 text-(length:--mc-text-lg)">
          Preview
        </h2>
        {shown ? <ReportView report={shown} level={3} theme="screen" /> : <p className="m-0">Choose the dates.</p>}
      </section>
      {printing ? <Printing report={printing} onDone={closePrinting} /> : null}
    </Screen>
  );
}

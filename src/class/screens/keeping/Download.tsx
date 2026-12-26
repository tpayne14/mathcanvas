/**
 * "Download the class", and one student's record: the zip made on this device, with how far it has got and a way to
 * stop it.
 */
import { useEffect, useRef, useState, type RefObject } from "react";
import type { ClassBody, StudentBody } from "../../../../shared/classes";
import { announce } from "../../../a11y/announcer";
import { Button, Dialog } from "../../../ui/base";
import { Hint } from "../goals/fields";
import { failureOf, type Failure } from "../../logic/api";
import type { Step } from "../../logic/classDownload";
import { saveFile } from "../../logic/download";
import { Problem, WRAP } from "../ui";

type State =
  | { at: "working"; step: Step | null }
  | { at: "done"; name: string; missing: string[] }
  | { at: "failed"; failure: Failure };

function useDownload(
  c: Pick<ClassBody, "id" | "name">,
  userId: string,
  student?: Pick<StudentBody, "id">,
): { state: State | null; start(): Promise<void>; close(): void } {
  const [state, setState] = useState<State | null>(null);
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  const start = async () => {
    const controller = new AbortController();
    running.current = controller;
    setState({ at: "working", step: null });
    try {
      const [{ makeClassDownload }, { boardPictures }] = await Promise.all([
        import("../../logic/classDownload"),
        import("./pictures"),
      ]);
      const made = await makeClassDownload(
        userId,
        c,
        { picture: boardPictures },
        (step) => setState({ at: "working", step }),
        controller.signal,
        student,
      );
      if (controller.signal.aborted) return;
      saveFile(made.name, "application/zip", new Blob([made.zip as Uint8Array<ArrayBuffer>]));
      setState({ at: "done", name: made.name, missing: made.missing });
      announce(`Downloaded ${made.name}.`);
    } catch (caught) {
      if (controller.signal.aborted) return;
      console.warn(caught);
      setState({ at: "failed", failure: failureOf(caught) });
    }
  };
  const close = () => {
    running.current?.abort();
    setState(null);
  };
  return { state, start, close };
}

function Progress({
  heading,
  state,
  onRetry,
  onClose,
  returnFocus,
}: {
  heading: string;
  state: State;
  onRetry(): void;
  onClose(): void;
  returnFocus?: RefObject<HTMLElement | null>;
}) {
  return (
    <Dialog
      open
      title={heading}
      returnFocus={returnFocus}
      onClose={onClose}
      footer={<Button onClick={onClose}>{state.at === "working" ? "Cancel" : "Close"}</Button>}
    >
      <div className={`flex flex-col gap-2 ${WRAP}`}>
        <p role="status" className="m-0">
          {state.at === "working"
            ? state.step
              ? `${state.step.words} (${Math.min(state.step.done + 1, state.step.total)} of ${state.step.total})`
              : "Starting…"
            : state.at === "done"
              ? `Downloaded ${state.name}.`
              : "The download wasn't made."}
        </p>
        {state.at === "working" ? (
          <progress
            aria-label="How far the download has got"
            className="w-full"
            max={state.step?.total ?? 1}
            value={state.step?.done ?? 0}
          />
        ) : null}
        {state.at === "done" && state.missing.length ? (
          <div role="alert" className="rounded-(--mc-radius) bg-warn-bg p-3">
            <p className="m-0 font-bold">These couldn't be put in:</p>
            <ul className="m-0">
              {state.missing.map((words) => (
                <li key={words}>{words}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {state.at === "failed" ? <Problem failure={state.failure} onRetry={onRetry} /> : null}
        <Hint context={{ kind: "mode", mode: "download" }} />
      </div>
    </Dialog>
  );
}

export function DownloadClass({
  c,
  userId,
  label = "Download the class",
}: {
  c: Pick<ClassBody, "id" | "name">;
  userId: string;
  label?: string;
}) {
  const { state, start, close } = useDownload(c, userId);
  return (
    <>
      <Button variant="primary" aria-haspopup="dialog" onClick={() => void start()}>
        {label}
      </Button>
      {state ? (
        <Progress heading="Download the class" state={state} onRetry={() => void start()} onClose={close} />
      ) : null}
    </>
  );
}

/** One student's record, asked about first: what it holds, and that it is logged. */
export function DownloadRecord({
  c,
  userId,
  student,
  returnFocus,
  onClose,
}: {
  c: Pick<ClassBody, "id" | "name">;
  userId: string;
  student: Pick<StudentBody, "id" | "name">;
  returnFocus: RefObject<HTMLElement | null>;
  onClose(): void;
}) {
  const { state, start, close } = useDownload(c, userId, student);
  if (state) {
    return (
      <Progress
        heading={`Download ${student.name}'s record`}
        state={state}
        onRetry={() => void start()}
        onClose={() => {
          close();
          onClose();
        }}
        returnFocus={returnFocus}
      />
    );
  }
  return (
    <Dialog
      open
      title={`Download ${student.name}'s record`}
      returnFocus={returnFocus}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => void start()}>
            Download
          </Button>
        </>
      }
    >
      <p className={`m-0 ${WRAP}`}>
        A zip file with {student.name}'s work from this class (pictures, answers and marks), their supports, and their
        goals and reports. The download is written in the access log. Keep the file somewhere safe.
      </p>
      <Hint context={{ kind: "mode", mode: "download" }} />
    </Dialog>
  );
}

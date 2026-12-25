/** /class/assignment/:id: the app's own board, with the assignment's questions in its boxes. Edited as the teacher. */
import { useEffect, useMemo, useState } from "react";
import { useStore } from "zustand";
import { ClipboardList, FileText, ListChecks, Send, Users } from "lucide-react";
import { App, type BoardKeeper } from "../../../App";
import { announce } from "../../../a11y/announcer";
import { LiveRegions } from "../../../a11y/LiveRegions";
import { useApplySettings, useResolvedSettings } from "../../../settings/settings";
import { setQuestionSlot } from "../../../doc/questionSlot";
import type { ObjectId, Point } from "../../../doc/types";
import { QUESTION_TYPES, type QuestionType } from "../../../../shared/questions";
import type { AddItem } from "../../../ui/addObject";
import { Button, Dialog } from "../../../ui/base";
import { newDraft } from "../../logic/questions/draft";
import type { OpenAssignment } from "../../logic/assignments/open";
import { pathOf, type Route } from "../../logic/router";
import { useStatus } from "../boards/status";
import { Editor } from "../questions/Editor";
import { createQuestionSlot } from "../questions/slot";
import { TYPE_NAMES } from "../questions/words";
import { Problem, LINK } from "../ui";
import { Problems } from "./Problems";
import { useAssignment, useAssignmentState } from "./useAssignment";
import { bothWhere, NUMBERS_ONLY_IN_BOXES, SEEN_BY_STUDENTS } from "./words";

/** The + menu's Questions. */
const ADD_QUESTIONS: readonly AddItem[] = QUESTION_TYPES.map((type) => ({
  id: `question:${type}`,
  kind: "question",
  label: TYPE_NAMES[type],
  adds: "question",
  group: "Questions",
  keywords: ["question", type],
  question: type,
}));

const leave = (route: Route) => window.location.assign(pathOf(route));

function Kept({ open, assignmentId }: { open: OpenAssignment; assignmentId: string }) {
  const state = useAssignmentState(open);
  const board = useStatus(open.board);
  const doc = useStore(open.board.workspace.store, (s) => s.doc);
  const [adding, setAdding] = useState<{ type: QuestionType; position: Point } | null>(null);
  const [showing, setShowing] = useState(false);
  useEffect(() => {
    setQuestionSlot(createQuestionSlot(open.set));
    return () => setQuestionSlot(null);
  }, [open]);
  const draft = useMemo(() => adding && newDraft(adding.type), [adding]);

  const problems = open.audit();
  const wrong = problems.unplaced.length + problems.empty.length;
  const said = bothWhere(state, board);
  const warn = said.warn || wrong > 0;
  const label = state.saved.clashes.length
    ? "Choose which to keep"
    : wrong
      ? "Check the questions"
      : board.device === "failed" || state.notKept
        ? "Not saved"
        : "Not sent";
  // Read out when something starts to need saying.
  useEffect(() => {
    if (warn) announce(label);
  }, [warn, label]);

  const keeper: BoardKeeper = {
    note: (
      <div className="flex min-w-0 flex-wrap items-center gap-(--mc-size-gap)">
        <span className="min-w-0 [overflow-wrap:anywhere]">{said.words}</span>
        <Button aria-haspopup="dialog" onClick={() => setShowing(true)}>
          About this assignment
        </Button>
      </div>
    ),
    warning: warn ? (
      <Button variant="danger" aria-haspopup="dialog" onClick={() => setShowing(true)}>
        {label}
      </Button>
    ) : null,
    menuItems: [
      {
        label: "Assignment settings",
        icon: <ListChecks size={20} />,
        onSelect: () => leave({ name: "assignment-settings", assignmentId }),
      },
      {
        label: "Use a form",
        icon: <FileText size={20} />,
        onSelect: () => leave({ name: "assignment-form", assignmentId }),
      },
      {
        label: "Give to a class",
        icon: <Send size={20} />,
        onSelect: () => leave({ name: "assignment-give", assignmentId }),
      },
      { label: "All assignments", icon: <ClipboardList size={20} />, onSelect: () => leave({ name: "assignments" }) },
    ],
    addItems: ADD_QUESTIONS,
    onAdd: (item, position) => setAdding({ type: item.question as QuestionType, position }),
    objectActions: (ids: readonly ObjectId[]) => {
      const chosen = ids.flatMap((id) => {
        const obj = doc.objects[id];
        return obj && obj.type !== "question" ? [obj] : [];
      });
      if (!chosen.length) return [];
      const may = chosen.every((o) => o.studentsMayChange);
      return [
        {
          id: "studentsMayChange",
          label: "Students can move and change this",
          icon: Users,
          checked: may,
          run: () => {
            open.board.workspace.actions.applyChanges(
              chosen.map((o) => ({
                kind: "update",
                id: o.id,
                patch: { studentsMayChange: may ? null : true } as never,
              })),
            );
            announce(may ? "Students can't move or change it now" : "Students can move and change it");
          },
        },
      ];
    },
  };

  return (
    <>
      <App workspace={open.board.workspace} keeper={keeper} />
      {draft && adding ? (
        <Editor
          set={open.set}
          id={draft.id}
          name="New question"
          fresh={draft}
          onSave={(question, key) => {
            const added = open.addQuestion(question, key, adding.position);
            if (added) setAdding(null);
            return added;
          }}
          onClose={() => setAdding(null)}
        />
      ) : null}
      <Dialog open={showing} title="About this assignment" onClose={() => setShowing(false)}>
        <div className="flex flex-col gap-4">
          <p className="m-0 font-bold [overflow-wrap:anywhere]">{state.saved.mine.title}</p>
          <p className="m-0">{said.words}</p>
          <Problems open={open} />
          <p className="m-0">{SEEN_BY_STUDENTS}</p>
          <p className="m-0">{NUMBERS_ONLY_IN_BOXES}</p>
          {state.outcome === "signed_out" || board.server === "signed_out" ? (
            <a href="/class" className={LINK}>
              Sign in
            </a>
          ) : null}
        </div>
      </Dialog>
    </>
  );
}

export function AssignmentBoard({ userId, assignmentId }: { userId: string; assignmentId: string }) {
  useApplySettings(useResolvedSettings());
  const { open, failure, retry } = useAssignment(userId, assignmentId);
  useEffect(() => {
    document.title = "Assignment · MathCanvas";
  }, []);
  if (open) return <Kept open={open} assignmentId={assignmentId} />;
  return (
    <main className="flex min-h-dvh flex-col items-start gap-(--mc-size-gap) bg-bg p-4 font-sans text-(length:--mc-text-base) leading-(--mc-leading) text-fg">
      <h1 className="m-0 text-(length:--mc-text-xl) leading-tight">
        {failure ? "This assignment couldn't be opened" : "Opening your assignment…"}
      </h1>
      {failure ? (
        <>
          <Problem failure={failure} onRetry={retry} />
          <a href="/class/assignments" className={LINK}>
            All assignments
          </a>
        </>
      ) : null}
      <LiveRegions />
    </main>
  );
}

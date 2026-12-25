/** A screen about one assignment (form, settings, giving): opens it, and leads to the others. */
import type { ReactNode } from "react";
import { useStore } from "zustand";
import type { OpenAssignment } from "../../logic/assignments/open";
import { useStatus } from "../boards/status";
import { Go, Problem, Screen } from "../ui";
import { Problems } from "./Problems";
import { useAssignment, useAssignmentState } from "./useAssignment";
import { bothWhere } from "./words";

function Opened({
  open,
  heading,
  assignmentId,
  children,
}: {
  open: OpenAssignment;
  heading: string;
  assignmentId: string;
  children(open: OpenAssignment): ReactNode;
}) {
  const state = useAssignmentState(open);
  const board = useStatus(open.board);
  useStore(open.board.workspace.store, (s) => s.doc);
  const { clashes } = state.saved;
  const { unplaced, empty } = open.audit();
  const said = bothWhere(state, board);
  return (
    <Screen heading={heading} page={state.saved.mine.title}>
      <p role="status" className={said.warn ? "m-0 rounded-(--mc-radius) bg-warn-bg p-3" : "m-0 text-muted"}>
        {said.words}
      </p>
      <nav aria-label="Assignment" className="flex flex-wrap gap-(--mc-size-gap)">
        <Go to={{ name: "assignment", assignmentId }}>Board</Go>
        <Go to={{ name: "assignment-form", assignmentId }}>Form</Go>
        <Go to={{ name: "assignment-settings", assignmentId }}>Settings</Go>
        <Go to={{ name: "assignment-give", assignmentId }}>Give to a class</Go>
        <Go to={{ name: "assignments" }}>All assignments</Go>
      </nav>
      {clashes.length || unplaced.length || empty.length ? <Problems open={open} /> : null}
      {children(open)}
    </Screen>
  );
}

export function AssignmentScreen({
  userId,
  assignmentId,
  heading,
  children,
}: {
  userId: string;
  assignmentId: string;
  heading: string;
  children(open: OpenAssignment): ReactNode;
}) {
  const { open, failure, retry } = useAssignment(userId, assignmentId);
  if (!open)
    return (
      <Screen heading={failure ? "This assignment couldn't be opened" : null}>
        <Problem failure={failure} onRetry={retry} />
        {failure ? <Go to={{ name: "assignments" }}>All assignments</Go> : null}
      </Screen>
    );
  return (
    <Opened open={open} heading={heading} assignmentId={assignmentId}>
      {children}
    </Opened>
  );
}

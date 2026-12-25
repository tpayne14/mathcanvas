/** A teacher's list of assignments: make one, copy it, rename it, delete it. */
import { DEFAULT_SETTINGS } from "../../../../shared/questions";
import type { AssignmentListed } from "../../../../shared/replies";
import { failureOf, type Failure } from "../api";
import { contentOf, fill, removeFromDevice } from "../boards/library";
import { api } from "../endpoints";
import { toServer } from "./content";
import { kept, records, unsaved } from "./record";
import { save, takeIn, type Outcome } from "./save";
import { serverFor } from "./open";

export interface Listed {
  id: string;
  title: string;
  updatedAt: number | null;
  /** Changes here that the server doesn't have. */
  waiting: boolean;
}

export interface Assignments {
  assignments: Listed[];
  /** Why the list is only what is on this device. */
  failure: Failure | null;
}

export async function loadAssignments(userId: string): Promise<Assignments> {
  const here = new Map(kept(userId).map((saved) => [saved.id, saved]));
  let listed: AssignmentListed[] | null = null;
  let failure: Failure | null = null;
  try {
    listed = (await api.assignments(userId)).assignments;
  } catch (caught) {
    failure = failureOf(caught);
  }
  const waiting = (id: string) => {
    const saved = here.get(id);
    return Boolean(saved && unsaved(saved));
  };
  return {
    assignments: listed
      ? listed.map((a) => ({
          id: a.id,
          title: here.get(a.id)?.mine.title ?? a.title,
          updatedAt: a.updatedAt,
          waiting: waiting(a.id),
        }))
      : [...here.values()].map((saved) => ({
          id: saved.id,
          title: saved.mine.title,
          updatedAt: null,
          waiting: waiting(saved.id),
        })),
    failure,
  };
}

export async function newAssignment(userId: string, organizationId: string, title: string): Promise<string> {
  const made = await api.createAssignment(userId, {
    organizationId,
    title,
    settings: DEFAULT_SETTINGS,
    questions: [],
    keys: {},
  });
  return made.id;
}

/** What it is now, with anything on this device not yet saved. */
async function current(userId: string, assignmentId: string) {
  const record = records(userId, assignmentId);
  const server = serverFor(userId, assignmentId);
  takeIn(record, await server.fetch());
  return { record, server, saved: record.read()! };
}

export async function renameAssignment(userId: string, assignmentId: string, title: string): Promise<Outcome> {
  const { record, server, saved } = await current(userId, assignmentId);
  record.change({ kind: "title", was: saved.mine.title, now: title });
  return save(record, server);
}

/** A copy: its questions, keys, settings and board. */
export async function duplicateAssignment(userId: string, assignmentId: string): Promise<string> {
  const { saved } = await current(userId, assignmentId);
  const board = await contentOf(userId, saved.boardId);
  const content = toServer(saved.mine);
  const made = await api.createAssignment(userId, {
    ...content,
    title: `Copy of ${content.title}`.slice(0, 200),
    organizationId: saved.organizationId,
  });
  await fill(userId, made.boardId, board);
  return made.id;
}

/** The classes it was given to, to say before deleting. */
export async function givenTo(userId: string, assignmentId: string): Promise<number> {
  const { given } = await api.assignment(userId, assignmentId);
  return new Set(given.map((g) => g.classId)).size;
}

/** `withGiven` deletes what was given too, work and all; otherwise that stays with its classes. */
export async function deleteAssignment(userId: string, assignmentId: string, withGiven: boolean): Promise<void> {
  const boardId = records(userId, assignmentId).read()?.boardId ?? (await api.assignment(userId, assignmentId)).boardId;
  await api.deleteAssignment(userId, assignmentId, withGiven);
  records(userId, assignmentId).forget();
  await removeFromDevice(userId, boardId);
}

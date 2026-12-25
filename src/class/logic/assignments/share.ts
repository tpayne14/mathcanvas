/** Sharing a copy of an assignment by a link (docs/phase3-plan.md, step C11). */
import { api } from "../endpoints";
import { shareLink } from "../shareLink";

/** Whether a link to it works. The link itself can't be had again. */
export const isShared = async (userId: string, assignmentId: string): Promise<boolean> =>
  (await api.assignment(userId, assignmentId)).shared;

/** A new link, in place of any before it. */
export const makeShareLink = async (userId: string, assignmentId: string): Promise<string> =>
  shareLink((await api.share(userId, assignmentId)).token);

export const stopSharing = async (userId: string, assignmentId: string): Promise<void> => {
  await api.stopSharing(userId, assignmentId);
};

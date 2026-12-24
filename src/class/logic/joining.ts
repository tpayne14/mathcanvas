/** A teacher making cards and codes and letting students in. A secret is handed back once and kept nowhere. */
import type { CardKind } from "../../../shared/join";
import { failureOf, type Failure } from "./api";
import { cardLink } from "./cardLink";
import { api } from "./endpoints";
import { poll } from "./poll";

export interface PrintedCard {
  studentId: string;
  name: string;
  kind: CardKind;
  /** What the QR code says. */
  link: string;
}

export async function makeCard(classId: string, student: { id: string; name: string }, kind: CardKind) {
  const { secret } = await api.makeCard(classId, student.id, kind);
  return { studentId: student.id, name: student.name, kind, link: cardLink(secret, kind) } satisfies PrintedCard;
}

export async function makeClassCards(classId: string, kind: CardKind): Promise<PrintedCard[]> {
  const { cards } = await api.classCards(classId, kind);
  return cards.map(({ studentId, name, secret }) => ({ studentId, name, kind, link: cardLink(secret, kind) }));
}

export interface Asking {
  waiting: { id: string; name: string; studentId: string | null }[];
  /** The class's students, one of whom a person waiting may turn out to be. */
  students: { id: string; name: string }[];
}

/**
 * Who is waiting to join, asked every few seconds while the page can be seen, and less often while asking fails.
 * `look` asks again now. `stop` ends it.
 */
export function watchWaitingList(classId: string, show: (now: Asking) => void, failed: (failure: Failure) => void) {
  const look = async () => {
    try {
      const [{ waiting }, { students }] = await Promise.all([api.waiting(classId), api.students(classId)]);
      show({ waiting, students });
    } catch (caught) {
      failed(failureOf(caught));
      throw caught;
    }
  };
  const stop = poll(look, { every: 4000, atOnce: true });
  return { stop, look };
}

/** A code as it is read out and typed: in two halves. */
export const inHalves = (code: string) => `${code.slice(0, code.length / 2)} ${code.slice(code.length / 2)}`;

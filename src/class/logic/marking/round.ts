/** The students who were given the same work, in the order the grid has them: to go from one to the next while marking. */
import type { GivenDetail, GivenSummary } from "../../../../shared/replies";

export interface Beside {
  workId: string;
  name: string;
}

export interface Round {
  /** Which of them this one is, from 0. */
  at: number;
  all: Beside[];
}

export interface RoundSource {
  given(classId: string, quiet: true): Promise<{ given: GivenSummary[] }>;
  givenDetail(givenId: string, quiet: true): Promise<GivenDetail>;
}

/**
 * A piece of work says its title and not which given it is of, so the ones of its title are looked in, newest first.
 * Null where there is nobody else to go to. Asked quietly: marks typed and not saved stay on the page if it turns out
 * that the teacher has been signed out.
 */
export async function loadRound(
  source: RoundSource,
  classId: string,
  work: { id: string; title: string },
): Promise<Round | null> {
  const { given } = await source.given(classId, true);
  const same = given.filter((g) => g.title === work.title).sort((a, b) => b.givenAt - a.givenAt);
  for (const g of same) {
    const { students } = await source.givenDetail(g.id, true);
    const at = students.findIndex((s) => s.workId === work.id);
    if (at < 0) continue;
    return students.length > 1 ? { at, all: students.map(({ workId, name }) => ({ workId, name })) } : null;
  }
  return null;
}

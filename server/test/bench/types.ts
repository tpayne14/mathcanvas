/** The bench's made-up people, as the browser tests (e2e-class/) receive them. Types only. */
import type { Person } from "../provider";

export type Role = "teacher" | "admin" | "staff" | "aide" | "case" | "owner" | "invited" | "stranger" | "unverified";

export interface BenchPerson {
  role: Role;
  label: string;
  person: Person;
  /** Their id in the database, when they have an account already. */
  userId?: string;
}

export interface BenchSet {
  set: number;
  school: { id: string; name: string };
  people: Record<Role, BenchPerson>;
}

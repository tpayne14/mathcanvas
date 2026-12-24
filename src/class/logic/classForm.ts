/** A class's name and dates as typed, checked before sending (shared/classes.ts checks them again on arrival). */
import type { ClassBody, ClassDetails } from "../../../shared/classes";

export interface ClassForm {
  name: string;
  startsOn: string;
  endsOn: string;
}

export type FormProblem = "no-name" | "name-too-long" | "dates-backwards";

export const emptyForm: ClassForm = { name: "", startsOn: "", endsOn: "" };

export const formOf = (c: ClassBody): ClassForm => ({
  name: c.name,
  startsOn: c.startsOn ?? "",
  endsOn: c.endsOn ?? "",
});

export function checkForm(form: ClassForm): { details: ClassDetails } | { problem: FormProblem } {
  const name = form.name.trim();
  if (!name) return { problem: "no-name" };
  if (name.length > 200) return { problem: "name-too-long" };
  const startsOn = form.startsOn || null;
  const endsOn = form.endsOn || null;
  if (startsOn && endsOn && startsOn > endsOn) return { problem: "dates-backwards" };
  return { details: { name, startsOn, endsOn } };
}

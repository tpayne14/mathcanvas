/**
 * Why an account can't be deleted yet, after the server has refused: the classes with no other teacher, or the schools
 * with no other admin, so the screen can say what to do first. Logic only.
 */
import type { MeBody } from "../../../shared/auth";
import type { ClassBody } from "../../../shared/classes";
import { api } from "./endpoints";
import { inTurns } from "./goals/load";

export async function onlyTeacherOf(userId: string): Promise<ClassBody[]> {
  const { classes } = await api.classes();
  const mine = classes.filter((c) => c.role === "teacher" || c.role === "co-teacher");
  const alone = await inTurns(mine, async (c) => {
    const { staff } = await api.staff(c.id);
    return staff.some((s) => s.userId !== userId && s.role !== "aide") ? null : c;
  });
  return alone.filter((c) => c !== null);
}

export async function onlyAdminOf(me: MeBody): Promise<MeBody["organizations"]> {
  const admin = me.organizations.filter((o) => o.admin);
  const alone = await inTurns(admin, async (o) => {
    const { members } = await api.members(o.id);
    const others = members.filter((m) => m.userId !== me.user.id);
    // Their own space with nobody else in it goes with the account.
    if (others.some((m) => m.admin) || (o.kind === "individual" && !others.length)) return null;
    return o;
  });
  return alone.filter((o) => o !== null);
}

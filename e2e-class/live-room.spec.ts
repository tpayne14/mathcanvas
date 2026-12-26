// The class's room through the whole bench: sockets upgraded as the site passes them on, under its security policy.
// There are no live screens yet, so the bench's own page says what the app's live store holds.
import { NOTICE_VERSION } from "../shared/join";
import { api, expect, newPeople, schoolClass, signedIn, test } from "./helpers";

test("a teacher's pause reaches a student's page at once", async ({ page, browser, people }) => {
  await signedIn(page, people, "staff");
  const cls = await schoolClass(page, people, "Algebra 1", ["Juniper"]);
  const studentId = cls.students[0]!.id;
  const { code } = await api<{ code: string }>(page, "POST", `classes/${cls.id}/students/${studentId}/code`);

  const context = await browser.newContext({ baseURL: new URL(page.url()).origin });
  const student = await context.newPage();
  await newPeople(student, test.info());
  await student.goto("/join");
  await api(student, "POST", "join/code", { code, shared: false });
  await api(student, "POST", "student/notice", { version: NOTICE_VERSION });
  await student.goto(`/e2e-class/page/live.html?class=${cls.id}&as=${studentId}`);
  const theirs = student.getByRole("status");
  await expect(theirs).toHaveText("Connected as a student. Not paused.");

  const me = await api<{ user: { id: string } }>(page, "GET", "auth/me");
  await page.goto(`/e2e-class/page/live.html?class=${cls.id}&as=${me.user.id}`);
  await expect(page.getByRole("status")).toHaveText("Connected as staff. Not paused. Students here: 1.");

  await api(page, "POST", `classes/${cls.id}/live/pause`, { paused: true, words: "Eyes up, please." });
  await expect(theirs).toHaveText("Connected as a student. Paused: Eyes up, please.", { timeout: 2000 });
  await context.close();
});

/**
 * The small class panel over a teacher's own board (Phase 3, K1b): only for a signed-in teacher with a license; who is
 * stuck, pausing, and the way to the class page; and it covers no other control at the plan's sizes.
 */
import type { Page } from "@playwright/test";
import { findLayoutProblems } from "../scripts/check-overlap.mjs";
import {
  button,
  checkScreen,
  expect,
  heading,
  link,
  LONG_CLASS,
  LONG_NAME,
  LONGER_NAME,
  press,
  schoolClass,
  signedIn,
  signedInStudent,
  test,
} from "./helpers";

/** The server's answer, with a license at each organization or none (the licenses themselves are the server's). */
async function license(page: Page, live: boolean) {
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    const me = (await response.json()) as { organizations: object[] };
    me.organizations = me.organizations.map((o) => ({ ...o, license: { live, until: null } }));
    await route.fulfill({ response, json: me });
  });
}

const SETTINGS = (values: object) =>
  `localStorage.setItem("mathcanvas-settings", ${JSON.stringify(
    JSON.stringify({ state: { mode: "teacher", ...values }, version: 16 }),
  )})`;

async function openBoard(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Shapes" })).toBeEnabled({ timeout: 30_000 });
}

const panel = (page: Page) => page.getByRole("complementary", { name: "Class" });

test("the panel says who is stuck, pauses the screens and leads to the class page", async ({
  page,
  people,
  browser,
}, testInfo) => {
  await license(page, true);
  await signedIn(page, people, "staff");
  const cls = await schoolClass(page, people, LONG_CLASS, [LONG_NAME, LONGER_NAME]);
  const { student, context } = await signedInStudent(browser, page, people, cls.id, cls.students[0]!.id);
  await press(student, button(student, "I'm stuck"));
  await page.addInitScript(SETTINGS({}));
  await openBoard(page);

  const toggle = button(page, "Class");
  await expect(panel(page)).toHaveCount(0);
  await press(page, toggle);
  await expect(panel(page)).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(panel(page).getByRole("heading", { name: LONG_CLASS })).toBeVisible();
  await expect(panel(page).getByText("Stuck: 1")).toBeVisible();
  await expect(panel(page).getByText("Away: 1")).toBeVisible();
  await expect(panel(page).getByText(LONG_NAME)).toBeVisible();
  await checkScreen(page, testInfo, "class-panel");

  await press(page, panel(page).getByRole("button", { name: "Pause screens" }));
  await expect(panel(page).getByText("Screens are paused.")).toBeVisible();
  await expect(student.getByText("Your teacher has paused the class.").first()).toBeVisible();
  // One thing at a time: the button is ready again once the pause has been answered.
  await expect(panel(page).getByRole("button", { name: "Resume screens" })).not.toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await press(page, panel(page).getByRole("button", { name: "Resume screens" }));
  await expect(panel(page).getByText("Screens are paused.")).toHaveCount(0);

  // Esc closes it and gives the focus back to its button.
  await press(page, panel(page).getByRole("button", { name: "Pause screens" }), "Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(toggle).toBeFocused();

  // One panel at a time.
  await press(page, toggle);
  await press(page, button(page, "Board panel"));
  await expect(panel(page)).toHaveCount(0);
  await press(page, toggle);
  await expect(page.getByRole("complementary", { name: "Board" })).toHaveCount(0);

  await press(page, link(page, "Open class page"));
  await expect(heading(page, `${LONG_CLASS}: Live`)).toBeFocused();
  await context.close();
});

test("without a license the Class button leads to the page about the paid version", async ({ page, people }) => {
  await license(page, false);
  await signedIn(page, people, "staff");
  await page.addInitScript(SETTINGS({}));
  await openBoard(page);
  await press(page, button(page, "Class"));
  await expect(heading(page, "Classes are part of the paid version")).toBeFocused();
});

for (const [width, height] of [
  [360, 640],
  [768, 1024],
  [1024, 768],
  [1366, 768],
  [1366, 600],
] as const)
  test(`the panel covers no control at ${width}x${height}, at every text and button size`, async ({ page, people }) => {
    test.slow();
    await license(page, true);
    await signedIn(page, people, "staff");
    await schoolClass(page, people, LONG_CLASS, [LONG_NAME, LONGER_NAME]);
    await page.setViewportSize({ width, height });
    for (const textScale of [1, 1.5, 2])
      for (const buttonSize of ["compact", "accessible", "largest"]) {
        await page.goto("/class");
        await page.evaluate(SETTINGS({ textScale, buttonSize }));
        await openBoard(page);
        const toggle = button(page, "Class");
        if (await toggle.isVisible()) await toggle.click();
        else {
          // A portrait phone has the Class button in Settings.
          await button(page, "Settings").click();
          await page.getByRole("group", { name: "Panels" }).getByRole("button", { name: "Class" }).click();
        }
        await expect(panel(page).getByRole("button", { name: "Pause screens" })).toBeAttached();
        await expect
          .poll(() => findLayoutProblems(page), { message: `text ${textScale * 100}%, ${buttonSize}` })
          .toEqual([]);
      }
  });

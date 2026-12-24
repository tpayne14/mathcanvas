// Signing in and out (handoff step F1): every refusal explained, by keyboard, under the site's real security policy.
import { button, checkScreen, expect, heading, link, newPeople, press, signedIn, signIn, test } from "./helpers";

test("a teacher signs in from the board's menu, and signs out", async ({ page, people }, testInfo) => {
  await page.goto("/");
  await expect(button(page, "Shapes")).toBeEnabled({ timeout: 30_000 });
  const apiCalls: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/api")) apiCalls.push(pathname);
  });
  await press(page, button(page, "Menu"));
  await expect(page.getByTestId("main-menu").getByRole("button", { name: "Classes" })).toBeVisible();
  expect(apiCalls).toEqual([]);
  await press(page, page.getByTestId("main-menu").getByRole("button", { name: "Classes" }));
  await expect(heading(page, "Sign in to MathCanvas classes")).toBeFocused();
  await expect(page).toHaveURL(/\/class$/);
  await expect(page).toHaveTitle("Sign in to MathCanvas classes · MathCanvas");
  await checkScreen(page, testInfo, "sign-in");

  await press(page, link(page, "Sign in with Google"));
  await press(page, link(page, `Sign in as ${people.people.teacher.person.name}`));
  await expect(heading(page, "Your classes")).toBeFocused();
  // The __Host- cookie holds over http on this computer: no script can read it, and no other site sends it.
  const cookie = (await page.context().cookies()).find((c) => c.name === "__Host-mathcanvas-session");
  expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "Strict", path: "/" });
  await page.reload();
  await expect(heading(page, "Your classes")).toBeFocused();

  await press(page, button(page, "Your account"));
  await expect(page.getByRole("dialog", { name: "Your account" })).toContainText(people.people.teacher.person.email!);
  await checkScreen(page, testInfo, "account");
  await press(page, button(page, "Sign out"));
  await expect(heading(page, "Sign in to MathCanvas classes")).toBeFocused();
  await page.reload();
  await expect(heading(page, "Sign in to MathCanvas classes")).toBeVisible();
});

test("an invited teacher makes an account", async ({ page, people }) => {
  await signIn(page, people.people.invited);
  await expect(page.getByText("No classes yet.")).toBeVisible();
});

const REFUSALS = [
  { role: "stranger", says: "That address hasn't been invited yet." },
  { role: "unverified", says: "email address isn't verified" },
  { role: null, says: "Signing in was stopped." },
] as const;

for (const { role, says } of REFUSALS) {
  test(`a sign-in that doesn't happen is explained: ${role ?? "refused"}`, async ({ page, people }, testInfo) => {
    await page.goto("/class");
    await press(page, link(page, "Sign in with Google"));
    await press(page, link(page, role ? `Sign in as ${people.people[role].person.name}` : "Don't sign in"));
    await expect(page.getByRole("alert")).toContainText(says);
    // Read once, then gone from the address.
    await expect(page).toHaveURL(/\/class$/);
    await checkScreen(page, testInfo, "refused");
    await page.reload();
    await expect(heading(page, "Sign in to MathCanvas classes")).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
  });
}

test("a sign-in that didn't finish is explained", async ({ page }) => {
  await page.goto("/class?sign-in=failed");
  await expect(page.getByRole("alert")).toContainText("Signing in didn't finish.");
});

test("signing out everywhere ends the other browser's sign-in, which says so", async ({
  page,
  people,
  browser,
}, testInfo) => {
  await signedIn(page, people, "teacher");
  const context = await browser.newContext({
    baseURL: new URL(page.url()).origin,
    extraHTTPHeaders: { "x-bench-set": String(people.set) },
  });
  const other = await context.newPage();
  await signIn(other, people.people.teacher);
  await press(page, button(page, "Your account"));
  await press(page, button(page, "Sign out everywhere"));
  await expect(heading(page, "Sign in to MathCanvas classes")).toBeFocused();

  await other.getByRole("link", { name: "New class" }).click();
  await other.getByLabel("Class name").fill("Algebra 1");
  await other.getByRole("button", { name: "Make the class" }).click();
  await expect(heading(other, "Sign in to MathCanvas classes")).toBeVisible();
  await expect(other.getByRole("note")).toContainText("You've been signed out.");
  await checkScreen(other, testInfo, "signed-out");
  await context.close();
});

test("with no internet, it says so and lets them try again", async ({ page, people }, testInfo) => {
  await signedIn(page, people, "teacher");
  await page.route("**/api/**", (route) => route.abort("internetdisconnected"));
  await press(page, link(page, "New class"));
  await press(page, link(page, "Classes"));
  await expect(page.getByRole("alert")).toContainText("no internet connection");
  await checkScreen(page, testInfo, "offline");
  await page.unroute("**/api/**");
  await press(page, button(page, "Try again"));
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByText("No classes yet.")).toBeVisible();
});

test.describe("with no server behind the site", () => {
  for (const how of ["not found", "the site's own page"]) {
    test(`says classes aren't here, and links to the board (${how})`, async ({ page }, testInfo) => {
      if (how === "not found") await page.context().setExtraHTTPHeaders({ "x-bench-no-server": "1" });
      else {
        await page.route("**/api/**", (route) =>
          route.fulfill({ contentType: "text/html", body: "<!doctype html><title>x</title>" }),
        );
      }
      for (const path of ["/class", "/class/abc/people", "/join"]) {
        await page.goto(path);
        await expect(heading(page, "Classes aren't available here yet")).toBeFocused();
      }
      await checkScreen(page, testInfo, "unavailable");
      await press(page, page.getByRole("main").getByRole("link", { name: "Back to the board" }));
      await expect(button(page, "Shapes")).toBeEnabled({ timeout: 30_000 });
    });
  }
});

test("the joining address says it isn't ready", async ({ page }, testInfo) => {
  await newPeople(page, testInfo);
  await page.goto("/join");
  await expect(heading(page, "Joining a class isn't ready yet")).toBeFocused();
  await checkScreen(page, testInfo, "join");
});

test("the board's settings hold in the class area, and the other way round", async ({ page, people }, testInfo) => {
  await signedIn(page, people, "teacher");
  await press(page, button(page, "Display settings"));
  await checkScreen(page, testInfo, "display-settings");
  // A choice of several is one tab stop, moved in with the arrows.
  await press(page, page.getByRole("radio", { name: "System" }), "ArrowRight");
  await page.keyboard.press("ArrowRight");
  await press(page, button(page, "Bigger text"));
  await press(page, page.getByRole("radio", { name: "Compact" }), "ArrowRight");
  await page.keyboard.press("ArrowRight");
  await press(page, page.getByRole("radio", { name: "Atkinson Hyperlegible" }), "ArrowRight");
  await page.keyboard.press("Escape");
  await expect(button(page, "Display settings")).toBeFocused();
  const applied = () =>
    page.locator("html").evaluate((el) => ({
      ...(el as HTMLElement).dataset,
      scale: (el as HTMLElement).style.getPropertyValue("--mc-text-scale"),
    }));
  const chosen = { theme: "dark", targets: "largest", font: "opendyslexic", scale: "1.25" };
  expect(await applied()).toMatchObject(chosen);
  await press(page, link(page, "Back to the board"));
  await expect(button(page, "Shapes")).toBeEnabled({ timeout: 30_000 });
  expect(await applied()).toMatchObject(chosen);
});

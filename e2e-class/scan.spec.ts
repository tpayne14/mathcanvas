// Scanning a card with the camera (handoff step F2): only after a tap, only on the joining page, and the camera is off
// again after success, cancelling, leaving and hiding the page.
import type { Page, TestInfo } from "@playwright/test";
import { browserWithCamera, writeVideo } from "./camera";
import {
  api,
  button,
  checkScreen,
  confirmNotice,
  expect,
  heading,
  LONGER_NAME,
  newCard,
  press,
  schoolClass,
  signedIn,
  test,
} from "./helpers";
import type { BenchSet } from "../server/test/bench/types";

/** Keeps hold of every camera stream the page gets, to see whether its tracks are stopped. */
async function watchCamera(page: Page) {
  await page.addInitScript(() => {
    const streams: MediaStream[] = [];
    const asked = { count: 0 };
    Object.assign(window, { __streams: streams, __asked: asked });
    const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      asked.count++;
      const stream = await get(constraints);
      streams.push(stream);
      return stream;
    };
  });
}

const camera = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __streams: MediaStream[]; __asked: { count: number } };
    return { asked: w.__asked.count, tracks: w.__streams.flatMap((s) => s.getTracks().map((t) => t.readyState)) };
  });

async function student(
  page: Page,
  people: BenchSet,
  testInfo: TestInfo,
  shows: (secret: string) => string | null,
  kind: "own" | "shared" = "shared",
) {
  await signedIn(page, people, "staff");
  const made = await schoolClass(page, people, "Algebra 1", [LONGER_NAME]);
  const secret = await newCard(page, made.id, made.students[0]!.id, kind);
  const file = testInfo.outputPath("camera.y4m");
  await writeVideo(file, shows(secret));
  const origin = new URL(page.url()).origin;
  const phone = await browserWithCamera(file, {
    baseURL: origin,
    extraHTTPHeaders: { "x-bench-address": `10.77.${people.set}.1` },
  });
  await watchCamera(phone.page);
  await phone.page.goto("/join");
  await expect(heading(phone.page, "Join your class")).toBeFocused();
  return { ...phone, origin, secret };
}

test("a card is read by the camera, which is then off", async ({ page, people }, testInfo) => {
  const origin = new URL((await page.goto("/class"), page.url())).origin;
  const phone = await student(page, people, testInfo, (secret) => `${origin}/join#s.${secret}`);
  // Not asked for until the student says so.
  await phone.page.waitForLoadState("networkidle");
  expect(await camera(phone.page)).toEqual({ asked: 0, tracks: [] });
  const sent: string[] = [];
  phone.page.on("request", (request) => sent.push(request.url()));
  await press(phone.page, button(phone.page, "Scan my card"));
  await confirmNotice(phone.page);
  await expect(heading(phone.page, `Hello, ${LONGER_NAME}`)).toBeFocused();
  expect(await camera(phone.page)).toEqual({ asked: 1, tracks: ["ended"] });
  // The secret went in one request's body, and no picture anywhere.
  expect(
    sent.filter((url) => url.includes(phone.secret) || url.startsWith("data:") || url.startsWith("blob:")),
  ).toEqual([]);
  await phone.close();
});

test("another code is not followed, and cancel, leaving and hiding stop the camera", async ({
  page,
  people,
}, testInfo) => {
  // A code that points elsewhere, shaped like a card.
  const phone = await student(page, people, testInfo, (secret) => `https://example.test/join#s.${secret}`);
  const scan = () => press(phone.page, button(phone.page, "Scan my card"));
  const video = phone.page.getByLabel("What the camera sees");
  await scan();
  await expect(video).toBeVisible();
  await expect(phone.page.getByRole("main").getByText("That isn't a MathCanvas card.")).toBeVisible();
  await expect(phone.page).toHaveURL(`${phone.origin}/join`);
  await checkScreen(phone.page, testInfo, "scanner");
  await press(phone.page, button(phone.page, "Stop scanning"));
  expect(await camera(phone.page)).toEqual({ asked: 1, tracks: ["ended"] });

  await scan();
  await expect(video).toBeVisible();
  await expect.poll(async () => (await camera(phone.page)).tracks).toEqual(["ended", "live"]);
  await phone.page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(phone.page.getByRole("main").getByText("The camera is off.")).toBeVisible();
  expect((await camera(phone.page)).tracks).toEqual(["ended", "ended"]);
  await phone.page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
  });
  await press(phone.page, button(phone.page, "Try the camera again"));
  await expect.poll(async () => (await camera(phone.page)).tracks).toEqual(["ended", "ended", "live"]);

  // Leaving the screen for another way of joining: a class code.
  await phone.page.getByLabel("Class code", { exact: true }).fill("222222");
  await phone.page.getByLabel("Your first name and last initial").fill("Sam T.");
  await press(phone.page, button(phone.page, "Stop scanning"));
  expect((await camera(phone.page)).tracks).toEqual(["ended", "ended", "ended"]);
  await phone.close();
});

test("signing in another way while the camera is on stops it", async ({ page, people }, testInfo) => {
  const phone = await student(page, people, testInfo, () => null);
  const secret = phone.secret;
  await press(phone.page, button(phone.page, "Scan my card"));
  await expect.poll(async () => (await camera(phone.page)).tracks).toEqual(["live"]);
  // The card's link opened in the same tab, and used.
  await phone.page.evaluate((hash) => (window.location.hash = hash), `s.${secret}`);
  await press(phone.page, button(phone.page, "Sign in with this card"));
  await expect(heading(phone.page, "Before you start")).toBeFocused();
  expect((await camera(phone.page)).tracks).toEqual(["ended"]);
  await phone.close();
});

for (const [answer, shared] of [
  ["Yes, it's my own", false],
  ["No, it's shared", true],
] as const) {
  test(`a scanned own-device card asks first: ${answer}`, async ({ page, people }, testInfo) => {
    const origin = new URL((await page.goto("/class"), page.url())).origin;
    const phone = await student(page, people, testInfo, (secret) => `${origin}/join#o.${secret}`, "own");
    await press(phone.page, button(phone.page, "Scan my card"));
    await expect(phone.page.getByText("Is this your own device?")).toBeFocused();
    // Nothing is sent until the answer, and the camera is already off.
    expect(await camera(phone.page)).toEqual({ asked: 1, tracks: ["ended"] });
    expect((await phone.page.request.get("/api/student/me")).status()).toBe(401);
    await checkScreen(phone.page, testInfo, "whose-device");
    await press(phone.page, button(phone.page, answer));
    await confirmNotice(phone.page);
    expect(await api(phone.page, "GET", "student/me")).toMatchObject({ sharedDevice: shared });
    await phone.close();
  });
}

const PROBLEMS = [
  { error: "NotAllowedError", says: "The camera isn't allowed." },
  { error: "NotFoundError", says: "There's no camera here." },
  { error: "NotReadableError", says: "Another program is using the camera." },
];

for (const { error, says } of PROBLEMS) {
  test(`a camera that can't be used is explained, with the codes there instead (${error})`, async ({
    page,
    people,
  }, testInfo) => {
    await signedIn(page, people, "staff");
    await page.context().clearCookies();
    await page.addInitScript((name) => {
      navigator.mediaDevices.getUserMedia = async () => {
        throw new DOMException("no", name);
      };
    }, error);
    await page.goto("/join");
    await press(page, button(page, "Scan my card"));
    await expect(page.getByRole("alert")).toContainText(says);
    await expect(page.getByLabel("Your personal code")).toBeVisible();
    await checkScreen(page, testInfo, "camera-problem");
  });
}

test("the camera is allowed on the joining page and nowhere else", async ({ page }, testInfo) => {
  const file = testInfo.outputPath("camera.y4m");
  await writeVideo(file, null);
  await page.goto("/join");
  const phone = await browserWithCamera(file, { baseURL: new URL(page.url()).origin });
  const tryCamera = () =>
    phone.page.evaluate(async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        stream.getTracks().forEach((t) => t.stop());
        return "allowed";
      } catch (error) {
        return (error as Error).name;
      }
    });
  for (const path of ["/", "/class"]) {
    await phone.page.goto(path);
    expect(await tryCamera(), path).toBe("NotAllowedError");
  }
  await phone.page.goto("/join");
  expect(await tryCamera()).toBe("allowed");
  await phone.close();
});

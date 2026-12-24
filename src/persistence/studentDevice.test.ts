import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useSettings } from "../settings/settings";
import {
  noteStudent,
  settingsNow,
  SHARED_LASTS,
  studentRecord,
  studentStorageName,
  UNSENT,
  watchStudentDevice,
  wipeStudent,
} from "./studentDevice";

const settle = () => new Promise((done) => setTimeout(done, 0));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  useSettings.getState().reset();
});
afterEach(() => localStorage.clear());

const leave = (id: string) => {
  localStorage.setItem(studentStorageName(id, "work"), "theirs");
  sessionStorage.setItem(studentStorageName(id, "draft"), "theirs");
  localStorage.setItem(studentStorageName(id, `${UNSENT}-1`), "not sent");
  localStorage.setItem("mathcanvas-something-else", "stays");
};
const theme = () => useSettings.getState().theme;

describe("a student's things on a device", () => {
  it("go when they are cleared, except what isn't sent yet, and nobody else's go", async () => {
    await noteStudent("a", true, null);
    leave("a");
    leave("ab");
    await wipeStudent(studentRecord()!);
    expect(studentRecord()).toBeNull();
    expect(localStorage.getItem(studentStorageName("a", "work"))).toBeNull();
    expect(sessionStorage.getItem(studentStorageName("a", "draft"))).toBeNull();
    expect(localStorage.getItem(studentStorageName("a", `${UNSENT}-1`))).toBe("not sent");
    expect(localStorage.getItem(studentStorageName("ab", "work"))).toBe("theirs");
    expect(localStorage.getItem("mathcanvas-something-else")).toBe("stays");
  });

  it("puts a shared device's settings back, however many students came after one another", async () => {
    useSettings.getState().update({ theme: "high-contrast" });
    const device = settingsNow();
    await noteStudent("a", true, device);
    useSettings.getState().update({ theme: "dark" });
    // The next signs in over them, on a page that was loaded while they were signed in.
    await noteStudent("b", true, null);
    expect(theme()).toBe("high-contrast");
    useSettings.getState().update({ theme: "light" });
    await wipeStudent(studentRecord()!);
    expect(theme()).toBe("high-contrast");
  });

  it("leaves the settings of one's own device", async () => {
    await noteStudent("a", false, settingsNow());
    useSettings.getState().update({ theme: "dark" });
    await wipeStudent(studentRecord()!);
    expect(theme()).toBe("dark");
  });

  it("keeps a shared sign-in's end as first noted, and clears it once that has passed", async () => {
    await noteStudent("a", true, null, 1000);
    await noteStudent("a", true, null, 5000);
    expect(studentRecord()!.until).toBe(1000 + SHARED_LASTS);
    leave("a");
    watchStudentDevice(SHARED_LASTS);
    expect(studentRecord()).not.toBeNull();
    watchStudentDevice(1000 + SHARED_LASTS);
    await settle();
    expect(studentRecord()).toBeNull();
    expect(localStorage.getItem(studentStorageName("a", "work"))).toBeNull();
  });
});

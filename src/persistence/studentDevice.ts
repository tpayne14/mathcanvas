/**
 * What a student leaves on a device, and clearing it (docs/pm/phase3-handoff.md, step F2). Not part of the class
 * area: every page runs `watchStudentDevice`, so a shared device is cleared even if the next person opens the board.
 * The board's own saved work is never touched.
 *
 * Whatever is kept for a student goes under `studentStorageName(their id, …)`: localStorage and sessionStorage keys,
 * IndexedDB databases and caches alike. Signing out removes all of it. The one exception is work not sent yet (step
 * F3), kept under `studentStorageName(id, UNSENT + …)`: it stays, and is only ever opened by that same student.
 */
import { DEFAULT_SETTINGS, useSettings } from "../settings/settings";

const PREFIX = "mathcanvas-student:";
/** Which student's things are on this device. */
const RECORD = "mathcanvas-student-on-device";
const CHANNEL = "mathcanvas-student";
const SETTINGS_KEY = "mathcanvas-settings";
export const UNSENT = "unsent";

export const studentStorageName = (studentId: string, name: string) => `${PREFIX}${studentId}:${name}`;

export interface StudentRecord {
  id: string;
  shared: boolean;
  /** When a shared device's sign-in runs out (the server's 8 hours, by this device's clock). Null: its own. */
  until: number | null;
  /** The settings as they were before this student, to put back on a shared device. Null: there were none. */
  settingsBefore: string | null;
}

/** The server ends a shared device's session after this (server/src/sessions.ts). */
export const SHARED_LASTS = 8 * 60 * 60 * 1000;

export function studentRecord(): StudentRecord | null {
  try {
    const found = JSON.parse(localStorage.getItem(RECORD) ?? "null") as Partial<StudentRecord> | null;
    return found && typeof found.id === "string"
      ? {
          id: found.id,
          shared: found.shared !== false,
          until: typeof found.until === "number" ? found.until : null,
          settingsBefore: typeof found.settingsBefore === "string" ? found.settingsBefore : null,
        }
      : null;
  } catch {
    return null;
  }
}

/** The settings as saved now, to hold on to before a student changes any. */
export const settingsNow = () => localStorage.getItem(SETTINGS_KEY);

/**
 * A student is signed in here. Someone else's things are cleared first. Called again for the same student, what was
 * noted the first time stands.
 */
export async function noteStudent(id: string, shared: boolean, settingsBefore: string | null, now = Date.now()) {
  const was = studentRecord();
  const same = was?.id === id ? was : null;
  let before = same ? same.settingsBefore : settingsBefore;
  if (was && !same) {
    await wipeStudent(was);
    // What is here now is what the device had before the first of them.
    before = settingsNow();
  }
  const record: StudentRecord = {
    id,
    shared,
    until: shared ? (same?.until ?? now + SHARED_LASTS) : null,
    settingsBefore: before,
  };
  localStorage.setItem(RECORD, JSON.stringify(record));
}

const mine = (id: string) => (name: string) =>
  name.startsWith(studentStorageName(id, "")) && !name.startsWith(studentStorageName(id, UNSENT));

function clearKeys(storage: Storage, gone: (key: string) => boolean) {
  for (const key of Object.keys(storage)) if (gone(key)) storage.removeItem(key);
}

async function clearDatabases(gone: (name: string) => boolean) {
  const found = (await indexedDB.databases?.()) ?? [];
  await Promise.all(
    found.map(({ name }) =>
      name && gone(name)
        ? new Promise<void>((done) => {
            const request = indexedDB.deleteDatabase(name);
            // Blocked by another tab: it is deleted once that tab closes or reloads, as it is told to.
            request.onsuccess = request.onerror = request.onblocked = () => done();
          })
        : null,
    ),
  );
}

async function clearCaches(gone: (name: string) => boolean) {
  if (typeof caches === "undefined") return;
  const names = await caches.keys();
  await Promise.all(names.filter(gone).map((name) => caches.delete(name)));
}

/** Puts back the settings this device had, on a shared one. */
function restoreSettings(before: string | null) {
  if (before === null) {
    useSettings.setState({ ...DEFAULT_SETTINGS });
    localStorage.removeItem(SETTINGS_KEY);
    return;
  }
  localStorage.setItem(SETTINGS_KEY, before);
  void useSettings.persist.rehydrate();
}

/** Clears everything of this student's from the device, and tells the other tabs. */
export async function wipeStudent(record: StudentRecord): Promise<void> {
  const gone = mine(record.id);
  localStorage.removeItem(RECORD);
  clearKeys(localStorage, gone);
  clearKeys(sessionStorage, gone);
  if (record.shared) restoreSettings(record.settingsBefore);
  await Promise.all([clearDatabases(gone), clearCaches(gone)]);
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage("wiped");
    channel.close();
  }
}

/** Calls back when a student's things were cleared in another tab. */
export function onWiped(listener: () => void): () => void {
  if (typeof BroadcastChannel === "undefined") return () => {};
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = listener;
  return () => channel.close();
}

/** Run by every page as it opens. */
export function watchStudentDevice(now = Date.now()): void {
  const record = studentRecord();
  if (record?.until != null && record.until <= now) void wipeStudent(record);
  // Settings held in memory would otherwise be written back over the ones put back.
  onWiped(() => void useSettings.persist.rehydrate());
}

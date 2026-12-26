/**
 * The class's room on the test bench only (scripts/dev-class.mjs), until it has screens: what the app's own live store
 * (src/class/logic/live) holds, in words. Sign in first, then `?class=<id>&as=<your own id>`.
 */
import { openLive, type LiveStore } from "../../src/class/logic/live/live";

const query = new URLSearchParams(window.location.search);
const line = document.getElementById("room")!;

function words({ connected, room }: LiveStore): string {
  if (!connected || !room) return "Not connected.";
  const paused = room.paused ? `Paused: ${room.words}` : "Not paused.";
  if (room.role === "student") return `Connected as a student. ${paused}`;
  return `Connected as staff. ${paused} Students here: ${room.students.filter((s) => s.here).length}.`;
}

const { store } = openLive({ classId: query.get("class")!, as: query.get("as")! });
store.subscribe((state) => {
  line.textContent = words(state);
  // For tests to read what there are no screens for yet (which question is asked).
  document.body.dataset.room = JSON.stringify(state.room);
});

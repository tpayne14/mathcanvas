/** A board's room, always in the `us` jurisdiction (which can't be changed once a room exists). */
import type { BoardRoom } from "./boardRoom";
import type { Env } from "./env";

export function roomFor(env: Pick<Env, "ROOMS">, boardId: string): DurableObjectStub<BoardRoom> {
  let rooms: DurableObjectNamespace<BoardRoom>;
  try {
    rooms = env.ROOMS.jurisdiction("us");
  } catch (error) {
    // Only the local runtime (workerd on a computer, and the tests) says this. Anywhere else, it fails.
    if (!(error instanceof Error && error.message.includes("not implemented in workerd"))) throw error;
    rooms = env.ROOMS;
  }
  return rooms.get(rooms.idFromName(boardId));
}

/** A board's room and a class's room, always in the `us` jurisdiction (which can't be changed once a room exists). */
import type { BoardRoom } from "./boardRoom";
import type { ClassRoom } from "./classRoom";
import type { Env } from "./env";

/** The request header in which the Worker says who is connecting. A client's headers never reach a room. */
export const WHO_HEADER = "x-live-who";

export interface Who {
  role: "staff" | "student";
  id: string;
}

/** `Stub` is spelled out by the two callers: the generic form is too deep for the compiler. */
function named<Room extends Rpc.DurableObjectBranded | undefined>(all: DurableObjectNamespace<Room>, name: string) {
  let rooms: DurableObjectNamespace<Room>;
  try {
    rooms = all.jurisdiction("us");
  } catch (error) {
    // Only the local runtime (workerd on a computer, and the tests) says this. Anywhere else, it fails.
    if (!(error instanceof Error && error.message.includes("not implemented in workerd"))) throw error;
    rooms = all;
  }
  return rooms.get(rooms.idFromName(name));
}

export function roomFor(env: Pick<Env, "ROOMS">, boardId: string): DurableObjectStub<BoardRoom> {
  return named<BoardRoom>(env.ROOMS, boardId);
}

export function classRoomFor(env: Pick<Env, "CLASS_ROOMS">, classId: string): DurableObjectStub<ClassRoom> {
  return named<ClassRoom>(env.CLASS_ROOMS, classId);
}

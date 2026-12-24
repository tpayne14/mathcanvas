// The property of step F3 against the stand-in server; server/test/sync.test.ts runs it against the real Worker.
import { describe, it } from "vitest";
import { FakeServer } from "./fake";
import { holdsThroughAnything } from "./harness";

describe("the queue, through anything", () => {
  it("ends with the same board on both devices and the server, with nothing called kept missing", async () => {
    await holdsThroughAnything(async () => {
      const server = new FakeServer("tess");
      return {
        board: "board-0001",
        transport: (owner) => {
          const mine = server.transport("tess");
          const other = server.transport("cole");
          return {
            send: (change) => (owner() ? mine : other).send(change),
            pull: (after) => (owner() ? mine : other).pull(after),
          };
        },
        setFull: async (on) => void (server.full = on),
        doc: async () => server.doc(),
        keptForAnyoneElse: async () => server.asked.filter((r) => r.as !== "tess").length,
      };
    }, 150);
  }, 120_000);
});

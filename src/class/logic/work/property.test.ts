// The property of step Q3a: whatever happens to the network and the page, once the network is good and the outbox is
// flushed, the server holds every entry exactly once, the hand-in has arrived, and nothing is left on the device.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createAnswers, type Answers } from "./answers";
import { FakeWork, memoryStorage, type Trouble } from "./fakeWork";

const QUESTIONS = ["question-one-1234", "question-two-1234", "question-three-123"];

const step = fc.oneof(
  { weight: 8, arbitrary: fc.record({ what: fc.constant("add" as const), q: fc.nat(2), check: fc.boolean() }) },
  { weight: 2, arbitrary: fc.record({ what: fc.constant("handIn" as const) }) },
  { weight: 6, arbitrary: fc.record({ what: fc.constant("flush" as const) }) },
  {
    weight: 4,
    arbitrary: fc.record({
      what: fc.constant("trouble" as const),
      // What the next request meets: nothing, the request lost, the reply lost, a server fault or a rate limit.
      kind: fc.constantFrom<Trouble>("lost", "reply-lost", "internal", "rate_limited", "reply-lost"),
      times: fc.integer({ min: 1, max: 3 }),
    }),
  },
  { weight: 2, arbitrary: fc.record({ what: fc.constant("restart" as const) }) },
  // A send that is made twice at once (two tabs, or a page that wakes up twice).
  { weight: 2, arbitrary: fc.record({ what: fc.constant("twice" as const) }) },
  { weight: 1, arbitrary: fc.record({ what: fc.constant("signedOut" as const) }) },
);

describe("the answers' outbox, through anything", () => {
  it("ends with the server holding every entry once, the hand-in received and the outbox empty", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(step, { minLength: 3, maxLength: 60 }), async (steps) => {
        const server = new FakeWork();
        const storage = memoryStorage();
        let tick = 1_000_000;
        let ids = 0;
        const made: string[] = [];
        let wantedHandIn = false;
        const open = (): Answers =>
          createAnswers({
            studentId: "stu-1",
            workId: "work-1",
            send: server.senders,
            storage,
            auto: false,
            // The clock goes back now and then: nothing may depend on it going forward.
            now: () => (tick += ids % 7 === 0 ? -3 : 11),
            makeId: () => `e-${String(++ids).padStart(8, "0")}`,
          });
        let outbox = open();
        for (const s of steps) {
          switch (s.what) {
            case "add":
              made.push(outbox.add(QUESTIONS[s.q]!, { text: String(made.length) }, s.check).id);
              break;
            case "handIn":
              wantedHandIn = true;
              outbox.handIn(1);
              break;
            case "flush":
              await outbox.flush();
              break;
            case "trouble":
              server.trouble.push(...Array.from({ length: s.times }, () => s.kind));
              break;
            case "restart":
              outbox.close();
              outbox = open();
              break;
            case "twice":
              await Promise.all([outbox.flush(), outbox.flush()]);
              break;
            case "signedOut":
              server.trouble.push("signed_out");
              await outbox.flush();
              break;
          }
          // Between any two steps, whatever the server hasn't got is on the device.
          const waiting = new Set(outbox.unconfirmed().map((e) => e.id));
          for (const id of made) expect(server.entries.has(id) || waiting.has(id)).toBe(true);
        }
        // A good network, and a page that starts again.
        server.trouble = [];
        outbox.close();
        outbox = open();
        expect(await outbox.flush()).toBe("sent");
        expect([...server.entries.keys()].sort()).toEqual([...made].sort());
        expect(server.handIns.size).toBe(wantedHandIn ? 1 : 0);
        expect(outbox.pending()).toEqual({ entries: 0, handIn: false, refused: 0 });
        // Each entry was kept once, though some were sent several times.
        expect(new Set(server.log.flatMap((r) => r.ids)).size).toBe(made.length);
        // The order one device made them in survives into the server's.
        const ns = [...server.entries.values()].sort((a, b) => a.n - b.n).map((e) => e.id);
        expect(ns).toEqual(made);
      }),
      { numRuns: 150 },
    );
  }, 60_000);
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cameraProblem } from "./camera";
import { cardLink, cardFromScan, takeCardFromAddress } from "./cardLink";
import { api } from "./endpoints";
import { inHalves, watchWaitingList } from "./joining";
import { poll } from "./poll";
import { qrPath, qrReader, qrSquares } from "./qr";

const SITE = "https://math.example.test";
const SECRET = "abcDEF123_-abcDEF123_-abcDEF123_-abcDEF123_";

describe("what a card's code says", () => {
  it("is this site's joining page with the kind's mark and the secret after the #", () => {
    expect(cardLink(SECRET, "own", SITE)).toBe(`${SITE}/join#o.${SECRET}`);
    expect(cardFromScan(cardLink(SECRET, "own", SITE), SITE)).toEqual({ secret: SECRET, own: true });
    expect(cardFromScan(cardLink(SECRET, "shared", SITE), SITE)).toEqual({ secret: SECRET, own: false });
  });

  it("is ignored when it says anything else", () => {
    for (const said of [
      `https://evil.example.test/join#o.${SECRET}`,
      `${SITE}.evil.example.test/join#o.${SECRET}`,
      `${SITE}/class#o.${SECRET}`,
      `${SITE}/join?x#o.${SECRET}`,
      `${SITE}/join#o.${SECRET}x`,
      `${SITE}/join#o.${SECRET.slice(1)}`,
      `${SITE}/join#${SECRET}`,
      `${SITE}/join#x.${SECRET}`,
      SECRET,
      "javascript:alert(1)",
    ]) {
      expect(cardFromScan(said, SITE), said).toBeNull();
    }
  });

  it("is taken out of the address as it is read", () => {
    window.history.replaceState(null, "", `/join#o.${SECRET}`);
    expect(takeCardFromAddress()).toEqual({ kind: "card", card: { secret: SECRET, own: true } });
    expect(window.location.href).not.toContain(SECRET);
    expect(takeCardFromAddress()).toEqual({ kind: "none" });
    window.history.replaceState(null, "", "/join#junk");
    expect(takeCardFromAddress()).toEqual({ kind: "unreadable" });
    expect(window.location.hash).toBe("");
  });

  it("is read back from the picture made of it", async () => {
    const squares = await qrSquares(cardLink(SECRET, "shared", SITE));
    const scale = 6;
    const side = squares.length * scale;
    const data = new Uint8ClampedArray(side * side * 4).fill(255);
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++) {
        if (squares[Math.floor(y / scale)]![Math.floor(x / scale)])
          data.fill(0, (y * side + x) * 4, (y * side + x) * 4 + 3);
      }
    }
    const read = await qrReader();
    expect(read({ width: side, height: side, data })).toBe(cardLink(SECRET, "shared", SITE));
    expect(read({ width: side, height: side, data: new Uint8ClampedArray(side * side * 4).fill(255) })).toBeNull();
    expect(
      qrPath([
        [true, false],
        [false, true],
      ]),
    ).toBe("M0 0h1v1h-1zM1 1h1v1h-1z");
  });
});

describe("a camera that didn't start", () => {
  it("is told apart by why", () => {
    const named = (name: string) => cameraProblem(new DOMException("x", name));
    expect(named("NotAllowedError")).toBe("refused");
    expect(named("NotFoundError")).toBe("missing");
    expect(named("NotReadableError")).toBe("busy");
    expect(named("OtherError")).toBe("failed");
    expect(cameraProblem("nonsense")).toBe("failed");
  });
});

describe("asking every few seconds", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  const seen = (state: DocumentVisibilityState) => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
    document.dispatchEvent(new Event("visibilitychange"));
  };

  it("slows down while asking fails, and goes back once it works", async () => {
    vi.useFakeTimers();
    let fail = true;
    const times: number[] = [];
    const stop = poll(
      async () => {
        times.push(Date.now());
        if (fail) throw new Error("no");
      },
      { every: 1000, atMost: 4000 },
    );
    await vi.advanceTimersByTimeAsync(11_000);
    const gaps = times.slice(1).map((t, i) => t - times[i]!);
    expect(gaps).toEqual([2000, 4000, 4000]);
    fail = false;
    await vi.advanceTimersByTimeAsync(6000);
    expect(times.at(-1)! - times.at(-2)!).toBe(1000);
    stop();
    const asked = times.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(times).toHaveLength(asked);
  });

  it("asks nothing while the page is hidden, and at once when it is seen again", async () => {
    vi.useFakeTimers();
    const ask = vi.fn(async () => {});
    const stop = poll(ask, { every: 1000, atOnce: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(ask).toHaveBeenCalledTimes(1);
    seen("hidden");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(ask).toHaveBeenCalledTimes(1);
    seen("visible");
    await vi.advanceTimersByTimeAsync(0);
    expect(ask).toHaveBeenCalledTimes(2);
    stop();
  });
});

it("reads a code out in two halves", () => {
  expect(inHalves("ABC234")).toBe("ABC 234");
  expect(inHalves("ABCD2345")).toBe("ABCD 2345");
});

describe("the waiting list", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const later = <T>() => {
    let done!: (value: T) => void;
    const promise = new Promise<T>((resolve) => (done = resolve));
    return { promise, done };
  };
  const person = (id: string) => ({ id, name: id, studentId: null, askedAt: 0 });
  const flush = () => new Promise((resolve) => setTimeout(resolve));

  beforeEach(() => {
    vi.spyOn(api, "students").mockResolvedValue({ students: [] });
  });

  it("sends every answer, one at a time, though pressed while another is being sent", async () => {
    vi.spyOn(api, "waiting").mockResolvedValue({ waiting: [] });
    const first = later<never>();
    const send = vi
      .spyOn(api, "answer")
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue(undefined as never);
    const watching = watchWaitingList("c", vi.fn(), vi.fn());
    const a = watching.answer("a", true);
    const b = watching.answer("b", false);
    expect(await watching.answer("a", false)).toBe(false);
    await flush();
    expect(send).toHaveBeenCalledTimes(1);
    first.done(undefined as never);
    expect(await Promise.all([a, b])).toEqual([true, true]);
    expect(send.mock.calls.map((call) => [call[1], call[2]])).toEqual([
      ["a", true],
      ["b", false],
    ]);
    watching.stop();
  });

  it("goes on to the next answer after one that is refused", async () => {
    vi.spyOn(api, "waiting").mockResolvedValue({ waiting: [] });
    vi.spyOn(api, "answer")
      .mockRejectedValueOnce(new Error("no"))
      .mockResolvedValue(undefined as never);
    const watching = watchWaitingList("c", vi.fn(), vi.fn());
    const a = watching.answer("a", true);
    const b = watching.answer("b", true);
    await expect(a).rejects.toThrow("no");
    expect(await b).toBe(true);
    watching.stop();
  });

  it("drops a reply asked for before the one already shown", async () => {
    const old = later<{ waiting: ReturnType<typeof person>[] }>();
    vi.spyOn(api, "waiting").mockReturnValueOnce(old.promise).mockResolvedValue({ waiting: [] });
    const show = vi.fn();
    const watching = watchWaitingList("c", show, vi.fn());
    await watching.look();
    old.done({ waiting: [person("answered")] });
    await flush();
    expect(show.mock.calls.map(([now]) => now.waiting)).toEqual([[]]);
    watching.stop();
  });
});

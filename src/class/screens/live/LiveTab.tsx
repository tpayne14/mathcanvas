/**
 * The class's Live tab (docs/pm/phase3-handoff.md, step L2a): the wall of boards, who is stuck or away, and what the
 * teacher can do to every screen. In the class's room only while it is shown.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "zustand";
import type { MeBody } from "../../../../shared/auth";
import type { ClassBody } from "../../../../shared/classes";
import type { StaffState } from "../../../../shared/live";
import type { GivenDetail, GivenSummary } from "../../../../shared/replies";
import { announce } from "../../../a11y/announcer";
import { useResolvedSettings } from "../../../settings/settings";
import { Button, Dialog } from "../../../ui/base";
import { FOCUS_RING, TARGET } from "../../../ui/base/styles";
import { ShellKeyHint } from "../../../ui/shell/KeyHint";
import { api } from "../../logic/endpoints";
import { openLive } from "../../logic/live/live";
import { createThumbs } from "../../logic/live/thumbs";
import { answerOrder, wallTiles, type Tile as TileData } from "../../logic/live/wall";
import { keepFresh } from "../../logic/marking/watch";
import { may } from "../../logic/permissions";
import { navigate } from "../../logic/router";
import { workTransport } from "../../logic/boards/device";
import { useAction, useLoad } from "../hooks";
import { Problem, Select, WRAP } from "../ui";
import { useReadOnly } from "../keeping/useReadOnly";
import { PauseDialog, ShowBoardDialog, ToolsDialog } from "./Controls";
import { AskDialog, Answers } from "./Question";
import { Tile } from "./Tile";
import { CONNECTED, CONNECTING, PAUSE_CLOCKS, PAUSED_NOTE } from "./words";

const HINT = { kind: "mode", mode: "live" } as const;
const BANNER = "flex flex-wrap items-center gap-(--mc-size-gap) rounded-(--mc-radius) bg-warn-bg p-3";

/** The work last looked at in each class, so coming back from a board shows the same wall. */
const chosen = new Map<string, string>();

type Open = null | { what: "pause" | "show" | "tools" | "ask" } | { what: "tile"; tile: TileData };

export function LiveTab({ me, c }: { me: MeBody; c: ClassBody }) {
  if (!may(c).live) return <p>The live screens are for the class's teachers and aides, while the class is running.</p>;
  return <Live key={c.id} me={me} c={c} />;
}

/** The given work, and who has it. */
function useGiven(c: ClassBody) {
  const list = useLoad(c.id, () => api.given(c.id));
  const [picked, setPicked] = useState<string | null>(chosen.get(c.id) ?? null);
  const given: GivenSummary[] = useMemo(
    () => [...(list.data?.given ?? [])].sort((a, b) => b.givenAt - a.givenAt),
    [list.data],
  );
  const id = given.some((g) => g.id === picked) ? picked : (given[0]?.id ?? null);
  const detail = useLoad<GivenDetail | null>(id ?? "", () => (id ? api.givenDetail(id) : Promise.resolve(null)));
  const roster = useLoad(c.id, () => api.students(c.id));
  const { reload: reloadList } = list;
  const { reload: reloadDetail } = detail;
  const { reload: reloadRoster } = roster;
  const reload = useCallback(() => {
    void reloadList();
    void reloadDetail();
    void reloadRoster();
  }, [reloadList, reloadDetail, reloadRoster]);
  useEffect(() => keepFresh(async () => reload()), [reload]);
  return {
    list,
    given,
    id,
    detail,
    roster,
    reload,
    pick(next: string) {
      chosen.set(c.id, next);
      setPicked(next);
    },
  };
}

function Live({ me, c }: { me: MeBody; c: ClassBody }) {
  const userId = me.user.id;
  const [live, setLive] = useState<ReturnType<typeof openLive> | null>(null);
  useEffect(() => {
    const room = openLive({ classId: c.id, as: userId });
    // Set after the effect, so nothing is rendered in the middle of it.
    queueMicrotask(() => setLive(room));
    return () => room.stop();
  }, [c.id, userId]);
  return live ? <Wall live={live} userId={userId} c={c} /> : null;
}

function Wall({ live, userId, c }: { live: ReturnType<typeof openLive>; userId: string; c: ClassBody }) {
  const connected = useStore(live.store, (s) => s.connected);
  const joined = useStore(live.store, (s) => s.joined);
  const room = useStore(live.store, (s) => (s.room?.role === "staff" ? (s.room as StaffState) : null));
  const pokes = useStore(live.store, (s) => s.pokes);
  const answered = useStore(live.store, (s) => s.answered);
  const helped = useStore(live.store, (s) => s.helped);
  const { canvasTheme } = useResolvedSettings();
  const { list, given, id, detail, roster, reload, pick } = useGiven(c);

  const [thumbs, setThumbs] = useState<ReturnType<typeof createThumbs> | null>(null);
  useEffect(() => {
    const made = createThumbs(
      (workId) => workTransport(userId, workId),
      undefined,
      (workId) => api.staffWork(userId, workId, true),
      (workId) => workTransport(userId, workId, "help"),
    );
    queueMicrotask(() => setThumbs(made));
    return () => made.close();
  }, [userId]);
  useEffect(() => {
    for (const [workId, seq] of Object.entries(pokes)) thumbs?.poke(workId, seq);
  }, [thumbs, pokes]);
  useEffect(() => {
    for (const [workId, n] of Object.entries(answered)) thumbs?.answersIn(workId, n);
  }, [thumbs, answered]);
  useEffect(() => {
    for (const [workId, n] of Object.entries(helped)) thumbs?.helped(workId, n);
  }, [thumbs, helped]);
  // Reached again: what changed while away wasn't poked.
  useEffect(() => {
    if (joined > 1) {
      thumbs?.again();
      reload();
    }
  }, [thumbs, joined, reload]);

  const students = roster.data?.students ?? [];
  // A student not on the list yet (just added): ask for the list again.
  const unknown = room?.students.some((s) => !students.some((p) => p.id === s.id)) ?? false;
  const listed = Boolean(roster.data);
  useEffect(() => {
    if (unknown && listed) reload();
  }, [unknown, listed, reload]);

  const tiles = wallTiles(students, detail.data?.students ?? [], room?.students ?? []);
  const stuck = tiles.filter((t) => t.presence === "stuck");
  const away = tiles.filter((t) => t.presence === "away");
  // Said when someone first says they are stuck, not on every change.
  const said = useRef(new Set<string>());
  const stuckNames = JSON.stringify(stuck.map((t) => [t.studentId, t.name]));
  useEffect(() => {
    const now = JSON.parse(stuckNames) as [string, string][];
    for (const [id, name] of now) if (!said.current.has(id)) announce(`${name} is stuck.`);
    said.current = new Set(now.map(([id]) => id));
  }, [stuckNames]);

  const asked = room?.question?.asked ?? null;
  const [order, setOrder] = useState<{ asked: number | null; ids: string[] }>({ asked: null, ids: [] });
  const nextIds = room ? answerOrder(order.asked === asked ? order.ids : [], room.students) : [];
  if (order.asked !== asked || nextIds.join() !== order.ids.join()) setOrder({ asked, ids: nextIds });

  const [open, setOpen] = useState<Open>(null);
  // Who needs you: open unless the screen is narrow (a phone), and then as they leave it.
  const [wide, setWide] = useState(() => window.matchMedia("(width >= 48rem)").matches);
  const [shownName, setShownName] = useState("");
  const action = useAction();
  const { off: readOnly, ro } = useReadOnly();
  const close = () => {
    setOpen(null);
    action.clear();
  };
  const run = (what: () => Promise<unknown>, after = close) =>
    void action.run(async () => {
      await what();
      after();
    });
  const openBoard = (tile: TileData) => {
    // A board is opened to write on it, which a read-only class doesn't take.
    if (!ro && tile.workId) navigate({ name: "live-board", classId: c.id, workId: tile.workId });
  };
  const show = (shown: Parameters<typeof api.liveShow>[2], name = "") =>
    run(async () => {
      await api.liveShow(userId, c.id, shown);
      setShownName(name);
    });
  const tools = room?.tools ?? { calculator: true, hints: true };
  const off = [!tools.calculator && "calculator", !tools.hints && "hints"].filter(Boolean).join(" and ");

  return (
    <div className="flex flex-col gap-3">
      <div className="min-w-0 [&>p]:mx-0 [&>p]:w-full">
        <ShellKeyHint context={HINT} />
      </div>
      <p role="status" className="m-0 text-muted">
        {connected && room ? CONNECTED : CONNECTING}
      </p>
      {room?.paused ? (
        <div className={BANNER}>
          <p className="m-0 font-bold">{PAUSED_NOTE}</p>
          {room.words ? <p className={`m-0 ${WRAP}`}>"{room.words}"</p> : null}
        </div>
      ) : null}
      {room?.shown ? (
        <div className={BANNER}>
          <p className={`m-0 font-bold ${WRAP}`}>
            {room.shown.kind === "work"
              ? "A student's board is showing on every screen, without a name."
              : shownName
                ? `Your board "${shownName}" is showing on every screen.`
                : "A teacher's board is showing on every screen."}
          </p>
          <Button aria-disabled={action.busy} onClick={() => show(null)} {...readOnly}>
            Stop showing
          </Button>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-(--mc-size-gap)" role="group" aria-label="Every screen">
        <Button
          variant="primary"
          aria-disabled={!room || action.busy}
          onClick={() =>
            room?.paused ? run(() => api.livePause(userId, c.id, false, "")) : room && setOpen({ what: "pause" })
          }
          {...readOnly}
        >
          {room?.paused ? "Resume all screens" : "Pause all screens"}
        </Button>
        <Button aria-haspopup="dialog" onClick={() => setOpen({ what: "show" })} {...readOnly}>
          Show my board
        </Button>
        <Button aria-haspopup="dialog" onClick={() => setOpen({ what: "tools" })} {...readOnly}>
          Tools{off ? `: ${off} off` : ""}
        </Button>
        <Button aria-haspopup="dialog" onClick={() => setOpen({ what: "ask" })} {...readOnly}>
          Quick question
        </Button>
      </div>
      <p className="m-0 text-muted">{PAUSE_CLOCKS}</p>
      <Problem failure={open ? null : action.failure} />
      {room?.question ? (
        <Answers
          question={room.question.question}
          order={order.ids}
          live={room.students}
          roster={students}
          busy={action.busy}
          onClose={() => run(() => api.liveQuestion(userId, c.id, null))}
        />
      ) : null}
      <Problem failure={list.failure ?? detail.failure ?? roster.failure} onRetry={reload} />
      {given.length ? (
        <Select
          label="Work on the wall"
          value={id ?? ""}
          onChange={pick}
          options={given.map((g) => ({ value: g.id, label: g.title }))}
        />
      ) : list.data ? (
        <p className="m-0">Nothing has been given to this class yet. Give work to see boards here.</p>
      ) : null}
      {roster.data && !students.length ? <p className="m-0">This class has no students yet.</p> : null}
      <aside aria-label="Who needs you">
        <details
          open={wide}
          onToggle={(e) => setWide(e.currentTarget.open)}
          className="rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-line p-2"
        >
          <summary className={`flex items-center font-bold ${TARGET} ${FOCUS_RING}`}>
            Stuck: {stuck.length}. Not on MathCanvas now: {away.length}.
          </summary>
          <h2 className="mb-1 text-(length:--mc-text-lg)">I'm stuck</h2>
          <ul className="m-0 flex list-none flex-col gap-(--mc-size-gap) p-0" aria-label="I'm stuck">
            {stuck.map((t) => (
              <li key={t.studentId} className="flex flex-wrap items-center justify-between gap-(--mc-size-gap)">
                <span className={WRAP}>{t.name}</span>
                <Button
                  onClick={() =>
                    run(
                      () => api.liveClearStuck(userId, c.id, t.studentId),
                      () => {},
                    )
                  }
                  {...readOnly}
                >
                  Clear<span className="sr-only"> stuck for {t.name}</span>
                </Button>
              </li>
            ))}
          </ul>
          {stuck.length ? null : <p className="m-0 text-muted">Nobody</p>}
          <h2 className="mb-1 text-(length:--mc-text-lg)">Not on MathCanvas now</h2>
          <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label="Not on MathCanvas now">
            {away.map((t) => (
              <li key={t.studentId} className={WRAP}>
                {t.name}
              </li>
            ))}
          </ul>
          {away.length ? null : <p className="m-0 text-muted">Everyone is here</p>}
        </details>
      </aside>
      <ul
        className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,11rem),1fr))] gap-(--mc-size-gap) p-0"
        aria-label="Student boards"
      >
        {thumbs
          ? tiles.map((tile) => (
              <Tile
                key={tile.studentId}
                tile={tile}
                thumbs={thumbs}
                theme={canvasTheme}
                onOpen={() => openBoard(tile)}
                onOptions={() => setOpen({ what: "tile", tile })}
              />
            ))
          : null}
      </ul>

      {open?.what === "pause" ? (
        <PauseDialog
          busy={action.busy}
          failure={action.failure}
          onClose={close}
          onPause={(words) => run(() => api.livePause(userId, c.id, true, words.trim()))}
        />
      ) : null}
      {open?.what === "show" ? (
        <ShowBoardDialog
          c={c}
          userId={userId}
          busy={action.busy}
          failure={action.failure}
          onClose={close}
          onShow={(boardId, name) => show({ kind: "board", boardId }, name)}
        />
      ) : null}
      {open?.what === "tools" ? (
        <ToolsDialog
          tools={tools}
          busy={action.busy}
          failure={action.failure}
          onClose={close}
          onChange={(next) =>
            run(
              () => api.liveTools(userId, c.id, next),
              () => {},
            )
          }
        />
      ) : null}
      {open?.what === "ask" ? (
        <AskDialog
          busy={action.busy}
          failure={action.failure}
          onClose={close}
          onAsk={(question) => run(() => api.liveQuestion(userId, c.id, question))}
        />
      ) : null}
      {open?.what === "tile" ? (
        <Dialog open title={open.tile.name} onClose={close}>
          <div className="flex flex-col items-stretch gap-(--mc-size-gap)">
            <Button onClick={() => openBoard(open.tile)} {...readOnly}>
              Open their board
            </Button>
            <Button
              aria-disabled={action.busy}
              onClick={() => open.tile.workId && show({ kind: "work", workId: open.tile.workId })}
              {...readOnly}
            >
              Show to the class without a name
            </Button>
            {tiles.find((t) => t.studentId === open.tile.studentId)?.presence === "stuck" ? (
              <Button
                aria-disabled={action.busy}
                onClick={() => run(() => api.liveClearStuck(userId, c.id, open.tile.studentId))}
                {...readOnly}
              >
                Clear "I'm stuck"
              </Button>
            ) : null}
            <Problem failure={action.failure} />
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}

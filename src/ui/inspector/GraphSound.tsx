import { ChevronLeft, ChevronRight, Play, Square } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { announce } from "../../a11y/announcer";
import {
  cursorAt,
  GRAPH_JUMP_EVENT,
  panAt,
  playMark,
  playGraph,
  playPoint,
  showCursor,
  soundKey,
  soundSupported,
  stopSound,
  useGraphSound,
} from "../../audio/graphSound";
import { sayBrief } from "../../audio/speech";
import type { Graph, GraphFunction, GraphLine } from "../../doc/types";
import { functionName } from "../../math/graph";
import { lineLatex, linesOf, pieceNames } from "../../math/pieces";
import {
  describePoint,
  exploreStops,
  pitchesAt,
  specialPoints,
  traceFunction,
  traceLine,
  type Trace,
} from "../../math/sonify";
import {
  describeNumberLineAt,
  describeRow,
  numberLineRows,
  numberLineStops,
  pitchAtFraction,
  type NumberLineRow,
} from "../../math/numberLineSound";
import { speakLatex } from "../../math/speech";
import { useSettings } from "../../settings/settings";
import { Button } from "../base";

/**
 * Hear a graph (SPEC item 12): each function played as a tone whose pitch
 * follows it from left to right, and a slider to step along it with the arrow
 * keys, hearing and reading each point. A screen reader reads each point from
 * the slider; "Say each point aloud" reads it with the read-aloud voice too.
 */
export function GraphSound({ graph }: { graph: Graph }) {
  const sayPoints = useSettings((s) => s.sayPoints);
  const update = useSettings((s) => s.update);
  const supported = soundSupported();
  // Leaving the graph (another one selected, or the panel closed) stops its sound.
  useEffect(() => () => stopIfPlaying(graph.id), [graph.id]);

  return (
    <div className="flex flex-col gap-3" data-testid="graph-sound">
      <p className="text-sm text-muted">
        Play a function to hear it from left to right: the higher it is on the graph, the higher the sound, with a tick
        where it crosses the x-axis. Or step along it with the arrow keys on its slider.
      </p>
      {!supported ? <p className="font-semibold">This browser can't play sounds.</p> : null}
      <label className="flex min-h-(--mc-size-target) cursor-pointer items-center gap-2">
        <input
          type="checkbox"
          checked={sayPoints}
          onChange={(e) => update({ sayPoints: e.target.checked })}
          className="size-5 shrink-0"
        />
        <span>
          Say each point aloud
          <span className="block text-sm text-muted">Turn off if a screen reader already reads them.</span>
        </span>
      </label>
      {graph.functions.map((fn, i) => (
        <FunctionSound key={fn.id} graph={graph} fn={fn} index={i} supported={supported} />
      ))}
      {linesOf(graph).map((line) => (
        <LineSound key={line.id} graph={graph} line={line} supported={supported} />
      ))}
    </div>
  );
}

function stopIfPlaying(graphId: string) {
  const { playing, cursor } = useGraphSound.getState();
  if (playing?.startsWith(`${graphId}/`)) stopSound();
  if (cursor?.graphId === graphId) showCursor(null);
}

function FunctionSound({
  graph,
  fn,
  index,
  supported,
}: {
  graph: Graph;
  fn: GraphFunction;
  index: number;
  supported: boolean;
}) {
  const trace = useMemo(
    () => traceFunction(fn.latex, { parameters: graph.parameters, viewport: graph.viewport }),
    [fn.latex, graph.parameters, graph.viewport],
  );
  return (
    <SoundRow
      graph={graph}
      id={fn.id}
      title={`Function ${index + 1}`}
      name={functionName(fn)}
      color={fn.color}
      trace={trace}
      supported={supported}
      first={index === 0}
    />
  );
}

/** A line or segment placed on the graph, played like a function: its own Play button and slider. */
function LineSound({ graph, line, supported }: { graph: Graph; line: GraphLine; supported: boolean }) {
  const trace = useMemo(
    () => traceLine(line, { parameters: graph.parameters, viewport: graph.viewport }),
    [line, graph.parameters, graph.viewport],
  );
  const title = pieceNames(graph).get(line.id) ?? "Line";
  return (
    <SoundRow
      graph={graph}
      id={line.id}
      title={title}
      name={speakLatex(lineLatex(line.a, line.b))}
      color={line.color}
      trace={trace}
      supported={supported}
    />
  );
}

function SoundRow({
  graph,
  id,
  title,
  name,
  color,
  trace,
  supported,
  first = false,
}: {
  graph: Graph;
  id: string;
  /** "Function 1", "Line 2". */
  title: string;
  /** How it's said: its equation. */
  name: string;
  color: string;
  trace: Trace | { readonly error: string };
  supported: boolean;
  /** The first explorer on the graph: the one voice and the command box jump when none was used yet. */
  first?: boolean;
}) {
  const key = soundKey(graph.id, id);
  const playing = useGraphSound((s) => s.playing === key);
  const label = title.charAt(0).toLowerCase() + title.slice(1);

  if ("error" in trace) {
    return (
      <div className="flex flex-col gap-1 border-0 border-t border-solid border-line pt-3">
        <p className="font-semibold">{title}</p>
        <p className="text-sm text-muted">Can't be played: {trace.error}</p>
      </div>
    );
  }

  return (
    <div role="group" aria-label={`${title}, ${name}`} className="flex flex-col gap-2 border-t-2 border-border pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <span aria-hidden="true" className="size-3 shrink-0 rounded-full" style={{ background: color }} />
        <span className="font-semibold">{title}</span>
        <Button
          icon={playing ? <Square size={20} /> : <Play size={20} />}
          disabled={!supported}
          onClick={() => {
            if (playing) {
              stopSound();
              return;
            }
            const result = playGraph(graph, id);
            if (!result.ok) announce(result.message);
          }}
        >
          {playing ? `Stop ${label}` : `Play ${label}`}
        </Button>
      </div>
      <Explorer graph={graph} color={color} trace={trace} label={label} first={first} />
    </div>
  );
}

/** The explorer used last, so voice and the command box jump that one. */
let lastExplorer: string | null = null;

function Explorer({
  graph,
  color,
  trace,
  label,
  first,
}: {
  graph: Graph;
  color: string;
  trace: Trace;
  label: string;
  first: boolean;
}) {
  const id = useId();
  const hintId = useId();
  // This explorer, by its id, for "the one used last".
  const me = id;
  const stops = exploreStops(trace);
  const special = useMemo(() => specialPoints(trace), [trace]);
  const [chosen, setChosen] = useState<number | null>(null);
  // What a jump said ("minimum at (2, -1)"), shown in place of the plain point until something else moves it.
  const [named, setNamed] = useState<string | null>(null);
  // A value from before the view changed is kept while it's still in view.
  const at = chosen !== null && chosen >= stops.min && chosen <= stops.max ? chosen : stops.start;
  const point = named ?? describePoint(trace, at);
  const focused = useRef(false);
  const dragging = useRef(false);
  const rate = useSettings((s) => s.speechRate);
  const voiceURI = useSettings((s) => s.voiceURI);
  const sayPoints = useSettings((s) => s.sayPoints);
  const axis = trace.along === "x" ? "x" : "y";

  // Hear, see and (if chosen) be told the point at `value`.
  const visit = (value: number, say: boolean, words?: string) => {
    playPoint(pitchesAt(trace, value), panAt(trace, value, trace.valuesAt(value)));
    showCursor(cursorAt(graph.id, color, trace, value));
    if (say && sayPoints) sayBrief(words ?? describePoint(trace, value), { rate, voiceURI });
  };

  // The next stop in a direction that is a step of the slider, strictly past where it is.
  const stepFrom = (from: number, direction: 1 | -1, steps = 1) => {
    let k = from / stops.step;
    k = direction > 0 ? Math.floor(k + 1e-9) + steps : Math.ceil(k - 1e-9) - steps;
    return Math.min(stops.max, Math.max(stops.min, Number((k * stops.step).toPrecision(12))));
  };
  const snap = (value: number) =>
    Math.min(stops.max, Math.max(stops.min, Number((Math.round(value / stops.step) * stops.step).toPrecision(12))));
  const move = (value: number) => {
    setChosen(value);
    setNamed(null);
    visit(value, true);
  };

  // Jump to the next or previous special point (an intercept or a turning point).
  const jump = (direction: "next" | "previous") => {
    lastExplorer = me;
    const eps = Math.abs(stops.step) * 1e-6 + 1e-9;
    // A special point the slider already sits on but has not said (it starts at 0) is the next one.
    const target =
      direction === "next"
        ? special.find((p) => p.at > at + eps || (named === null && Math.abs(p.at - at) <= eps))
        : [...special].reverse().find((p) => p.at < at - eps);
    if (!target) {
      announce(
        special.length
          ? `No more special points ${direction === "next" ? "to the right" : "to the left"}.`
          : "This curve has no special points in view.",
      );
      return false;
    }
    setChosen(target.at);
    setNamed(target.words);
    visit(target.at, true, target.words);
    // Said again for a screen reader whose slider text did not change (the words are the point's).
    announce(target.words);
    return true;
  };
  const jumping = useRef(jump);
  useEffect(() => {
    jumping.current = jump;
  });
  useEffect(() => {
    const on = (e: Event) => {
      const detail = (e as CustomEvent<{ dir: "next" | "previous"; handled: boolean }>).detail;
      if (detail.handled || !(lastExplorer === me || (lastExplorer === null && first))) return;
      detail.handled = true;
      jumping.current(detail.dir);
    };
    window.addEventListener(GRAPH_JUMP_EVENT, on);
    return () => {
      window.removeEventListener(GRAPH_JUMP_EVENT, on);
      if (lastExplorer === me) lastExplorer = null;
    };
  }, [me, first]);

  // The marker follows the graph as it changes while the slider has focus.
  useEffect(() => {
    if (focused.current) showCursor(cursorAt(graph.id, color, trace, at));
  }, [graph.id, color, trace, at]);

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-semibold">
        {`Explore ${label}${axis === "y" ? ", bottom to top" : ""}`}
      </label>
      <input
        id={id}
        type="range"
        min={stops.min}
        max={stops.max}
        // Any place: a jump can land between steps. The arrow keys and a drag still go a step at a time.
        step="any"
        value={at}
        aria-valuetext={point}
        aria-describedby={hintId}
        data-testid="graph-explore"
        onChange={(e) => {
          const value = dragging.current ? snap(Number(e.target.value)) : Number(e.target.value);
          setChosen(value);
          setNamed(null);
          visit(value, !dragging.current);
        }}
        onKeyDown={(e) => {
          // Enter or Space says the point again.
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            visit(at, true, named ?? undefined);
          } else if (e.key === "]" || e.key === "[") {
            e.preventDefault();
            jump(e.key === "]" ? "next" : "previous");
          } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
            e.preventDefault();
            move(stepFrom(at, 1));
          } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
            e.preventDefault();
            move(stepFrom(at, -1));
          } else if (e.key === "PageUp") {
            e.preventDefault();
            move(stepFrom(at, 1, 5));
          } else if (e.key === "PageDown") {
            e.preventDefault();
            move(stepFrom(at, -1, 5));
          }
        }}
        onPointerDown={() => (dragging.current = true)}
        onPointerUp={(e) => {
          dragging.current = false;
          visit(snap(Number(e.currentTarget.value)), true);
        }}
        onFocus={() => {
          focused.current = true;
          lastExplorer = me;
          showCursor(cursorAt(graph.id, color, trace, at));
        }}
        onBlur={() => {
          focused.current = false;
          if (useGraphSound.getState().cursor?.graphId === graph.id) showCursor(null);
        }}
        className="mc-range"
      />
      <p className="text-lg tabular-nums" aria-hidden="true" data-testid="graph-explore-point">
        {point}
      </p>
      {special.length ? (
        <div className="flex flex-wrap gap-2" role="group" aria-label={`Special points of ${label}`}>
          <Button icon={<ChevronLeft size={20} />} data-testid="special-previous" onClick={() => jump("previous")}>
            Previous special point
          </Button>
          <Button icon={<ChevronRight size={20} />} data-testid="special-next" onClick={() => jump("next")}>
            Next special point
          </Button>
        </div>
      ) : (
        <p className="text-sm text-muted">No intercepts or turning points in view.</p>
      )}
      <p id={hintId} className="text-sm text-muted">
        {`Arrow keys step along ${axis} by ${stops.step}; Home and End go to the ends; Enter says the point again; [ and ] jump to the previous or next special point (an intercept or a turning point).`}
      </p>
    </div>
  );
}

/**
 * Hear a number line (roadmap 2.21): each row played from left to right across the view, a steady tone where it is
 * shaded and a quiet hum where it is not, a bright ding at a closed end and a hollow double blip at an open one.
 * Each row's answer is written under its button too, so the sound is never the only way to get it.
 */
export function NumberLineSound({ graph }: { graph: Graph }) {
  const supported = soundSupported();
  useEffect(() => () => stopIfPlaying(graph.id), [graph.id]);
  const view = { min: graph.viewport.xMin, max: graph.viewport.xMax };
  const rows = numberLineRows(graph);
  return (
    <div className="flex flex-col gap-3" data-testid="graph-sound">
      <p className="text-sm text-muted">
        Play a number line from left to right: a steady tone where it is shaded and a quiet hum where it is not, a
        bright ding at a closed dot, and a hollow double blip at an open circle. The sound goes higher to the right.
      </p>
      {!supported ? <p className="font-semibold">This browser can't play sounds.</p> : null}
      {rows.map((row, index) => (
        <NumberLineRowSound
          key={row.id}
          graph={graph}
          row={row}
          view={view}
          supported={supported}
          first={index === 0}
        />
      ))}
    </div>
  );
}

function NumberLineRowSound({
  graph,
  row,
  view,
  supported,
  first,
}: {
  graph: Graph;
  row: NumberLineRow;
  view: { min: number; max: number };
  supported: boolean;
  first: boolean;
}) {
  const key = soundKey(graph.id, row.id);
  const playing = useGraphSound((s) => s.playing === key);
  const label = row.title.charAt(0).toLowerCase() + row.title.slice(1);
  const words = describeRow(row, view);
  return (
    <div
      role="group"
      aria-label={`${row.title}, ${row.name}`}
      className="flex flex-col gap-2 border-t-2 border-border pt-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span aria-hidden="true" className="size-3 shrink-0 rounded-full" style={{ background: row.color }} />
        <span className="font-semibold">{row.title}</span>
        <Button
          icon={playing ? <Square size={20} /> : <Play size={20} />}
          disabled={!supported}
          onClick={() => {
            if (playing) {
              stopSound();
              return;
            }
            const result = playGraph(graph, row.id);
            if (!result.ok) announce(result.message);
          }}
        >
          {playing ? `Stop ${label}` : `Play ${label}`}
        </Button>
      </div>
      <p className="text-sm text-muted" data-testid="number-line-words">
        {words}
      </p>
      <NumberLineExplorer row={row} view={view} label={label} first={first} />
    </div>
  );
}

/**
 * Step along a number line (roadmap 2.21, L4): a slider across the view that says "x is 3, in the solution" or
 * "x is 3, not in the solution" and plays the tone for inside or a low thud for outside, with jumps to each dot or
 * circle (`]` and `[`, two buttons, voice and the command box, the same as the graph's special points).
 */
function NumberLineExplorer({
  row,
  view,
  label,
  first,
}: {
  row: NumberLineRow;
  view: { min: number; max: number };
  label: string;
  first: boolean;
}) {
  const id = useId();
  const hintId = useId();
  const me = id;
  const stops = exploreStops({ from: view.min, to: view.max });
  const marks = useMemo(() => numberLineStops(row.intervals, view), [row.intervals, view]);
  const [chosen, setChosen] = useState<number | null>(null);
  const [named, setNamed] = useState<string | null>(null);
  const at = chosen !== null && chosen >= stops.min && chosen <= stops.max ? chosen : stops.start;
  const point = named ?? describeNumberLineAt(row.intervals, at);
  const dragging = useRef(false);
  const rate = useSettings((s) => s.speechRate);
  const voiceURI = useSettings((s) => s.voiceURI);
  const sayPoints = useSettings((s) => s.sayPoints);
  const fraction = (x: number) => (x - view.min) / (view.max - view.min);

  // Hear and (if chosen) be told the place at `value`: the tone for inside, a low thud for outside.
  const visit = (value: number, say: boolean, words?: string, open?: boolean) => {
    const f = fraction(value);
    if (open !== undefined) playMark(open, f);
    else {
      const inside =
        describeNumberLineAt(row.intervals, value).endsWith("in the solution") &&
        !/not in/.test(describeNumberLineAt(row.intervals, value));
      playPoint(inside ? [pitchAtFraction(f)] : [], -0.8 + 1.6 * f);
    }
    if (say && sayPoints) sayBrief(words ?? describeNumberLineAt(row.intervals, value), { rate, voiceURI });
  };
  const stepFrom = (from: number, direction: 1 | -1, steps = 1) => {
    let k = from / stops.step;
    k = direction > 0 ? Math.floor(k + 1e-9) + steps : Math.ceil(k - 1e-9) - steps;
    return Math.min(stops.max, Math.max(stops.min, Number((k * stops.step).toPrecision(12))));
  };
  const snap = (value: number) =>
    Math.min(stops.max, Math.max(stops.min, Number((Math.round(value / stops.step) * stops.step).toPrecision(12))));
  const move = (value: number) => {
    setChosen(value);
    setNamed(null);
    visit(value, true);
  };
  const jump = (direction: "next" | "previous") => {
    lastExplorer = me;
    const eps = Math.abs(stops.step) * 1e-6 + 1e-9;
    const target =
      direction === "next"
        ? marks.find((m) => m.at > at + eps || (named === null && Math.abs(m.at - at) <= eps))
        : [...marks].reverse().find((m) => m.at < at - eps);
    if (!target) {
      announce(
        marks.length
          ? `No more dots or circles ${direction === "next" ? "to the right" : "to the left"}.`
          : "This number line has no dots or circles in view.",
      );
      return false;
    }
    setChosen(target.at);
    setNamed(`${target.words}, ${describeNumberLineAt(row.intervals, target.at).split(", ").slice(-1)[0]}`);
    visit(target.at, true, target.words, target.open);
    announce(target.words);
    return true;
  };
  const jumping = useRef(jump);
  useEffect(() => {
    jumping.current = jump;
  });
  useEffect(() => {
    const on = (e: Event) => {
      const detail = (e as CustomEvent<{ dir: "next" | "previous"; handled: boolean }>).detail;
      if (detail.handled || !(lastExplorer === me || (lastExplorer === null && first))) return;
      detail.handled = true;
      jumping.current(detail.dir);
    };
    window.addEventListener(GRAPH_JUMP_EVENT, on);
    return () => {
      window.removeEventListener(GRAPH_JUMP_EVENT, on);
      if (lastExplorer === me) lastExplorer = null;
    };
  }, [me, first]);

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-semibold">{`Explore ${label}`}</label>
      <input
        id={id}
        type="range"
        min={stops.min}
        max={stops.max}
        step="any"
        value={at}
        aria-valuetext={point}
        aria-describedby={hintId}
        data-testid="number-line-explore"
        onChange={(e) => {
          const value = dragging.current ? snap(Number(e.target.value)) : Number(e.target.value);
          setChosen(value);
          setNamed(null);
          visit(value, !dragging.current);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            visit(at, true, named ?? undefined);
          } else if (e.key === "]" || e.key === "[") {
            e.preventDefault();
            jump(e.key === "]" ? "next" : "previous");
          } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
            e.preventDefault();
            move(stepFrom(at, 1));
          } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
            e.preventDefault();
            move(stepFrom(at, -1));
          } else if (e.key === "PageUp") {
            e.preventDefault();
            move(stepFrom(at, 1, 5));
          } else if (e.key === "PageDown") {
            e.preventDefault();
            move(stepFrom(at, -1, 5));
          }
        }}
        onPointerDown={() => (dragging.current = true)}
        onPointerUp={(e) => {
          dragging.current = false;
          visit(snap(Number(e.currentTarget.value)), true);
        }}
        onFocus={() => {
          lastExplorer = me;
        }}
        className="mc-range"
      />
      <p className="text-lg tabular-nums" aria-hidden="true" data-testid="number-line-explore-point">
        {point}
      </p>
      {marks.length ? (
        <div className="flex flex-wrap gap-2" role="group" aria-label={`Dots and circles of ${label}`}>
          <Button icon={<ChevronLeft size={20} />} data-testid="special-previous" onClick={() => jump("previous")}>
            Previous dot or circle
          </Button>
          <Button icon={<ChevronRight size={20} />} data-testid="special-next" onClick={() => jump("next")}>
            Next dot or circle
          </Button>
        </div>
      ) : (
        <p className="text-sm text-muted">No dots or circles in view.</p>
      )}
      <p id={hintId} className="text-sm text-muted">
        {`Arrow keys step along the line by ${stops.step}; Home and End go to the ends; Enter says the place again; [ and ] jump to the previous or next dot or circle.`}
      </p>
    </div>
  );
}

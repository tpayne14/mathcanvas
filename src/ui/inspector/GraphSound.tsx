import { Play, Square } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { announce } from "../../a11y/announcer";
import {
  cursorAt,
  panAt,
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
import { describePoint, exploreStops, pitchesAt, traceFunction, traceLine, type Trace } from "../../math/sonify";
import { speakLatex } from "../../math/speech";
import { useSettings } from "../../settings/settings";
import { Button } from "../Button";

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
      <label className="flex min-h-(--mc-target) cursor-pointer items-center gap-2">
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
      <Explorer graph={graph} color={color} trace={trace} label={label} />
    </div>
  );
}

function Explorer({ graph, color, trace, label }: { graph: Graph; color: string; trace: Trace; label: string }) {
  const id = useId();
  const hintId = useId();
  const stops = exploreStops(trace);
  const [chosen, setChosen] = useState<number | null>(null);
  // A value from before the view changed is kept while it's still in view.
  const at = chosen !== null && chosen >= stops.min && chosen <= stops.max ? chosen : stops.start;
  const point = describePoint(trace, at);
  const focused = useRef(false);
  const dragging = useRef(false);
  const rate = useSettings((s) => s.speechRate);
  const voiceURI = useSettings((s) => s.voiceURI);
  const sayPoints = useSettings((s) => s.sayPoints);
  const axis = trace.along === "x" ? "x" : "y";

  // Hear, see and (if chosen) be told the point at `value`.
  const visit = (value: number, say: boolean) => {
    playPoint(pitchesAt(trace, value), panAt(trace, value, trace.valuesAt(value)));
    showCursor(cursorAt(graph.id, color, trace, value));
    if (say && sayPoints) sayBrief(describePoint(trace, value), { rate, voiceURI });
  };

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
        step={stops.step}
        value={at}
        aria-valuetext={point}
        aria-describedby={hintId}
        data-testid="graph-explore"
        onChange={(e) => {
          const value = Number(e.target.value);
          setChosen(value);
          visit(value, !dragging.current);
        }}
        onKeyDown={(e) => {
          // Enter or Space says the point again.
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            visit(at, true);
          }
        }}
        onPointerDown={() => (dragging.current = true)}
        onPointerUp={(e) => {
          dragging.current = false;
          visit(Number(e.currentTarget.value), true);
        }}
        onFocus={() => {
          focused.current = true;
          showCursor(cursorAt(graph.id, color, trace, at));
        }}
        onBlur={() => {
          focused.current = false;
          if (useGraphSound.getState().cursor?.graphId === graph.id) showCursor(null);
        }}
        className="h-(--mc-target) w-full accent-accent"
      />
      <p className="text-lg tabular-nums" aria-hidden="true" data-testid="graph-explore-point">
        {point}
      </p>
      <p id={hintId} className="text-sm text-muted">
        {`Arrow keys step along ${axis} by ${stops.step}; Home and End go to the ends; Enter says the point again.`}
      </p>
    </div>
  );
}

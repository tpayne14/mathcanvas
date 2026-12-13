/**
 * Graph sounds (SPEC item 12), the audio part: a curve played as a tone whose
 * pitch follows it across the graph, and short tones for exploring it point by
 * point. Web Audio, made on the device: nothing is sent anywhere. Like
 * read-aloud, nothing plays until the student asks (SPEC section 7).
 */
import { create } from "zustand";
import { displayName } from "../doc/naming";
import type { Graph, GraphFunction, GraphLine } from "../doc/types";
import { functionName } from "../math/graph";
import { showsNumberLine } from "../math/numberLine";
import {
  describeRow,
  numberLineRows,
  numberLineSweep,
  pitchAtFraction,
  type NumberLineSweep,
} from "../math/numberLineSound";
import { linesOf, pieceNames } from "../math/pieces";
import { panOf, planSweep, pointsAt, traceFunction, traceLine, type SweepPlan, type Trace } from "../math/sonify";
import { useSettings } from "../settings/settings";
import { stopSpeaking } from "./speech";

export function soundSupported(): boolean {
  return typeof window !== "undefined" && typeof window.AudioContext === "function";
}

/** Where the sound is on a graph: the playhead while it plays, or the point being explored. */
export interface GraphCursor {
  readonly graphId: string;
  readonly color: string;
  readonly along: "x" | "y";
  /** Where along it is: an x, or a y for x = g(y). */
  readonly at: number;
  /** The curve's points there that are in view. */
  readonly points: readonly { readonly x: number; readonly y: number }[];
}

export interface GraphSoundState {
  /** What's playing, as `soundKey(graphId, functionId)`, or null. */
  readonly playing: string | null;
  readonly cursor: GraphCursor | null;
}

export const useGraphSound = create<GraphSoundState>(() => ({ playing: null, cursor: null }));

export function soundKey(graphId: string, functionId: string): string {
  return `${graphId}/${functionId}`;
}

export function showCursor(cursor: GraphCursor | null): void {
  useGraphSound.setState({ cursor });
}

/** The cursor for a point on a traced curve. */
export function cursorAt(graphId: string, color: string, trace: Trace, at: number): GraphCursor {
  return { graphId, color, along: trace.along, at, points: pointsAt(trace, at) };
}

/* ------------------------------------------------------------------ audio */

let context: AudioContext | null = null;

/** The device's audio, started on first use (always from a press, so the browser allows it). */
function audio(): AudioContext | null {
  if (!soundSupported()) return null;
  if (!context || context.state === "closed") context = new AudioContext();
  if (context.state === "suspended") void context.resume().catch(() => {});
  return context;
}

/** Loudness of one tone. Two at once (a circle's top and bottom) stay below full scale. */
const TONE = 0.16;
/** Seconds of silence between functions played one after another. */
const GAP = 0.6;

/** Fades a gain to `value` from time `t`, quickly but without a click. */
function fade(param: AudioParam, value: number, t: number) {
  param.setTargetAtTime(value, t, 0.008);
}

function panner(ctx: AudioContext, destination: AudioNode): StereoPannerNode | null {
  if (typeof ctx.createStereoPanner !== "function") return null;
  const pan = ctx.createStereoPanner();
  pan.connect(destination);
  return pan;
}

/** A short click at time `t`, for crossing an axis. */
function tick(ctx: AudioContext, t: number, pan: number, nodes: AudioScheduledSourceNode[]) {
  const osc = ctx.createOscillator();
  osc.type = "square";
  osc.frequency.value = 1800;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(0.1, t + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  const p = panner(ctx, ctx.destination);
  if (p) p.pan.value = pan;
  osc.connect(gain);
  gain.connect(p ?? ctx.destination);
  osc.start(t);
  osc.stop(t + 0.06);
  nodes.push(osc);
}

/** Schedules one sweep from `t0`, lasting `seconds`. */
function scheduleSweep(
  ctx: AudioContext,
  plan: SweepPlan,
  t0: number,
  seconds: number,
  nodes: AudioScheduledSourceNode[],
) {
  const n = plan.ats.length;
  const dt = seconds / Math.max(1, n - 1);
  for (const track of plan.tracks) {
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setValueAtTime(0, ctx.currentTime);
    const pan = panner(ctx, ctx.destination);
    osc.connect(gain);
    gain.connect(pan ?? ctx.destination);
    let sounding = false;
    track.pitches.forEach((pitch, k) => {
      const t = t0 + k * dt;
      if (pan) {
        if (k === 0) pan.pan.setValueAtTime(track.pans[k]!, t);
        else pan.pan.linearRampToValueAtTime(track.pans[k]!, t);
      }
      if (pitch === null) {
        if (sounding) fade(gain.gain, 0, t);
        sounding = false;
        return;
      }
      if (sounding) osc.frequency.linearRampToValueAtTime(pitch, t);
      else {
        osc.frequency.setValueAtTime(pitch, t);
        fade(gain.gain, TONE, t);
      }
      sounding = true;
    });
    fade(gain.gain, 0, t0 + seconds);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.15);
    nodes.push(osc);
  }
  const pans = plan.tracks[0]?.pans ?? [];
  for (const at of plan.ticks) {
    tick(ctx, t0 + at * seconds, pans[Math.round(at * (n - 1))] ?? 0, nodes);
  }
}

let playing: { nodes: AudioScheduledSourceNode[]; frame: number; timer: ReturnType<typeof setTimeout> } | null = null;
let blips: AudioScheduledSourceNode[] = [];
let session = 0;

function silence(nodes: readonly AudioScheduledSourceNode[]) {
  for (const node of nodes) {
    try {
      node.stop();
    } catch {
      // Already stopped.
    }
    node.disconnect();
  }
}

/** Stops a graph's sound, if one is playing. */
export function stopSound(): void {
  session++;
  if (playing) {
    cancelAnimationFrame(playing.frame);
    clearTimeout(playing.timer);
    silence(playing.nodes);
    playing = null;
  }
  if (useGraphSound.getState().playing !== null) useGraphSound.setState({ playing: null, cursor: null });
}

export interface SweepItem {
  readonly key: string;
  readonly graphId: string;
  readonly color: string;
  readonly trace: Trace;
}

/**
 * Plays curves one after another, each across the graph in `seconds`, moving a
 * playhead along each on its graph. Stops reading aloud and any other graph
 * sound first. False if the browser can't play sound.
 */
export function playSweeps(items: readonly SweepItem[], seconds: number): boolean {
  const ctx = audio();
  if (!ctx || !items.length) return false;
  stopSound();
  stopSpeaking();
  const mine = session;
  const plans = items.map((item) => planSweep(item.trace));
  const start = ctx.currentTime + 0.08;
  const nodes: AudioScheduledSourceNode[] = [];
  plans.forEach((plan, i) => scheduleSweep(ctx, plan, start + i * (seconds + GAP), seconds, nodes));
  const total = items.length * seconds + (items.length - 1) * GAP;

  const finish = () => {
    if (mine !== session) return;
    stopSound();
  };
  const follow = () => {
    if (mine !== session || !playing) return;
    const elapsed = ctx.currentTime - start;
    if (elapsed >= total) return finish();
    const index = Math.min(items.length - 1, Math.max(0, Math.floor(elapsed / (seconds + GAP))));
    const into = elapsed - index * (seconds + GAP);
    const item = items[index]!;
    const plan = plans[index]!;
    const cursor =
      into >= 0 && into <= seconds
        ? cursorAt(
            item.graphId,
            item.color,
            item.trace,
            plan.ats[Math.round((into / seconds) * (plan.ats.length - 1))]!,
          )
        : null;
    useGraphSound.setState({ playing: item.key, cursor });
    playing.frame = requestAnimationFrame(follow);
  };
  // Stops even if the browser never lets the audio start.
  const timer = setTimeout(finish, (total + 1.5) * 1000);
  playing = { nodes, frame: 0, timer };
  useGraphSound.setState({ playing: items[0]!.key, cursor: null });
  playing.frame = requestAnimationFrame(follow);
  return true;
}

/**
 * A short tone for one point while exploring: one pitch for each of the
 * curve's values there, panned to where it is, or a low thud where there's
 * nothing to hear (not defined, or out of view).
 */
export function playPoint(pitches: readonly number[], pan: number): void {
  const ctx = audio();
  if (!ctx) return;
  stopSound();
  silence(blips);
  blips = [];
  const t = ctx.currentTime + 0.01;
  const tones = pitches.length ? pitches.slice(0, 4) : [110];
  const loud = pitches.length ? TONE : TONE * 0.6;
  const length = pitches.length ? 0.22 : 0.08;
  for (const pitch of tones) {
    const osc = ctx.createOscillator();
    osc.type = pitches.length ? "triangle" : "sine";
    osc.frequency.value = pitch;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(loud, t + 0.01);
    gain.gain.setTargetAtTime(0, t + length - 0.06, 0.02);
    const p = panner(ctx, ctx.destination);
    if (p) p.pan.value = pan;
    osc.connect(gain);
    gain.connect(p ?? ctx.destination);
    osc.start(t);
    osc.stop(t + length + 0.1);
    blips.push(osc);
  }
}

/** Where a point sits between the speakers, for exploring. */
export function panAt(trace: Trace, at: number, values: readonly number[]): number {
  const x = trace.along === "x" ? at : values[0];
  if (x === undefined) return 0;
  const view = trace.along === "x" ? { xMin: trace.from, xMax: trace.to } : { xMin: trace.low, xMax: trace.high };
  return panOf(x, view);
}

/* ------------------------------------------------------------------ graphs */

/** The function's curve on the graph, to play, or why it can't be. */
export function soundOf(fn: GraphFunction, graph: Graph): SweepItem | { readonly error: string } {
  if (showsNumberLine(graph.display, graph.functions)) return { error: "Number lines don't have sounds yet." };
  const trace = traceFunction(fn.latex, graph);
  if ("error" in trace) return trace;
  return { key: soundKey(graph.id, fn.id), graphId: graph.id, color: fn.color, trace };
}

/** A line or segment placed on the graph, to play, or why it can't be. */
export function lineSoundOf(line: GraphLine, graph: Graph): SweepItem | { readonly error: string } {
  const trace = traceLine(line, graph);
  if ("error" in trace) return trace;
  return { key: soundKey(graph.id, line.id), graphId: graph.id, color: line.color, trace };
}

/**
 * Plays a graph's functions one after another, then the lines and segments
 * placed on it (or just one of them, by its id), at the length chosen in
 * Settings. Says what's playing, or why nothing is.
 */
export function playGraph(graph: Graph, functionId?: string): { ok: boolean; message: string } {
  if (!soundSupported()) return { ok: false, message: "This browser can't play sounds." };
  if (showsNumberLine(graph.display, graph.functions)) return playNumberLine(graph, functionId);
  const chosen = graph.functions.filter((fn) => (functionId ? fn.id === functionId : fn.latex.trim()));
  const items: SweepItem[] = [];
  const names: string[] = [];
  for (const fn of chosen) {
    const item = soundOf(fn, graph);
    if ("error" in item) continue;
    items.push(item);
    names.push(functionName(fn));
  }
  const lineNames = pieceNames(graph);
  for (const line of linesOf(graph).filter((l) => !functionId || l.id === functionId)) {
    const item = lineSoundOf(line, graph);
    if ("error" in item) continue;
    items.push(item);
    names.push(lineNames.get(line.id) ?? "a line");
  }
  if (!items.length) {
    return {
      ok: false,
      message:
        graph.functions.length || linesOf(graph).length
          ? `${displayName(graph)} has nothing that can be played.`
          : `${displayName(graph)} has no functions or lines yet.`,
    };
  }
  playSweeps(items, useSettings.getState().graphSoundSeconds);
  return { ok: true, message: `Playing ${displayName(graph)}: ${names.join(", then ")}` };
}

/* ------------------------------------------------------------ number lines */

/** One row of a number line, ready to play. */
export interface NumberLineItem {
  readonly key: string;
  readonly sweep: NumberLineSweep;
}

/** A bright "ding" for a closed end: one short, clear tone an octave above the line's pitch there. */
function ding(ctx: AudioContext, t: number, pitch: number, pan: number, nodes: AudioScheduledSourceNode[]) {
  const osc = ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.value = pitch * 2;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(0.2, t + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
  const p = panner(ctx, ctx.destination);
  if (p) p.pan.value = pan;
  osc.connect(gain);
  gain.connect(p ?? ctx.destination);
  osc.start(t);
  osc.stop(t + 0.3);
  nodes.push(osc);
}

/** A hollow double blip for an open end: two quick soft square tones at the line's own pitch. */
function hollow(ctx: AudioContext, t: number, pitch: number, pan: number, nodes: AudioScheduledSourceNode[]) {
  for (const offset of [0, 0.11]) {
    const osc = ctx.createOscillator();
    osc.type = "square";
    osc.frequency.value = pitch;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setValueAtTime(0, t + offset);
    gain.gain.linearRampToValueAtTime(0.07, t + offset + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + offset + 0.07);
    const p = panner(ctx, ctx.destination);
    if (p) p.pan.value = pan;
    osc.connect(gain);
    gain.connect(p ?? ctx.destination);
    osc.start(t + offset);
    osc.stop(t + offset + 0.09);
    nodes.push(osc);
  }
}

/** Schedules one number line from `t0`, lasting `seconds`: the hum, the steady tone where it is shaded, and the marks. */
function scheduleNumberLine(
  ctx: AudioContext,
  sweep: NumberLineSweep,
  t0: number,
  seconds: number,
  nodes: AudioScheduledSourceNode[],
) {
  const high = pitchAtFraction(1);
  const pan = panner(ctx, ctx.destination);
  if (pan) {
    pan.pan.setValueAtTime(-0.8, t0);
    pan.pan.linearRampToValueAtTime(0.8, t0 + seconds);
  }
  const make = (type: OscillatorType, level: number, windows: readonly { from: number; to: number }[] | null) => {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(pitchAtFraction(0), t0);
    osc.frequency.exponentialRampToValueAtTime(high, t0 + seconds);
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setValueAtTime(windows ? 0 : level, ctx.currentTime);
    if (windows) {
      for (const w of windows) {
        fade(gain.gain, level, t0 + w.from * seconds);
        fade(gain.gain, 0, t0 + w.to * seconds);
      }
    } else {
      gain.gain.setValueAtTime(level, t0);
      fade(gain.gain, 0, t0 + seconds);
    }
    osc.connect(gain);
    gain.connect(pan ?? ctx.destination);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.15);
    nodes.push(osc);
  };
  // The quiet low hum runs the whole way, so the place along the line is always heard; the loud tone is the answer.
  make("sine", 0.025, null);
  make("triangle", TONE, sweep.inside);
  for (const mark of sweep.marks) {
    const t = t0 + mark.at * seconds;
    const pitch = pitchAtFraction(mark.at);
    const where = -0.8 + 1.6 * mark.at;
    if (mark.open) hollow(ctx, t, pitch, where, nodes);
    else ding(ctx, t, pitch, where, nodes);
  }
}

/**
 * Plays number lines one after another, each across its view in `seconds`. Stops reading aloud and any other
 * sound first. False if the browser can't play sound.
 */
export function playNumberLineSweeps(items: readonly NumberLineItem[], seconds: number): boolean {
  const ctx = audio();
  if (!ctx || !items.length) return false;
  stopSound();
  stopSpeaking();
  const mine = session;
  const start = ctx.currentTime + 0.08;
  const nodes: AudioScheduledSourceNode[] = [];
  items.forEach((item, i) => scheduleNumberLine(ctx, item.sweep, start + i * (seconds + GAP), seconds, nodes));
  const total = items.length * seconds + (items.length - 1) * GAP;
  const finish = () => {
    if (mine === session) stopSound();
  };
  const follow = () => {
    if (mine !== session || !playing) return;
    const elapsed = ctx.currentTime - start;
    if (elapsed >= total) return finish();
    const index = Math.min(items.length - 1, Math.max(0, Math.floor(elapsed / (seconds + GAP))));
    useGraphSound.setState({ playing: items[index]!.key, cursor: null });
    playing.frame = requestAnimationFrame(follow);
  };
  const timer = setTimeout(finish, (total + 1.5) * 1000);
  playing = { nodes, frame: 0, timer };
  useGraphSound.setState({ playing: items[0]!.key, cursor: null });
  playing.frame = requestAnimationFrame(follow);
  return true;
}

/** One mark by itself, for exploring: a bright ding for a closed dot, a hollow double blip for an open circle. */
export function playMark(open: boolean, fraction: number): void {
  const ctx = audio();
  if (!ctx) return;
  stopSound();
  silence(blips);
  blips = [];
  const t = ctx.currentTime + 0.01;
  const pitch = pitchAtFraction(fraction);
  const where = -0.8 + 1.6 * Math.min(1, Math.max(0, fraction));
  if (open) hollow(ctx, t, pitch, where, blips);
  else ding(ctx, t, pitch, where, blips);
}

/** Plays a number line graph: every row, or the one asked for. */
function playNumberLine(graph: Graph, rowId?: string): { ok: boolean; message: string } {
  const view = { min: graph.viewport.xMin, max: graph.viewport.xMax };
  const rows = numberLineRows(graph).filter((r) => !rowId || r.id === rowId);
  if (!rows.length) {
    return { ok: false, message: `${displayName(graph)} has nothing that can be played.` };
  }
  playNumberLineSweeps(
    rows.map((r) => ({ key: soundKey(graph.id, r.id), sweep: numberLineSweep(r.intervals, view) })),
    useSettings.getState().graphSoundSeconds,
  );
  return {
    ok: true,
    message: `Playing ${displayName(graph)}: ${rows.map((r) => describeRow(r, view)).join(", then ")}`,
  };
}

/** Asked of the sound explorer: go to the next or previous special point (an intercept or a turning point). */
export const GRAPH_JUMP_EVENT = "mathcanvas-graph-jump";

/**
 * Asks the explorer that was used last (or the first one) to jump, for voice and the command box. False when no
 * explorer is open, so the caller can say to open the graph's Sound section.
 */
export function requestJump(dir: "next" | "previous"): boolean {
  const detail = { dir, handled: false };
  window.dispatchEvent(new CustomEvent(GRAPH_JUMP_EVENT, { detail }));
  return detail.handled;
}

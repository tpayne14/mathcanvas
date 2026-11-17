/**
 * The microphone, opened by MathCanvas so a student can be heard from further
 * away. A browser's speech recognizer listens to its microphone as it comes,
 * and a quiet laptop mic means leaning in. Where the recognizer can be handed
 * a microphone (Chrome 133 and newer), MathCanvas opens the one chosen in
 * Settings with the browser's automatic gain and noise suppression, turns it
 * up as far as Settings says (a limiter keeps a close voice from distorting),
 * and hands that over, measuring how loud the student comes through on the
 * way. It's open only while the student holds the mic or tests it.
 */

export type MicSensitivity = "normal" | "high" | "highest";

/** How far each sensitivity turns the microphone up, after the browser's automatic gain. */
export const MIC_GAIN: Record<MicSensitivity, number> = { normal: 1, high: 2.5, highest: 6 };

export interface Microphone {
  /** What the microphone hears, turned up, for the recognizer. */
  readonly track: MediaStreamTrack;
  /** How loud it is right now: 0 (silence) to 1 (as loud as it goes). */
  level(): number;
  /** The loudest it has been since it opened, 0 to 1. */
  loudest(): number;
  /** Turns the microphone off. */
  close(): void;
}

export interface MicrophoneChoice {
  readonly id: string;
  readonly label: string;
}

/** Levels run from -60 dB (a quiet room) to 0 dB (as loud as a recording goes). */
const FLOOR_DB = -60;

/** The level (0 to 1) of a stretch of samples: their loudness (RMS) on a decibel scale. */
export function levelOf(samples: ArrayLike<number>): number {
  if (!samples.length) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i]! * samples[i]!;
  const rms = Math.sqrt(sum / samples.length);
  if (rms <= 0) return 0;
  const db = 20 * Math.log10(rms);
  return Math.min(1, Math.max(0, (db - FLOOR_DB) / -FLOOR_DB));
}

/**
 * Speech that never got louder than this (-40 dB) was too quiet to make out:
 * a voice close to a microphone comes through at about -25 dB.
 */
export const QUIET_LEVEL = 1 / 3;

/** What to suggest when the student came through too quietly. */
export function quietAdvice(sensitivity: MicSensitivity): string {
  return sensitivity === "highest"
    ? "That was too quiet to make out. Move closer, choose another microphone in Settings, or turn the microphone up in your device's sound settings."
    : "That was too quiet to make out. Move closer, or turn up Mic sensitivity in Settings.";
}

export function microphoneSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices?.getUserMedia === "function" &&
    typeof AudioContext !== "undefined"
  );
}

let context: AudioContext | null = null;

function wait(ms: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

/**
 * Opens a microphone ("" for the browser's default) at a sensitivity. Rejects
 * if it can't: no permission, no microphone, or audio that won't start.
 */
export async function openMicrophone(options: { deviceId: string; sensitivity: MicSensitivity }): Promise<Microphone> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      // A microphone that's been unplugged gives way to the default one.
      ...(options.deviceId ? { deviceId: { ideal: options.deviceId } } : {}),
      autoGainControl: true,
      noiseSuppression: true,
      echoCancellation: true,
    },
  });
  const nodes: AudioNode[] = [];
  try {
    const audio = (context ??= new AudioContext({ latencyHint: "interactive" }));
    const running = () => audio.state === "running";
    if (!running()) {
      // Audio starts once the student has used the page; pressing the mic counts.
      await Promise.race([audio.resume(), wait(1000)]);
      if (!running()) throw new Error("Audio couldn't start");
    }
    const source = audio.createMediaStreamSource(stream);
    const output = audio.createMediaStreamDestination();
    const analyser = new AnalyserNode(audio, { fftSize: 1024 });
    nodes.push(source, analyser);
    let last: AudioNode = source;
    const gain = MIC_GAIN[options.sensitivity];
    if (gain !== 1) {
      const boost = new GainNode(audio, { gain });
      // A limiter: turned up, a voice close to the mic would otherwise distort.
      const limiter = new DynamicsCompressorNode(audio, {
        threshold: -6,
        knee: 0,
        ratio: 20,
        attack: 0.002,
        release: 0.1,
      });
      nodes.push(boost, limiter);
      last = source.connect(boost).connect(limiter);
    }
    last.connect(output);
    // The level is measured on what the recognizer hears.
    last.connect(analyser);

    const samples = new Float32Array(analyser.fftSize);
    let loudest = 0;
    let closed = false;
    const measure = () => {
      if (closed) return 0;
      analyser.getFloatTimeDomainData(samples);
      const level = levelOf(samples);
      loudest = Math.max(loudest, level);
      return level;
    };
    // Measured steadily too, so `loudest` doesn't depend on anything drawing a meter.
    const timer = window.setInterval(measure, 50);
    return {
      track: output.stream.getAudioTracks()[0]!,
      level: measure,
      loudest: () => loudest,
      close() {
        if (closed) return;
        closed = true;
        window.clearInterval(timer);
        for (const node of nodes) node.disconnect();
        for (const track of [...stream.getTracks(), ...output.stream.getTracks()]) track.stop();
      },
    };
  } catch (error) {
    for (const node of nodes) node.disconnect();
    for (const track of stream.getTracks()) track.stop();
    throw error;
  }
}

/**
 * The microphones on this device. Their names are only shown once the
 * student has allowed the microphone; before that, the list is empty.
 */
export async function listMicrophones(): Promise<MicrophoneChoice[]> {
  if (!microphoneSupported()) return [];
  const devices = await navigator.mediaDevices.enumerateDevices();
  // Chrome on Windows also lists "Default" and "Communications", copies of real microphones.
  const inputs = devices.filter(
    (d) => d.kind === "audioinput" && d.deviceId && d.deviceId !== "default" && d.deviceId !== "communications",
  );
  return inputs.map((d, i) => ({ id: d.deviceId, label: d.label || `Microphone ${i + 1}` }));
}

/** What to tell the student when the microphone won't open. */
export function microphoneProblem(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return "MathCanvas isn't allowed to use the microphone. Allow it from the icon in the address bar. On a school Chromebook, your school may need to allow it.";
    case "NotFoundError":
    case "OverconstrainedError":
      return "No microphone was found.";
    case "NotReadableError":
      return "The microphone couldn't start. Another app may be using it, or it may be switched off.";
    default:
      return "The microphone couldn't start. Try again in a moment.";
  }
}

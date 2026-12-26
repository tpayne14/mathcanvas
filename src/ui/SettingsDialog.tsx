import type { CSSProperties, KeyboardEvent, ReactNode } from "react";
import {
  GRAPH_SOUND_LENGTHS,
  TEXT_SCALES,
  useMediaQuery,
  useSettings,
  type FontSetting,
  type GeometryMeasurements,
  type MotionSetting,
  type ThemeSetting,
} from "../settings/settings";
import { ArrowLeft, Keyboard, Mic, Volume2 } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { announce } from "../a11y/announcer";
import { chooseVoice, isOnlineVoice, speak, speechSupported, useVoices, voiceProvider } from "../audio/speech";
import {
  listMicrophones,
  microphoneProblem,
  microphoneSupported,
  openMicrophone,
  QUIET_LEVEL,
  type Microphone,
  type MicrophoneChoice,
  type MicSensitivity,
} from "../voice/microphone";
import { speechInputSupported } from "../voice/recognition";
import { useVoice } from "../voice/voice";
import { Button, CloseButton, Dialog, SegmentedControl, Switch } from "./base";
import { DWELL_TIMES } from "../access/dwell";
import { MicMeter } from "./MicMeter";
import { ProfilesSettings } from "./ProfilesSettings";
import { ScanningSettings } from "./ScanningSettings";

/** One section's controls, stacked. */
function Section({ children }: { children: ReactNode }) {
  // Switch rows have their own hover padding: pull them out by it, so their words line up with the rest.
  return (
    <div className="flex flex-col gap-5 [&_[role=switch]]:-mx-3 [&_[role=switch]]:w-[calc(100%+1.5rem)]">
      {children}
    </div>
  );
}

/** A choice made with a segmented control, under a visible name. */
function Segment<T extends string | number>(props: {
  legend: string;
  value: T;
  options: readonly { value: T; label: string; style?: CSSProperties }[];
  onChange(value: T): void;
  caption?: string;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <span id={id} className="text-(length:--mc-text-sm) text-muted">
        {props.legend}
      </span>
      {/* The choices go onto more lines where they don't fit in one (a phone, large text). */}
      <SegmentedControl
        aria-labelledby={id}
        className="seg flex! max-w-full flex-wrap self-start [&>button]:min-w-(--mc-size-target) [&>button]:grow [&>button]:whitespace-normal [&_[data-reserve]]:after:whitespace-normal"
        options={props.options.map((o) => ({ value: String(o.value), label: o.label, style: o.style }))}
        value={String(props.value)}
        onValueChange={(v) => props.onChange(props.options.find((o) => String(o.value) === v)!.value)}
      />
      {props.caption ? <span className="text-(length:--mc-text-sm) text-muted">{props.caption}</span> : null}
    </div>
  );
}

const REPEAT_GUARDS = [
  { value: 0, label: "Off" },
  { value: 500, label: "0.5 seconds" },
  { value: 1000, label: "1 second" },
  { value: 2000, label: "2 seconds" },
] as const;

const Divider = () => <div role="separator" className="border-0 border-t border-solid border-line" />;

const SECTIONS = [
  { id: "look", label: "Look and text" },
  { id: "reading", label: "Reading aloud" },
  { id: "voice", label: "Voice input" },
  { id: "keys", label: "Keys and shortcuts" },
  { id: "scanning", label: "Switch scanning" },
  { id: "drawing", label: "Drawing" },
  { id: "sounds", label: "Graph sounds" },
  { id: "geometry", label: "Geometry" },
  { id: "solving", label: "Step by step" },
  { id: "profiles", label: "Profiles" },
  { id: "privacy", label: "Privacy" },
  { id: "about", label: "About and source code" },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];
const LAST_SECTION = "mathcanvas-settings-section";

/** The section last used in this visit (sessionStorage), else the first. */
function lastSection(): SectionId {
  try {
    const saved = sessionStorage.getItem(LAST_SECTION);
    if (SECTIONS.some((s) => s.id === saved)) return saved as SectionId;
  } catch {
    /* storage can be unavailable */
  }
  return "look";
}

/**
 * Settings, in Direction C (docs/dialogs-plan.md, Step 1; the design canvas's Settings): the sections down the
 * left, one at a time on the right, no Save button (every change applies at once). Up and Down move between
 * the sections, Enter opens one, Tab goes into it. On a phone the list is the first screen and a section opens
 * over it, with Back.
 */
export function SettingsDialog({
  open,
  onClose,
  onShortcuts,
}: {
  open: boolean;
  onClose(): void;
  /** "See all shortcuts" in Keys and shortcuts: the app closes Settings and opens the shortcuts dialog. */
  onShortcuts?(): void;
}) {
  const settings = useSettings();
  const phone = useMediaQuery("(width < 48rem)");
  const [section, setSection] = useState<SectionId>(lastSection);
  // On a phone: whether a section is open over the list.
  const [sectionOpen, setSectionOpen] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (!open) setSectionOpen(false);
  }
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const current = SECTIONS.find((s) => s.id === section)!;
  const choose = (id: SectionId) => {
    setSection(id);
    setSectionOpen(true);
    try {
      sessionStorage.setItem(LAST_SECTION, id);
    } catch {
      /* storage can be unavailable */
    }
  };
  const onNavKey = (e: KeyboardEvent, index: number) => {
    const last = SECTIONS.length - 1;
    const to =
      e.key === "ArrowDown"
        ? (index + 1) % SECTIONS.length
        : e.key === "ArrowUp"
          ? (index + last) % SECTIONS.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? last
              : -1;
    if (to < 0) return;
    e.preventDefault();
    items.current[to]?.focus();
  };

  return (
    <Dialog open={open} onClose={onClose} title="Settings" size="lg" bare closeOnBackdrop>
      {({ titleId, close }) => {
        const showList = !phone || !sectionOpen;
        const showSection = !phone || sectionOpen;
        const closeButton = <CloseButton aria-label="Close settings" onClick={close} />;
        return (
          <div className="grid min-h-0 flex-1 md:grid-cols-[13.75rem_minmax(0,1fr)]">
            {showList ? (
              <nav
                aria-label="Settings sections"
                className="flex min-h-0 flex-col gap-0.5 overflow-y-auto border-0 border-e border-solid border-line bg-surface p-2.5"
              >
                <div className="mb-3.5 flex items-center justify-between ps-3">
                  <h2 id={titleId} className="m-0 text-(length:--mc-text-lg) font-bold">
                    Settings
                  </h2>
                  {phone ? closeButton : null}
                </div>
                {SECTIONS.map((s, i) => {
                  const here = s.id === section;
                  return (
                    <button
                      key={s.id}
                      ref={(el) => {
                        items.current[i] = el;
                      }}
                      type="button"
                      tabIndex={here ? 0 : -1}
                      aria-current={here ? "page" : undefined}
                      onClick={() => choose(s.id)}
                      onKeyDown={(e) => onNavKey(e, i)}
                      className={`relative flex min-h-(--mc-size-target) w-full items-center rounded-(--mc-radius) border-0 px-3 text-start font-sans text-(length:--mc-text-base) text-fg ${
                        here && !phone
                          ? "bg-selected font-bold before:absolute before:inset-y-1.5 before:start-0 before:w-[3px] before:rounded-sm before:bg-accent"
                          : "bg-transparent hover:bg-surface-2"
                      }`}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </nav>
            ) : null}
            {showSection ? (
              <div className="flex min-h-0 min-w-0 flex-col overflow-y-auto">
                {/* On a phone the list (with the visible title) is behind the section: keep the dialog named. */}
                {showList ? null : (
                  <h2 id={titleId} className="sr-only">
                    Settings
                  </h2>
                )}
                <header className="@container ps-7 pe-4 pt-4 pb-2 max-md:ps-3">
                  {/* On a phone with large text the title goes under Back and Close. */}
                  <div className="flex flex-wrap items-center justify-between gap-[max(0.5rem,var(--mc-size-gap))]">
                    {phone ? (
                      <Button icon={<ArrowLeft size={20} />} onClick={() => setSectionOpen(false)}>
                        Back
                      </Button>
                    ) : null}
                    <h3
                      className={`m-0 min-w-0 flex-1 text-(length:--mc-text-lg) font-bold ${phone ? "@max-[18rem]:order-last @max-[18rem]:basis-full" : ""}`}
                    >
                      {current.label}
                    </h3>
                    {closeButton}
                  </div>
                </header>
                <div className="flex min-h-40 flex-1 flex-col gap-5 overflow-y-auto px-7 pt-2 pb-6 max-md:px-4">
                  <SectionBody id={section} open={open} onShortcuts={onShortcuts} />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-0 border-t border-solid border-line px-7 py-3 text-(length:--mc-text-sm) text-muted max-md:px-4">
                  <span>Changes apply straight away and are saved on this device.</span>
                  <Button onClick={settings.reset}>Reset to defaults</Button>
                </div>
              </div>
            ) : null}
          </div>
        );
      }}
    </Dialog>
  );
}

function SectionBody({ id, open, onShortcuts }: { id: SectionId; open: boolean; onShortcuts?(): void }) {
  const settings = useSettings();
  switch (id) {
    case "look":
      return (
        <Section>
          <Segment<ThemeSetting>
            legend="Colors"
            value={settings.theme}
            onChange={(theme) => settings.update({ theme })}
            options={[
              { value: "system", label: "Match my device" },
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
              { value: "high-contrast", label: "High contrast" },
            ]}
            caption="High contrast is white and yellow on black."
          />
          <Segment<number>
            legend="Text size"
            value={settings.textScale}
            onChange={(textScale) => settings.update({ textScale })}
            options={TEXT_SCALES.map((s) => ({ value: s, label: `${Math.round(s * 100)}%` }))}
          />
          <Segment<FontSetting>
            legend="Font"
            value={settings.font}
            onChange={(font) => settings.update({ font })}
            options={[
              {
                value: "hyperlegible",
                label: "Atkinson Hyperlegible",
                style: { fontFamily: '"Atkinson Hyperlegible", sans-serif' },
              },
              {
                value: "opendyslexic",
                label: "OpenDyslexic",
                style: { fontFamily: '"OpenDyslexic", sans-serif' },
              },
              { value: "system", label: "My device's font", style: { fontFamily: "system-ui, sans-serif" } },
            ]}
          />
          <Segment<MotionSetting>
            legend="Motion"
            value={settings.motion}
            onChange={(motion) => settings.update({ motion })}
            options={[
              { value: "system", label: "Match my device" },
              { value: "reduce", label: "Reduce motion" },
              { value: "full", label: "Allow motion" },
            ]}
            caption="Reduce motion stops animated zooming and scrolling."
          />
          <Switch
            label="Color-coded terms"
            description="Like terms look alike (3x and 5x the same color and line), and each side of an equation has its own pale tint. Every kind of term also has a line, so color is never the only cue."
            checked={settings.colorTerms}
            onCheckedChange={(colorTerms) => settings.update({ colorTerms })}
          />
          <Switch
            label="Snap to grid"
            description="Objects land on the board's gridlines as you move, draw, resize or nudge them (arrow keys move one grid step). Works only while the grid is shown (right-click the board, or Ctrl + '). Hold Alt to turn it off for one drag."
            checked={settings.snapToGrid}
            onCheckedChange={(snapToGrid) => settings.update({ snapToGrid })}
          />
          <Switch
            label="Show wires"
            description="The dashed wires between connected points. Turn off to see less on the board; the connections still work."
            checked={settings.showWires}
            onCheckedChange={(showWires) => settings.update({ showWires })}
          />
          <Switch
            label="Show wire letters"
            description="A letter at each end of a wire, so matching ends are clear where wires cross."
            checked={settings.showWireLetters}
            onCheckedChange={(showWireLetters) => settings.update({ showWireLetters })}
          />
          <Divider />
          <Switch
            label="Accessible sizes"
            description="Buttons 56 px and 8 px apart, with names under every tool. Also in the gear (Settings) menu."
            checked={settings.buttonSize !== "compact"}
            onCheckedChange={(on) => settings.update({ buttonSize: on ? "accessible" : "compact" })}
          />
          {settings.buttonSize !== "compact" ? (
            <div className="ps-6">
              <Switch
                label="Largest (64 px)"
                description="For eye gaze, a head pointer or a switch."
                checked={settings.buttonSize === "largest"}
                onCheckedChange={(on) => settings.update({ buttonSize: on ? "largest" : "accessible" })}
              />
            </div>
          ) : null}
          <p className="m-0 text-(length:--mc-text-sm) text-muted">
            The font setting changes the menus and outline. Text on the canvas uses Nunito.
          </p>
        </Section>
      );
    case "reading":
      return <ReadingSettings />;
    case "voice":
      return (
        <Section>
          <Switch
            label="Voice commands"
            description="Say “add equation”, “plot y equals x squared”, “undo” or “done” (say “what can I say” for the list). Off, everything you say is typed."
            checked={settings.voiceCommands}
            onCheckedChange={(voiceCommands) => settings.update({ voiceCommands })}
          />
          <Switch
            label="Hold Shift + Space to talk"
            description="Talk without reaching for the mic button, even while typing in a box. Turn off if you use speech recognition software."
            checked={settings.voiceShortcut}
            onCheckedChange={(voiceShortcut) => settings.update({ voiceShortcut })}
          />
          <Switch
            label="Tap to start and stop the mic"
            description="Press the mic (or Shift + Space) once to listen and again to stop, instead of holding it."
            checked={settings.voiceTap}
            onCheckedChange={(voiceTap) => settings.update({ voiceTap })}
          />
          <Divider />
          <MicrophoneSettings open={open} />
          <p className="m-0 text-(length:--mc-text-sm) text-muted">
            Voice input uses your browser's speech recognition. Chrome and Edge send what you say to Google or Microsoft
            to turn it into words, and Safari may send it to Apple. The microphone is on only while voice input is
            listening or you are testing it, and nothing is sent during a test.
          </p>
        </Section>
      );
    case "keys":
      return (
        <Section>
          <Switch
            label="Single-letter tool shortcuts"
            description="Press a tool's first letter to pick it, like R for Rectangle. Turn off if you use speech recognition or press letters by accident."
            checked={settings.letterShortcuts}
            onCheckedChange={(letterShortcuts) => settings.update({ letterShortcuts })}
          />
          <Switch
            label="Key hints"
            description="A quiet line at the top of the board saying how to use the tool or editor you're in. Turn off if you know the keys."
            checked={settings.keyHints}
            onCheckedChange={(keyHints) => settings.update({ keyHints })}
          />
          <Segment<"auto" | "standard" | "big">
            legend="On-screen math keyboard"
            value={settings.mathKeyboard}
            onChange={(mathKeyboard) => settings.update({ mathKeyboard })}
            options={[
              { value: "auto", label: "Automatic" },
              { value: "standard", label: "Standard" },
              { value: "big", label: "Big keys" },
            ]}
            caption={
              settings.mathKeyboard === "big"
                ? "Big keys: a large keyboard laid out like a real one, with ABC, 123 and Math tabs, one-tap fraction, exponent, square root and brackets, and (while solving) a key for each step. It also types into text boxes, and a switch or dwell can press every key."
                : settings.mathKeyboard === "standard"
                  ? "Standard: the keyboard that comes with the math box, even with switch scanning or dwell on."
                  : "Automatic: the big keys come up when switch scanning or dwell is on; otherwise the keyboard that comes with the math box."
            }
          />
          <Switch
            label="Suggestions above the big keyboard"
            description="A row above the big keys that offers the closing bracket, the likely next symbol and, while solving, the next step. Worked out on this device by simple rules, nothing is stored or sent. Needs the big keys."
            checked={settings.mathSuggestions}
            onCheckedChange={(mathSuggestions) => settings.update({ mathSuggestions })}
          />
          {onShortcuts ? (
            <div>
              <Button icon={<Keyboard size={20} />} onClick={onShortcuts}>
                See all shortcuts
              </Button>
            </div>
          ) : null}
        </Section>
      );
    case "drawing":
      return (
        <Section>
          <Switch
            label="Only a stylus draws"
            description="After you use a stylus, fingers move and zoom the board instead of drawing, so a hand resting on the screen leaves no marks. Off, fingers always draw."
            checked={settings.stylusOnly}
            onCheckedChange={(stylusOnly) => settings.update({ stylusOnly })}
          />
          <Segment<number>
            legend="Ignore a repeated press"
            value={settings.repeatGuardMs}
            onChange={(repeatGuardMs) => settings.update({ repeatGuardMs })}
            options={REPEAT_GUARDS}
            caption="For a tremor or a switch that bounces: a second press on the same button within this time is ignored."
          />
          <Divider />
          <Switch
            label="Dwell to click"
            description="Rest the pointer on a button, a menu item or an object to press it. For eye gaze, a head pointer or a mouse that can't click. Dwell never draws."
            checked={settings.dwell}
            onCheckedChange={(dwell) => settings.update({ dwell })}
          />
          <Segment<number>
            legend="How long to rest"
            value={settings.dwellMs}
            onChange={(dwellMs) => settings.update({ dwellMs })}
            options={DWELL_TIMES}
            caption="A ring fills while it waits. Move away to cancel."
          />
        </Section>
      );
    case "sounds":
      return (
        <Section>
          <Segment<number>
            legend="How long a graph takes to play"
            value={settings.graphSoundSeconds}
            onChange={(graphSoundSeconds) => settings.update({ graphSoundSeconds })}
            options={GRAPH_SOUND_LENGTHS}
          />
          <Switch
            label="Say each point aloud while exploring a graph"
            description="Uses the reading voice. Turn off if a screen reader already reads them."
            checked={settings.sayPoints}
            onCheckedChange={(sayPoints) => settings.update({ sayPoints })}
          />
          <p className="m-0 text-(length:--mc-text-sm) text-muted">
            Graph sounds are made on this device and only play when you press Play or explore a graph.
          </p>
        </Section>
      );
    case "geometry":
      return (
        <Section>
          <Segment<GeometryMeasurements>
            legend="Show measurements on new shapes"
            value={settings.geometryMeasurements}
            onChange={(geometryMeasurements) => settings.update({ geometryMeasurements })}
            options={[
              { value: "ready", label: "Ready-made shapes" },
              { value: "all", label: "All new shapes" },
              { value: "none", label: "No new shapes" },
            ]}
            caption="Ready-made shapes leaves out polygons drawn corner by corner."
          />
          <Switch
            label="Snap angles near 90 degrees to right angles"
            description="While dragging a corner, an angle within 2 degrees of 90 becomes exactly 90."
            checked={settings.snapRightAngles}
            onCheckedChange={(snapRightAngles) => settings.update({ snapRightAngles })}
          />
        </Section>
      );
    case "solving":
      return (
        <Section>
          <p className="m-0 text-(length:--mc-text-sm) text-muted">For teachers. These will move to class settings.</p>
          <Switch
            label="Show right or wrong marks"
            description="A green check or a red X beside each line of a step-by-step solution. Off, Check still accepts the line and shows no mark."
            checked={settings.solveMarks}
            onCheckedChange={(solveMarks) => settings.update({ solveMarks })}
          />
          <Switch
            label="Allow hints"
            description="A Hint button that says where to look, then the move to make, then the next line. Off, there is no Hint button or hint line."
            checked={settings.solveHints}
            onCheckedChange={(solveHints) => settings.update({ solveHints })}
          />
        </Section>
      );
    case "scanning":
      return <ScanningSettings />;
    case "profiles":
      return <ProfilesSettings />;
    case "privacy":
      return (
        <Section>
          <p className="m-0">
            MathCanvas has no tracking and no ads. The board you use without signing in is saved only in this browser,
            on this device. Use <strong>Save file</strong> to keep a copy or move it to another device.
          </p>
          <p className="m-0">
            In a class you are signed in to, class work is also kept on MathCanvas's server, and so are a teacher's My
            boards.{" "}
            <a href="/class/about-for-schools" target="_blank" rel="noopener" className="text-accent underline">
              What is stored and who can see it (opens in a new tab)
            </a>
          </p>
          <p className="m-0">
            Reading aloud with an online voice sends the words being read to the maker of your browser (Google or
            Microsoft). The voice picked by default can be an online one. A voice marked "on this device" does not send
            them.
          </p>
          <p className="m-0">
            Voice input sends what you say to the maker of your browser while the mic is on: Google or Microsoft in
            Chrome and Edge, and Safari may send it to Apple.
          </p>
        </Section>
      );
    case "about":
      return (
        <Section>
          <p className="m-0">
            MathCanvas is free software, released under the GNU Affero General Public License, version 3 or any later
            version. You can read, run and change its source code.
          </p>
          <p className="m-0">
            <a
              href="https://github.com/tpayne14/mathcanvas"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-accent underline"
            >
              Source code (opens in a new tab)
            </a>
          </p>
          <p className="m-0">
            <a
              href="https://github.com/tpayne14/mathcanvas/blob/main/LICENSE"
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent underline"
            >
              The license (opens in a new tab)
            </a>
          </p>
        </Section>
      );
  }
}

function ReadingSettings() {
  const settings = useSettings();
  const voices = useVoices();
  const speedId = useId();
  const voiceId = useId();
  const voiceNoteId = useId();
  const supported = speechSupported();
  const automatic = chooseVoice(voices, "");
  const current = chooseVoice(voices, settings.voiceURI);
  const online = voices.filter(isOnlineVoice);
  const onDevice = voices.filter((v) => !isOnlineVoice(v));
  const voiceName = (v: SpeechSynthesisVoice) => `${v.name} (${v.lang})`;
  return (
    <Section>
      {!supported ? (
        <p className="font-semibold">This browser can't read aloud. Chrome, Edge and Safari can.</p>
      ) : (
        <>
          <div className="flex flex-col gap-1">
            <label htmlFor={speedId} className="text-(length:--mc-text-sm) text-muted">
              Speed: {settings.speechRate}×
            </label>
            <input
              id={speedId}
              type="range"
              min={0.5}
              max={2}
              step={0.25}
              value={settings.speechRate}
              aria-valuetext={`${settings.speechRate} times normal speed`}
              onChange={(e) => settings.update({ speechRate: Number(e.target.value) })}
              className="mc-range"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={voiceId} className="text-(length:--mc-text-sm) text-muted">
              Voice
            </label>
            <select
              id={voiceId}
              value={settings.voiceURI}
              aria-describedby={voiceNoteId}
              onChange={(e) => settings.update({ voiceURI: e.target.value })}
              className="min-h-(--mc-size-target) w-full rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border bg-bg px-2.5 text-(length:--mc-text-base) text-fg"
            >
              <option value="">{automatic ? `Most natural: ${automatic.name}` : "Most natural voice available"}</option>
              {online.length ? (
                <optgroup label="Online voices">
                  {online.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {voiceName(v)}, online
                    </option>
                  ))}
                </optgroup>
              ) : null}
              {onDevice.length ? (
                <optgroup label="Voices on this device">
                  {onDevice.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {voiceName(v)}, on this device
                    </option>
                  ))}
                </optgroup>
              ) : null}
            </select>
            <p id={voiceNoteId} className="text-sm text-muted">
              {current && isOnlineVoice(current)
                ? `${current.name} is an online voice: the words being read are sent to ${voiceProvider(current)} to turn them into speech. Without the internet, a voice on this device reads instead.`
                : "This voice works on this device: nothing is sent anywhere."}
            </p>
          </div>
          <Switch
            label="Highlight each word as it's read"
            checked={settings.highlightWords}
            onCheckedChange={(highlightWords) => settings.update({ highlightWords })}
          />
          <div>
            <Button
              icon={<Volume2 size={20} />}
              onClick={() =>
                speak("This is how reading aloud sounds.", {
                  rate: settings.speechRate,
                  voiceURI: settings.voiceURI,
                })
              }
            >
              Try it
            </Button>
          </div>
          <p className="text-sm text-muted">
            Reading aloud uses your browser's voices. Nothing plays until you press a Read button. Some voices don't say
            which word they're on; for those, the highlight follows an estimate of the timing.
          </p>
        </>
      )}
    </Section>
  );
}

const SENSITIVITIES: readonly { value: MicSensitivity; label: string; hint: string }[] = [
  { value: "normal", label: "Normal", hint: "For a headset, or if other voices in the room come through" },
  { value: "high", label: "High", hint: "For speaking close to the computer" },
  { value: "highest", label: "Highest", hint: "The default: hears a quiet voice from your seat at a laptop" },
];

/** The microphones on this device, listed again when one is plugged in or their names become available. */
function useMicrophones(): [MicrophoneChoice[], () => void] {
  const [microphones, setMicrophones] = useState<MicrophoneChoice[]>([]);
  const refresh = useCallback(() => {
    listMicrophones().then(setMicrophones, () => setMicrophones([]));
  }, []);
  useEffect(() => {
    if (!microphoneSupported()) return;
    refresh();
    const devices = navigator.mediaDevices;
    devices.addEventListener("devicechange", refresh);
    return () => devices.removeEventListener("devicechange", refresh);
  }, [refresh]);
  return [microphones, refresh];
}

function MicrophoneSettings({ open }: { open: boolean }) {
  const settings = useSettings();
  const tuned = useVoice((s) => s.tunedMic);
  const [microphones, refresh] = useMicrophones();
  const micId = useId();
  const micNoteId = useId();
  if (!speechInputSupported() || !microphoneSupported()) return null;
  if (tuned === false) {
    return (
      <p className="text-sm text-muted" data-testid="mic-untuned">
        This browser's speech recognition listens to the microphone itself, so MathCanvas can't turn it up. If you have
        to get close for it to hear you, turn the microphone up in your device's sound settings.
      </p>
    );
  }
  const missing =
    settings.micDeviceId !== "" && microphones.length > 0 && !microphones.some((m) => m.id === settings.micDeviceId);
  return (
    <>
      <div className="flex flex-col gap-1">
        <label htmlFor={micId} className="text-(length:--mc-text-sm) text-muted">
          Microphone
        </label>
        <select
          id={micId}
          value={settings.micDeviceId}
          aria-describedby={microphones.length ? undefined : micNoteId}
          onChange={(e) => settings.update({ micDeviceId: e.target.value })}
          className="min-h-(--mc-size-target) w-full rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border bg-bg px-2.5 text-(length:--mc-text-base) text-fg"
        >
          <option value="">The browser's default microphone</option>
          {microphones.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
          {missing ? (
            <option value={settings.micDeviceId}>A microphone that isn't plugged in (using the default)</option>
          ) : null}
        </select>
        {microphones.length ? null : (
          <p id={micNoteId} className="text-sm text-muted">
            Your microphones are listed here once MathCanvas is allowed to use one: hold the mic, or test it below.
          </p>
        )}
      </div>
      <Segment<MicSensitivity>
        legend="Mic sensitivity"
        value={settings.micSensitivity}
        onChange={(micSensitivity) => settings.update({ micSensitivity })}
        options={SENSITIVITIES}
        caption={SENSITIVITIES.find((o) => o.value === settings.micSensitivity)?.hint}
      />
      <MicTest open={open} onOpened={refresh} />
      <p className="m-0 text-(length:--mc-text-sm) text-muted">
        MathCanvas turns on your browser's automatic volume and noise reduction for the microphone, and Mic sensitivity
        turns it up further. If it still can't hear you, turn the microphone up in your device's sound settings.
      </p>
    </>
  );
}

type Verdict = "silent" | "quiet" | "loud";

/** What to try when the test can't hear the student well: sensitivity first, until it's as high as it goes. */
function quietTip(sensitivity: MicSensitivity): string {
  return sensitivity === "highest"
    ? "move closer, or choose another microphone."
    : "move closer, or turn Mic sensitivity up.";
}

function verdictText(verdict: Verdict, sensitivity: MicSensitivity): string {
  if (verdict === "silent") return "Say something to see how loud you come through.";
  return verdict === "quiet" ? `Too quiet: ${quietTip(sensitivity)}` : "Loud enough.";
}

/** Below this, the test is waiting for the student to speak. */
const SILENT_LEVEL = 0.15;

/** Opens the microphone as voice input would, and shows how loud the student comes through. */
function MicTest({ open, onOpened }: { open: boolean; onOpened(): void }) {
  const deviceId = useSettings((s) => s.micDeviceId);
  const sensitivity = useSettings((s) => s.micSensitivity);
  const [testing, setTesting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [verdict, setVerdict] = useState<Verdict>("silent");
  const mic = useRef<Microphone | null>(null);
  const active = testing && open;

  // Closing Settings ends the test.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (!open) setTesting(false);
  }

  // Opened again when the microphone or sensitivity changes, so the test hears what voice input would.
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let opened: Microphone | null = null;
    openMicrophone({ deviceId, sensitivity }).then(
      (m) => {
        if (cancelled) return m.close();
        opened = m;
        mic.current = m;
        // Allowed now, so the microphones have names.
        onOpened();
      },
      (error: unknown) => {
        if (cancelled) return;
        setProblem(microphoneProblem(error));
        setTesting(false);
      },
    );
    let recent = 0;
    const timer = window.setInterval(() => {
      recent = Math.max(mic.current?.level() ?? 0, recent * 0.8);
      setVerdict(recent < SILENT_LEVEL ? "silent" : recent < QUIET_LEVEL ? "quiet" : "loud");
    }, 250);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      opened?.close();
      mic.current = null;
      setVerdict("silent");
    };
  }, [active, deviceId, sensitivity, onOpened]);

  const stop = () => {
    const loudest = mic.current?.loudest() ?? 0;
    setTesting(false);
    announce(
      loudest >= QUIET_LEVEL
        ? "Test stopped. You came through loud enough."
        : `Test stopped. You came through too quietly. To fix it, ${quietTip(sensitivity)}`,
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          icon={<Mic size={20} />}
          data-testid="mic-test"
          onClick={() => {
            if (testing) return stop();
            setProblem(null);
            setTesting(true);
          }}
        >
          {testing ? "Stop the test" : "Test the microphone"}
        </Button>
        {active ? <MicMeter level={() => mic.current?.level() ?? 0} /> : null}
      </div>
      {active ? (
        <p className="text-sm" data-testid="mic-test-verdict">
          {verdictText(verdict, sensitivity)}
        </p>
      ) : null}
      {problem ? (
        <p className="text-sm font-semibold text-danger" role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

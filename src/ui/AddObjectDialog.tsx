import type { MathfieldElement } from "mathlive";
import {
  BookOpen,
  Braces,
  Calculator,
  Frame as FrameIcon,
  Grid2x2,
  FileUp,
  Image as ImageIcon,
  Layers,
} from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { DEFAULT_BOX_SIZE, DEFAULT_GEOMETRY_SIZE, DEFAULT_GRAPH_SIZE, DEFAULT_LINE_LENGTH } from "../doc/factories";
import { TEMPLATES, templateInfo, type TemplateId } from "../doc/templates";
import { WORKSHEET_MAX_BYTES, WORKSHEET_MAX_SHEETS, worksheetRefusal } from "../doc/worksheet";
import type { Point, ShapeKind } from "../doc/types";
import { useSettings } from "../settings/settings";
import { Button, Dialog, Field } from "./base";
import { GlossarySearch } from "./glossary/GlossarySearch";
import { searchGlossary } from "./glossary/glossaryState";
import { MathField } from "./math/MathField";
import { boardSize, readPicture } from "./pictures";
import { TOOL_INFO } from "./tools";

export type AddKind =
  | "text"
  | "note"
  | "glossaryCard"
  | "equation"
  | "system"
  | "graph"
  | "numberLine"
  | "geometry"
  | "picture"
  | "table"
  | "tiles"
  | "gridMath"
  | "calculator"
  | "frame"
  | "template"
  | "worksheet"
  | ShapeKind;

/** The tiles, in the Design canvas's order, then Picture (which the canvas leaves out but the dialog keeps). */
const KINDS: { value: AddKind; label: string; adds: string; icon: ReactNode }[] = [
  { value: "rectangle", label: "Rectangle", adds: "rectangle", icon: TOOL_INFO.rectangle.icon },
  { value: "ellipse", label: "Oval", adds: "oval", icon: TOOL_INFO.ellipse.icon },
  { value: "diamond", label: "Diamond", adds: "diamond", icon: TOOL_INFO.diamond.icon },
  { value: "line", label: "Line", adds: "line", icon: TOOL_INFO.line.icon },
  { value: "arrow", label: "Arrow", adds: "arrow", icon: TOOL_INFO.arrow.icon },
  { value: "text", label: "Text", adds: "text", icon: TOOL_INFO.text.icon },
  { value: "note", label: "Note", adds: "sticky note", icon: TOOL_INFO.note.icon },
  { value: "equation", label: "Formula", adds: "formula", icon: TOOL_INFO.formula.icon },
  { value: "system", label: "System of equations", adds: "system of equations", icon: <Braces size={20} /> },
  { value: "graph", label: "Graph", adds: "graph", icon: TOOL_INFO.graph.icon },
  { value: "numberLine", label: "Number line", adds: "number line", icon: TOOL_INFO.numberLine.icon },
  { value: "table", label: "Table", adds: "table", icon: TOOL_INFO.table.icon },
  { value: "tiles", label: "Algebra tiles", adds: "algebra tiles", icon: <Grid2x2 size={20} /> },
  { value: "gridMath", label: "Grid math", adds: "grid math", icon: TOOL_INFO.gridMath.icon },
  { value: "calculator", label: "Calculator", adds: "calculator", icon: <Calculator size={20} /> },
  { value: "geometry", label: "Geometry", adds: "geometry", icon: TOOL_INFO.geometry.icon },
  { value: "frame", label: "Frame", adds: "frame", icon: <FrameIcon size={20} /> },
  { value: "glossaryCard", label: "Glossary card", adds: "glossary card", icon: <BookOpen size={20} /> },
  { value: "picture", label: "Picture", adds: "picture", icon: <ImageIcon size={20} /> },
  // A teacher's: it goes on the locked background (Track D, step D3).
  { value: "template", label: "Template", adds: "template", icon: <Layers size={20} /> },
  // A teacher's: a PDF or picture becomes pages with the sheet on each page's locked background (Track E, step E1).
  { value: "worksheet", label: "Worksheet", adds: "worksheet", icon: <FileUp size={20} /> },
];

export interface AddRequest {
  kind: AddKind;
  /** Text: the words. Shapes: the words on them. Pictures: the description (alt text). */
  text: string;
  /** Pictures: the picture, as a data: URL. */
  src: string;
  /** Equations: the equation. Graphs: the first function (may be empty). Systems: the first equation (may be empty). */
  latex: string;
  /** Glossary cards: the glossary word (its `word`). */
  term?: string;
  /** Systems: the second equation (may be empty). */
  latex2?: string;
  position: Point;
  /** Boxes and graphs: width and height. Lines: the end point relative to the start. */
  size: { width: number; height: number };
  /** Templates: which one, put on the locked background. */
  template?: TemplateId;
  /** Worksheets: the PDF or picture chosen. */
  file?: File;
}

export interface AddObjectDialogProps {
  open: boolean;
  onClose(): void;
  onAdd(request: AddRequest): void;
  /** Where new objects go if the student doesn't say: the middle of the visible board. */
  defaultPosition: Point;
}

const TEXT_AREA =
  "min-h-(--mc-size-target) w-full rounded-(--mc-radius-md) border-(length:--mc-border-width) border-solid border-border bg-bg px-3 py-2 text-(length:--mc-text-base) text-fg";

const FORM_ID = "add-object-form";

/**
 * Put anything on the board by numbers, without dragging (docs/dialogs-plan.md, step 3; the design canvas's
 * Add object): the kinds as a grid of tiles, then the fields that kind needs, then a button that names what
 * it adds.
 */
export function AddObjectDialog({ open, onClose, onAdd, defaultPosition }: AddObjectDialogProps) {
  const [adds, setAdds] = useState("text");
  return (
    <Dialog
      open={open}
      title="Add object"
      onClose={onClose}
      className="max-md:!h-dvh max-md:!max-h-none max-md:!w-screen max-md:!max-w-none max-md:!rounded-none md:!w-[min(44rem,calc(100vw-2rem))]"
      footer={
        <>
          <Button variant="quiet" size="key" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={FORM_ID} variant="primary" size="key">
            Add the {adds}
          </Button>
        </>
      }
    >
      {open ? <AddForm onAdd={onAdd} defaultPosition={defaultPosition} onKind={setAdds} /> : null}
    </Dialog>
  );
}

/**
 * A file choice that looks like a button, not the browser's grey "Choose file" strip: the real input is
 * hidden but still reached by Tab and by assistive tech (its label is the button's words), and the chosen
 * file's name shows beside it. Cancelling the system picker changes nothing.
 */
function FilePick({
  id,
  label,
  accept,
  fileName,
  onFile,
}: {
  id: string;
  label: string;
  accept: string;
  fileName: string | undefined;
  onFile(file: File | undefined): void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <input
        id={id}
        type="file"
        accept={accept}
        className="peer sr-only"
        onChange={(e) => onFile(e.target.files?.[0])}
      />
      <label
        htmlFor={id}
        className="inline-flex min-h-(--mc-size-target-key) cursor-pointer items-center gap-2 rounded-(--mc-radius) border border-solid border-border bg-bg px-4 text-fg hover:bg-surface-2 peer-focus-visible:outline-(length:--mc-focus-width) peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus"
      >
        <FileUp size={20} aria-hidden="true" />
        {label}
      </label>
      <span className="min-w-0 truncate text-muted" data-testid="chosen-file">
        {fileName ?? "No file chosen"}
      </span>
    </div>
  );
}

function AddForm({
  onAdd,
  defaultPosition,
  onKind,
}: Pick<AddObjectDialogProps, "onAdd" | "defaultPosition"> & { onKind(adds: string): void }) {
  const textId = useId();
  const [kind, setKind] = useState<AddKind>("text");
  // The form starts fresh as Text each time the dialog opens, so the button's words must start there too.
  useEffect(() => {
    onKind("text");
    // Focus goes to the chosen tile, so the focus ring and the chosen fill are on the same one.
    const frame = requestAnimationFrame(() => document.getElementById("add-kind-text")?.focus());
    return () => cancelAnimationFrame(frame);
  }, [onKind]);
  const [text, setText] = useState("");
  const [latex, setLatex] = useState("");
  const mathField = useRef<MathfieldElement | null>(null);
  const secondField = useRef<MathfieldElement | null>(null);
  const [second, setSecond] = useState("");
  const [x, setX] = useState(String(Math.round(defaultPosition.x)));
  const [y, setY] = useState(String(Math.round(defaultPosition.y)));
  const [width, setWidth] = useState(String(DEFAULT_BOX_SIZE.width));
  const [height, setHeight] = useState(String(DEFAULT_BOX_SIZE.height));
  const [endX, setEndX] = useState(String(Math.round(defaultPosition.x + DEFAULT_LINE_LENGTH)));
  const [endY, setEndY] = useState(String(Math.round(defaultPosition.y)));
  const [error, setError] = useState("");
  // Glossary cards: what is typed in the word search.
  const [term, setTerm] = useState("");
  const [template, setTemplate] = useState<TemplateId>("coordinatePlane");
  // Templates make what a student can't remove, so they are a teacher's to add.
  const teacher = useSettings((s) => s.mode) === "teacher";
  const kinds = teacher ? KINDS : KINDS.filter((k) => k.value !== "template" && k.value !== "worksheet");
  const [worksheet, setWorksheet] = useState<File | null>(null);
  const [picture, setPicture] = useState<{ src: string; width: number; height: number; name: string } | null>(null);
  const fileId = useId();

  const isLine = kind === "arrow" || kind === "line";
  const isMath = kind === "equation" || kind === "system" || kind === "graph" || kind === "numberLine";
  const isPicture = kind === "picture";
  const isBox =
    !isLine &&
    kind !== "text" &&
    kind !== "note" &&
    kind !== "glossaryCard" &&
    kind !== "equation" &&
    kind !== "system" &&
    kind !== "table" &&
    kind !== "tiles" &&
    kind !== "gridMath" &&
    kind !== "calculator" &&
    kind !== "template" &&
    kind !== "worksheet" &&
    !isPicture;

  const choosePicture = async (file: File | undefined) => {
    setPicture(null);
    if (!file) return;
    try {
      const read = await readPicture(file);
      setPicture({ ...read, name: file.name });
      setError("");
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : String(problem));
    }
  };

  const chooseKind = (next: AddKind) => {
    // Swap in sensible default sizes unless the student already typed their own.
    const defaults = [DEFAULT_BOX_SIZE, DEFAULT_GRAPH_SIZE, DEFAULT_GEOMETRY_SIZE].map((s) =>
      [String(s.width), String(s.height)].join(),
    );
    if (defaults.includes([width, height].join())) {
      const size =
        next === "graph" ? DEFAULT_GRAPH_SIZE : next === "geometry" ? DEFAULT_GEOMETRY_SIZE : DEFAULT_BOX_SIZE;
      setWidth(String(size.width));
      setHeight(String(size.height));
    }
    setKind(next);
    onKind(KINDS.find((k) => k.value === next)!.adds);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const nums = [x, y, width, height, endX, endY].map(Number);
    if (nums.some((n) => !Number.isFinite(n))) {
      setError("Every number box needs a number.");
      return;
    }
    const [px, py, w, h, ex, ey] = nums as [number, number, number, number, number, number];
    // The field itself, not the last render: keys typed just before Enter may
    // not have reached the state yet on a busy computer, and would be lost.
    const first = isMath ? (mathField.current?.value ?? latex) : latex;
    const typed2 = secondField.current?.value ?? second;
    const typed = first;
    if (kind === "glossaryCard") {
      const first = searchGlossary(term)[0];
      if (!term.trim() || !first) {
        setError("Type a word and choose it from the list.");
        return;
      }
      onAdd({
        kind,
        text: "",
        src: "",
        latex: "",
        term: first.word,
        position: { x: px, y: py },
        size: { width: w, height: h },
      });
      return;
    }
    if (kind === "text" && !text.trim()) {
      setError("Type the text you want to add.");
      return;
    }
    if (kind === "equation" && !typed.trim()) {
      setError("Type the equation you want to add.");
      return;
    }
    if (isPicture && !picture) {
      setError("Choose the picture file to add.");
      return;
    }
    if (kind === "worksheet" && !worksheet) {
      setError("Choose the worksheet file to bring in: a PDF or a picture.");
      return;
    }
    if (kind === "worksheet" && worksheet) {
      const why = worksheetRefusal(worksheet);
      if (why) {
        setError(why);
        return;
      }
    }
    if (isBox && (w <= 0 || h <= 0)) {
      setError("Width and height must be more than 0.");
      return;
    }
    if (isLine && ex === px && ey === py) {
      setError("The end point must be different from the start point.");
      return;
    }
    onAdd({
      ...(kind === "worksheet" && worksheet ? { file: worksheet } : {}),
      template,
      kind,
      text,
      src: picture?.src ?? "",
      latex: typed,
      ...(kind === "system" ? { latex2: typed2 } : {}),
      position: { x: px, y: py },
      size: isLine
        ? { width: ex - px, height: ey - py }
        : picture && isPicture
          ? boardSize(picture.width, picture.height)
          : { width: w, height: h },
    });
  };

  const tileKeys = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    // From the tile that has focus (Tab can reach any of them), not from the chosen one.
    const focused = kinds.findIndex((k) => `add-kind-${k.value}` === event.currentTarget.id);
    const here = focused >= 0 ? focused : kinds.findIndex((k) => k.value === kind);
    const next = event.key === "Home" ? 0 : event.key === "End" ? kinds.length - 1 : step ? here + step : -1;
    if (next < 0 && event.key !== "Home") return;
    event.preventDefault();
    const target = kinds[(next + kinds.length) % kinds.length]!;
    chooseKind(target.value);
    requestAnimationFrame(() => document.getElementById(`add-kind-${target.value}`)?.focus());
  };

  const number = (label: string, value: string, onChange: (v: string) => void) => (
    <Field label={label} type="number" inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} />
  );

  return (
    <form id={FORM_ID} onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <div className="flex flex-col gap-2">
        <span id={`${textId}-kinds`} className="sr-only">
          What to add
        </span>
        <div
          role="radiogroup"
          aria-labelledby={`${textId}-kinds`}
          className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-7"
        >
          {kinds.map((k) => (
            <button
              key={k.value}
              id={`add-kind-${k.value}`}
              type="button"
              role="radio"
              aria-checked={kind === k.value}
              onClick={() => chooseKind(k.value)}
              onKeyDown={tileKeys}
              className="flex h-19 flex-col items-center justify-center gap-1.5 rounded-(--mc-radius) border border-solid border-line bg-bg px-0.5 text-center text-(length:--mc-text-sm) leading-tight whitespace-normal text-fg hover:bg-surface-2 aria-checked:bg-selected aria-checked:font-bold aria-checked:shadow-[inset_0_0_0_2px_var(--mc-accent)] focus-visible:outline-(length:--mc-focus-width) focus-visible:outline-offset-2 focus-visible:outline-focus [&_svg]:size-6"
            >
              <span aria-hidden="true">{k.icon}</span>
              {k.label}
            </button>
          ))}
        </div>
        <p className="m-0 text-(length:--mc-text-sm) text-muted">
          Tab or the arrow keys move between the choices; Home and End go to the first and last.
        </p>
      </div>

      {kind === "glossaryCard" ? (
        <div className="flex flex-col gap-2">
          <GlossarySearch
            query={term}
            onQuery={(q) => {
              setTerm(q);
              setError("");
            }}
            onChoose={(word) => {
              const nums = [x, y].map(Number);
              if (nums.some((n) => !Number.isFinite(n))) {
                setError("Every number box needs a number.");
                return;
              }
              onAdd({
                kind,
                text: "",
                src: "",
                latex: "",
                term: word,
                position: { x: nums[0]!, y: nums[1]! },
                size: { width: 0, height: 0 },
              });
            }}
          />
          <p className="text-muted">
            Choose a word to put its meaning, an example and a picture on the board as a card. Its bar changes the word
            later.
          </p>
        </div>
      ) : kind === "template" ? (
        <div className="flex flex-col gap-2">
          <label htmlFor={`${textId}-template`} className="text-(length:--mc-text-sm) text-muted">
            Template
          </label>
          <select
            id={`${textId}-template`}
            className={TEXT_AREA}
            value={template}
            onChange={(e) => setTemplate(e.target.value as TemplateId)}
          >
            {TEMPLATES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}: {t.structure}
              </option>
            ))}
          </select>
          <p className="text-muted">
            {templateInfo(template).name} goes on the page's locked background, under everything. Students can't move or
            delete it. Switch on Edit the background in the Settings panel (the gear) to change it.
          </p>
        </div>
      ) : kind === "worksheet" ? (
        <div className="flex flex-col gap-1">
          <FilePick
            id={`${fileId}-worksheet`}
            label="Choose a worksheet file (PDF or picture)"
            accept="application/pdf,.pdf,image/*"
            fileName={worksheet?.name}
            onFile={(file) => {
              setWorksheet(file ?? null);
              setError("");
            }}
          />
          <p className="text-muted">
            Each sheet of a PDF becomes a page of its own, named Worksheet p. 1, 2 and so on, with the sheet on the
            page's locked background. Students can't move or delete it. The file is read in this browser: nothing is
            uploaded. A PDF can have up to {WORKSHEET_MAX_SHEETS} pages and be {WORKSHEET_MAX_BYTES / (1024 * 1024)} MB.
          </p>
        </div>
      ) : kind === "geometry" ? (
        <p className="text-muted">An empty geometry object. It opens in Geometry mode to add shapes.</p>
      ) : kind === "calculator" ? (
        <p className="text-muted">
          A scientific calculator with a few lines of history. Type a sum in its details and press Enter, or press its
          keys, or say “calculate 3 times 4”.
        </p>
      ) : kind === "tiles" ? (
        <p className="text-muted">
          An empty mat for algebra tiles. Choose Edit tiles to drag 1, x and x squared tiles onto it, each positive or
          negative, and you can say “add two x tiles”.
        </p>
      ) : kind === "gridMath" ? (
        <p className="text-muted">
          A block of boxes to write math in, one term to a box. Choose Write in boxes to type in it, or say “write two x
          plus three in grid boxes”.
        </p>
      ) : kind === "table" ? (
        <p className="text-muted">
          A table of values, headed x and y, with four rows to fill in. Its details add rows and columns.
        </p>
      ) : isMath ? (
        <>
          <MathField
            label={
              kind === "system"
                ? "First equation"
                : kind === "equation"
                  ? "Formula"
                  : kind === "numberLine"
                    ? "Inequality (optional)"
                    : "Function (optional)"
            }
            value={latex}
            onInput={setLatex}
            fieldRef={(el) => {
              mathField.current = el;
            }}
            hint={
              kind === "system"
                ? "Like y = 2x + 1. Leave a box empty to type it later."
                : kind === "equation"
                  ? "Type math, like x^2 + 3x = 10, or use the math keyboard."
                  : kind === "numberLine"
                    ? "Like x > 3, or −2 ≤ x < 5."
                    : "Like y = 2x + 1. Other letters, like m in y = mx + b, become sliders."
            }
          />
          {kind === "system" ? (
            <MathField
              label="Second equation"
              value={second}
              onInput={setSecond}
              fieldRef={(el) => {
                secondField.current = el;
              }}
              hint="Like x + y = 7. A system of equations is solved step by step, and linked to a graph it plots every equation. Add more equations on the board."
            />
          ) : null}
        </>
      ) : (
        <div className="flex flex-col gap-1">
          {isPicture ? (
            <div className="mb-2 flex flex-col gap-1">
              <FilePick
                id={fileId}
                label="Choose a picture file"
                accept="image/*"
                fileName={picture?.name}
                onFile={(file) => void choosePicture(file)}
              />
              {picture ? (
                <img
                  src={picture.src}
                  alt=""
                  className="max-h-32 self-start rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border object-contain"
                />
              ) : null}
            </div>
          ) : null}
          <label htmlFor={textId} className="text-(length:--mc-text-sm) text-muted">
            {kind === "text"
              ? "Text"
              : isPicture
                ? "Description (alt text)"
                : kind === "frame"
                  ? "Name (optional)"
                  : "Text on it (optional)"}
          </label>
          <textarea id={textId} rows={2} className={TEXT_AREA} value={text} onChange={(e) => setText(e.target.value)} />
        </div>
      )}

      <div
        role="group"
        aria-label={isLine ? "Start and end points" : isBox ? "Position and size" : "Position"}
        className="grid grid-cols-2 gap-3 sm:grid-cols-4"
      >
        {number("X", x, setX)}
        {number("Y", y, setY)}
        {isLine ? (
          <>
            {number("End X", endX, setEndX)}
            {number("End Y", endY, setEndY)}
          </>
        ) : isBox ? (
          <>
            {number("Width", width, setWidth)}
            {number("Height", height, setHeight)}
          </>
        ) : null}
      </div>

      <p className="text-(length:--mc-text-sm) text-muted">
        Starts where the board's middle is now. You can move it after. X grows to the right and Y grows downward.
      </p>

      {error ? (
        <p role="alert" className="font-semibold text-danger">
          {error}
        </p>
      ) : null}
    </form>
  );
}

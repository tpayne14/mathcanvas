import type { MathfieldElement } from "mathlive";
import { useId, useRef, useState, type FormEvent } from "react";
import { DEFAULT_BOX_SIZE, DEFAULT_GEOMETRY_SIZE, DEFAULT_GRAPH_SIZE, DEFAULT_LINE_LENGTH } from "../doc/factories";
import type { Point, ShapeKind } from "../doc/types";
import { Button } from "./Button";
import { MathField } from "./math/MathField";
import { Modal } from "./Modal";
import { boardSize, readPicture } from "./pictures";

export type AddKind = "text" | "equation" | "graph" | "numberLine" | "geometry" | "picture" | "table" | ShapeKind;

const KINDS: { value: AddKind; label: string }[] = [
  { value: "text", label: "Text" },
  { value: "equation", label: "Equation" },
  { value: "graph", label: "Graph" },
  { value: "numberLine", label: "Number line" },
  { value: "geometry", label: "Geometry" },
  { value: "table", label: "Table of values" },
  { value: "picture", label: "Picture" },
  { value: "rectangle", label: "Rectangle" },
  { value: "ellipse", label: "Oval" },
  { value: "diamond", label: "Diamond" },
  { value: "arrow", label: "Arrow" },
  { value: "line", label: "Line" },
];

export interface AddRequest {
  kind: AddKind;
  /** Text: the words. Shapes: the words on them. Pictures: the description (alt text). */
  text: string;
  /** Pictures: the picture, as a data: URL. */
  src: string;
  /** Equations: the equation. Graphs: the first function (may be empty). */
  latex: string;
  position: Point;
  /** Boxes and graphs: width and height. Lines: the end point relative to the start. */
  size: { width: number; height: number };
}

export interface AddObjectDialogProps {
  open: boolean;
  onClose(): void;
  onAdd(request: AddRequest): void;
  /** Where new objects go if the student doesn't say: the middle of the visible board. */
  defaultPosition: Point;
}

const INPUT = "min-h-(--mc-target) w-full rounded-md border-2 border-border bg-bg px-2 py-1 text-base text-fg";

function NumberInput(props: { label: string; value: string; onChange(v: string): void; hint?: string }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-semibold">
        {props.label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        required
        className={INPUT}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
      />
    </div>
  );
}

/** The keyboard and switch-friendly way to put anything on the board: no dragging. */
export function AddObjectDialog({ open, onClose, onAdd, defaultPosition }: AddObjectDialogProps) {
  return (
    <Modal open={open} title="Add object" onClose={onClose}>
      {open ? <AddForm onAdd={onAdd} defaultPosition={defaultPosition} /> : null}
    </Modal>
  );
}

function AddForm({ onAdd, defaultPosition }: Pick<AddObjectDialogProps, "onAdd" | "defaultPosition">) {
  const textId = useId();
  const [kind, setKind] = useState<AddKind>("text");
  const [text, setText] = useState("");
  const [latex, setLatex] = useState("");
  const mathField = useRef<MathfieldElement | null>(null);
  const [x, setX] = useState(String(Math.round(defaultPosition.x)));
  const [y, setY] = useState(String(Math.round(defaultPosition.y)));
  const [width, setWidth] = useState(String(DEFAULT_BOX_SIZE.width));
  const [height, setHeight] = useState(String(DEFAULT_BOX_SIZE.height));
  const [endX, setEndX] = useState(String(Math.round(defaultPosition.x + DEFAULT_LINE_LENGTH)));
  const [endY, setEndY] = useState(String(Math.round(defaultPosition.y)));
  const [error, setError] = useState("");
  const [picture, setPicture] = useState<{ src: string; width: number; height: number; name: string } | null>(null);
  const fileId = useId();

  const isLine = kind === "arrow" || kind === "line";
  const isMath = kind === "equation" || kind === "graph" || kind === "numberLine";
  const isPicture = kind === "picture";
  const isBox = !isLine && kind !== "text" && kind !== "equation" && !isPicture;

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
    const typed = isMath ? (mathField.current?.value ?? latex) : latex;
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
    if (isBox && (w <= 0 || h <= 0)) {
      setError("Width and height must be more than 0.");
      return;
    }
    if (isLine && ex === px && ey === py) {
      setError("The end point must be different from the start point.");
      return;
    }
    onAdd({
      kind,
      text,
      src: picture?.src ?? "",
      latex: typed,
      position: { x: px, y: py },
      size: isLine
        ? { width: ex - px, height: ey - py }
        : picture && isPicture
          ? boardSize(picture.width, picture.height)
          : { width: w, height: h },
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <fieldset className="flex flex-col gap-2">
        <legend className="font-semibold">What to add</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {KINDS.map((k) => (
            <label
              key={k.value}
              className="flex min-h-(--mc-target) cursor-pointer items-center gap-2 rounded-md border-2 border-border px-3 has-checked:border-fg has-checked:bg-selected has-checked:font-bold"
            >
              <input
                type="radio"
                name="add-kind"
                value={k.value}
                checked={kind === k.value}
                onChange={() => chooseKind(k.value)}
                className="size-5"
              />
              {k.label}
            </label>
          ))}
        </div>
      </fieldset>

      {kind === "geometry" ? (
        <p className="text-muted">An empty geometry object. It opens in Geometry mode to add shapes.</p>
      ) : kind === "table" ? (
        <p className="text-muted">
          A table of values, headed x and y, with four rows to fill in. Its details add rows and columns.
        </p>
      ) : isMath ? (
        <MathField
          label={
            kind === "equation" ? "Equation" : kind === "numberLine" ? "Inequality (optional)" : "Function (optional)"
          }
          value={latex}
          onInput={setLatex}
          fieldRef={(el) => {
            mathField.current = el;
          }}
          hint={
            kind === "equation"
              ? "Type math, like x^2 + 3x = 10, or use the math keyboard."
              : kind === "numberLine"
                ? "Like x > 3, or −2 ≤ x < 5."
                : "Like y = 2x + 1. Other letters, like m in y = mx + b, become sliders."
          }
        />
      ) : (
        <div className="flex flex-col gap-1">
          {isPicture ? (
            <div className="mb-2 flex flex-col gap-1">
              <label htmlFor={fileId} className="font-semibold">
                Picture file
              </label>
              <input
                id={fileId}
                type="file"
                accept="image/*"
                className={INPUT}
                onChange={(e) => void choosePicture(e.target.files?.[0])}
              />
              {picture ? (
                <img
                  src={picture.src}
                  alt=""
                  className="max-h-32 self-start rounded-md border-2 border-border object-contain"
                />
              ) : null}
            </div>
          ) : null}
          <label htmlFor={textId} className="font-semibold">
            {kind === "text" ? "Text" : isPicture ? "Description (alt text)" : "Text on it (optional)"}
          </label>
          <textarea id={textId} rows={2} className={INPUT} value={text} onChange={(e) => setText(e.target.value)} />
        </div>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="font-semibold">{isLine ? "Start point" : "Position (top-left corner)"}</legend>
        <div className="grid grid-cols-2 gap-2">
          <NumberInput label="X" value={x} onChange={setX} />
          <NumberInput label="Y" value={y} onChange={setY} />
        </div>
      </fieldset>

      {isBox ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="font-semibold">Size</legend>
          <div className="grid grid-cols-2 gap-2">
            <NumberInput label="Width" value={width} onChange={setWidth} />
            <NumberInput label="Height" value={height} onChange={setHeight} />
          </div>
        </fieldset>
      ) : null}

      {isLine ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="font-semibold">End point</legend>
          <div className="grid grid-cols-2 gap-2">
            <NumberInput label="End X" value={endX} onChange={setEndX} />
            <NumberInput label="End Y" value={endY} onChange={setEndY} />
          </div>
        </fieldset>
      ) : null}

      <p className="text-sm text-muted">On the board, X grows to the right and Y grows downward.</p>

      {error ? (
        <p role="alert" className="font-semibold text-danger">
          {error}
        </p>
      ) : null}

      <div className="flex justify-end gap-2">
        <Button type="submit" variant="primary">
          Add to board
        </Button>
      </div>
    </form>
  );
}

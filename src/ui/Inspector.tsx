import { LocateFixed, Trash, Volume2 } from "lucide-react";
import type { WorkspaceActions } from "../doc/actions";
import { describe, describeInDocument } from "../doc/describe";
import { canLink } from "../doc/links";
import { displayName, typeName } from "../doc/naming";
import { colorName, FILL_COLORS, STROKE_COLORS } from "../doc/palette";
import {
  BOX_KINDS,
  isBoxKind,
  isLineKind,
  type BoxKind,
  type DocObject,
  type ObjectId,
  type WorkspaceDocument,
} from "../doc/types";
import { Button } from "./Button";
import { NumberField, SelectField, TextAreaField, TextField } from "./fields";
import { EquationEditor } from "./inspector/EquationEditor";
import { FrameChoice, FrameContents, WrapInFrameButton } from "./inspector/FrameDetails";
import { GeometryDetails } from "./inspector/GeometryDetails";
import { TableDetails } from "./inspector/TableDetails";
import { GraphEditor } from "./inspector/GraphEditor";
import { LinkDetails } from "./inspector/LinkDetails";
import { rememberTextSize } from "../settings/settings";

const FONT_SIZES = [16, 20, 28, 36, 48, 64] as const;

export interface InspectorProps {
  objects: readonly DocObject[];
  actions: WorkspaceActions;
  onShowOnCanvas(ids: readonly ObjectId[]): void;
  /** Reads objects aloud; absent when the browser has no speech. */
  onRead?(objects: readonly DocObject[]): void;
  /** Registers the first editable field so Enter in the outline can jump to it. */
  registerFirstField(el: HTMLElement | null): void;
  registerNameField(el: HTMLElement | null): void;
  /** Registers the Link field, so Ctrl + K on the board can jump to it. */
  registerLinkField?(el: HTMLElement | null): void;
  /** Opens a graph in Interactive graphing. */
  onInteractive?(id: ObjectId): void;
  /** Opens a geometry in Geometry mode. */
  onGeometry?(id: ObjectId): void;
  /** Opens an equation to solve step by step. */
  onSolve?(id: ObjectId): void;
  /** The whole board: what frames hold and which frame an object is in. Without it, frames aren't shown. */
  doc?: WorkspaceDocument;
  /** Puts objects in a new frame around them (it needs the canvas to measure them). */
  onWrapInFrame?(ids: readonly ObjectId[]): void;
}

function colorOptions(colors: typeof STROKE_COLORS, current: string | null, none?: string) {
  const capital = (name: string) => name[0]!.toUpperCase() + name.slice(1);
  const options = colors.map((c) => ({ value: c.value, label: capital(c.name) }));
  if (current && !colors.some((c) => c.value.toLowerCase() === current.toLowerCase())) {
    const name = colorName(current);
    options.push({ value: current, label: name === "a custom color" ? `Custom (${current})` : capital(name) });
  }
  return none ? [{ value: "none", label: none }, ...options] : options;
}

/**
 * Typed alternatives to every drag on the canvas: position, size, rotation,
 * text and colors (SPEC section 3, principle 3: no fine motor requirement).
 */
export function Inspector({
  objects,
  actions,
  onShowOnCanvas,
  onRead,
  registerFirstField,
  registerNameField,
  registerLinkField,
  onInteractive,
  onGeometry,
  onSolve,
  doc,
  onWrapInFrame,
}: InspectorProps) {
  if (objects.length === 0) {
    return (
      <section aria-labelledby="details-heading" className="flex flex-col gap-2">
        <h2 id="details-heading" className="text-lg font-bold">
          Details
        </h2>
        <p className="text-muted">Select an object in the outline or on the canvas to see and change its details.</p>
      </section>
    );
  }

  if (objects.length > 1) {
    const ids = objects.map((o) => o.id);
    return (
      <section aria-labelledby="details-heading" className="flex flex-col gap-3">
        <h2 id="details-heading" className="text-lg font-bold">
          Details: {objects.length} objects selected
        </h2>
        <ul className="list-disc pl-6">
          {objects.map((o) => (
            <li key={o.id}>{displayName(o)}</li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button icon={<LocateFixed size={20} />} onClick={() => onShowOnCanvas(ids)}>
            Show on canvas
          </Button>
          {onWrapInFrame && objects.every((o) => o.type !== "frame") ? (
            <WrapInFrameButton ids={ids} onWrap={onWrapInFrame} />
          ) : null}
          <Button variant="danger" icon={<Trash size={20} />} onClick={() => actions.remove(ids)}>
            Delete {objects.length} objects
          </Button>
        </div>
      </section>
    );
  }

  const obj = objects[0]!;
  const id = obj.id;
  const hasText = obj.type === "text" || obj.type === "shape";
  const isLine = obj.type === "shape" && isLineKind(obj.kind);
  const hasSize =
    obj.type === "shape" ||
    obj.type === "freehand" ||
    obj.type === "graph" ||
    obj.type === "geometry" ||
    obj.type === "image" ||
    obj.type === "frame" ||
    obj.type === "table";
  const textLike = obj.type === "text" || obj.type === "equation";

  return (
    <section aria-labelledby="details-heading" className="flex flex-col gap-3" key={id}>
      <h2 id="details-heading" className="text-lg font-bold">
        Details: {displayName(obj)}
      </h2>
      <p className="text-muted" data-testid="details-description">
        {doc ? describeInDocument(doc, obj) : describe(obj)}.
      </p>
      {onRead ? (
        <div>
          <Button icon={<Volume2 size={20} />} onClick={() => onRead([obj])}>
            Read aloud
          </Button>
        </div>
      ) : null}

      {hasText ? (
        <TextAreaField
          label={obj.type === "text" ? "Text" : `Text on the ${typeName(obj).toLowerCase()}`}
          value={obj.text}
          onCommit={(text) => actions.setText(id, text)}
          inputRef={registerFirstField}
        />
      ) : null}

      {obj.type === "image" ? (
        <TextAreaField
          label="Description (alt text)"
          value={obj.alt}
          hint="What the picture shows, in a sentence or two. Screen readers and Read aloud say it."
          onCommit={(alt) => actions.describePicture(id, alt)}
          inputRef={registerFirstField}
        />
      ) : null}

      {obj.type === "table" ? (
        <TableDetails table={obj} actions={actions} registerFirstField={registerFirstField} />
      ) : null}

      {obj.type === "equation" ? (
        <EquationEditor
          equation={obj}
          actions={actions}
          registerFirstField={registerFirstField}
          onSolve={onSolve ? () => onSolve(obj.id) : undefined}
        />
      ) : null}

      <TextField
        label="Name"
        value={obj.label}
        placeholder={displayName({ ...obj, label: "" })}
        hint="What a screen reader calls this object."
        onCommit={(label) => actions.rename(id, label)}
        inputRef={(el) => {
          registerNameField(el);
          const ownFirst = ["equation", "graph", "geometry", "image", "table"].includes(obj.type);
          if (!hasText && !ownFirst) {
            registerFirstField(el);
          }
        }}
      />

      {canLink(obj) ? <LinkDetails obj={obj} actions={actions} inputRef={registerLinkField} /> : null}

      {obj.type === "shape" && isBoxKind(obj.kind) ? (
        <SelectField<BoxKind>
          label="Shape"
          value={obj.kind}
          options={BOX_KINDS.map((k) => ({ value: k, label: k[0]!.toUpperCase() + k.slice(1) }))}
          onChange={(kind) => actions.update(id, { kind })}
        />
      ) : null}

      <fieldset className="flex flex-col gap-2">
        <legend className="font-semibold">
          {isLine || obj.type === "freehand" ? "Start point" : "Position (top-left corner)"}
        </legend>
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            label="X"
            value={obj.position.x}
            onCommit={(x) => actions.moveTo(id, { x, y: obj.position.y })}
          />
          <NumberField
            label="Y"
            value={obj.position.y}
            onCommit={(y) => actions.moveTo(id, { x: obj.position.x, y })}
          />
        </div>
      </fieldset>

      {hasSize ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="font-semibold">Size</legend>
          <div className="grid grid-cols-2 gap-2">
            <NumberField
              label="Width"
              min={0}
              value={obj.size.width}
              onCommit={(width) => actions.resize(id, { width, height: obj.size.height })}
            />
            <NumberField
              label="Height"
              min={0}
              value={obj.size.height}
              onCommit={(height) => actions.resize(id, { width: obj.size.width, height })}
            />
          </div>
        </fieldset>
      ) : null}

      {doc && obj.type === "frame" ? <FrameContents frame={obj} doc={doc} actions={actions} /> : null}
      {doc && obj.type !== "frame" ? <FrameChoice obj={obj} doc={doc} actions={actions} /> : null}

      {/* A frame can't be turned. */}
      <div className="grid grid-cols-2 gap-2" hidden={obj.type === "frame"}>
        <NumberField
          label="Rotation (degrees)"
          value={obj.rotation}
          step={15}
          onCommit={(deg) => actions.rotate(id, deg)}
        />
        {textLike ? (
          <SelectField
            label={obj.type === "equation" ? "Equation size" : "Text size"}
            value={String(obj.fontSize)}
            options={[
              ...(FONT_SIZES.includes(obj.fontSize as (typeof FONT_SIZES)[number])
                ? []
                : [{ value: String(obj.fontSize), label: String(Math.round(obj.fontSize)) }]),
              ...FONT_SIZES.map((s) => ({ value: String(s), label: String(s) })),
            ]}
            onChange={(size) => {
              rememberTextSize(obj.type === "equation" ? "equation" : "text", Number(size));
              actions.setFontSize(id, Number(size));
            }}
          />
        ) : null}
      </div>

      {obj.type === "graph" ? (
        <GraphEditor
          graph={obj}
          actions={actions}
          registerFirstField={registerFirstField}
          onInteractive={onInteractive ? () => onInteractive(obj.id) : undefined}
        />
      ) : null}

      {obj.type === "geometry" ? (
        <GeometryDetails
          geometry={obj}
          actions={actions}
          registerFirstField={registerFirstField}
          onGeometry={onGeometry ? () => onGeometry(obj.id) : undefined}
        />
      ) : null}

      <div
        className="grid grid-cols-2 gap-2"
        hidden={obj.type === "graph" || obj.type === "geometry" || obj.type === "image" || obj.type === "frame"}
      >
        <SelectField
          label={textLike ? "Color" : "Outline color"}
          value={obj.style.stroke}
          options={colorOptions(STROKE_COLORS, obj.style.stroke)}
          onChange={(stroke) => actions.setStyle(id, { stroke })}
        />
        {obj.type === "shape" && !isLine ? (
          <SelectField
            label="Fill"
            value={obj.style.fill ?? "none"}
            options={colorOptions(FILL_COLORS, obj.style.fill, "No fill")}
            onChange={(fill) => actions.setStyle(id, { fill: fill === "none" ? null : fill })}
          />
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button icon={<LocateFixed size={20} />} onClick={() => onShowOnCanvas([id])}>
          Show on canvas
        </Button>
        {onWrapInFrame && obj.type !== "frame" ? <WrapInFrameButton ids={[id]} onWrap={onWrapInFrame} /> : null}
        <Button variant="danger" icon={<Trash size={20} />} onClick={() => actions.remove([id])}>
          Delete
        </Button>
      </div>
    </section>
  );
}

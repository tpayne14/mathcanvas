import { LocateFixed, Trash } from "lucide-react";
import type { WorkspaceActions } from "../doc/actions";
import { describe, describeInDocument, graphLinkPhrase } from "../doc/describe";
import { canLink } from "../doc/links";
import { NOTE_COLOR_INFO, noteColor } from "../doc/palette";
import { displayName, typeName } from "../doc/naming";
import { shownStyleOf, styleParts } from "../doc/style";
import {
  BOX_KINDS,
  isBoxKind,
  isLineKind,
  type BoxKind,
  type DocObject,
  type NoteColor,
  type ObjectId,
  type WorkspaceDocument,
} from "../doc/types";
import { Button } from "./base";
import { NumberField, SelectField, TextAreaField, TextField } from "./fields";
import { EquationEditor } from "./inspector/EquationEditor";
import { FrameChoice, FrameContents, WrapInFrameButton } from "./inspector/FrameDetails";
import { GeometryDetails } from "./inspector/GeometryDetails";
import { CalculatorDetails } from "./inspector/CalculatorDetails";
import { XBoxDetails } from "./inspector/XBoxDetails";
import { TableDetails } from "./inspector/TableDetails";
import { effectiveTable } from "../doc/tablePoints";
import { GraphEditor } from "./inspector/GraphEditor";
import { LinkDetails } from "./inspector/LinkDetails";
import { rememberTextSize } from "../settings/settings";
import { FONT_SIZES } from "./shell/textSizes";
import { SystemDetails } from "./inspector/SystemDetails";
import { SelectionStyle } from "./shell/SelectionStyle";
import { SECTION, SECTION_TITLE } from "./inspector/sections";

export interface InspectorProps {
  objects: readonly DocObject[];
  actions: WorkspaceActions;
  onShowOnCanvas(ids: readonly ObjectId[]): void;
  /** Reads objects aloud; absent when the browser has no speech. (Read aloud is in the contextual bar now.) */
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
  /** The board is dark: the color swatches show as they look on it. */
  dark?: boolean;
}

/**
 * Typed alternatives to every drag on the canvas: position, size, rotation,
 * text and colors (SPEC section 3, principle 3: no fine motor requirement).
 */
export function Inspector({
  objects,
  actions,
  onShowOnCanvas,
  registerFirstField,
  registerNameField,
  registerLinkField,
  onInteractive,
  onGeometry,
  onSolve,
  doc,
  onWrapInFrame,
  dark = false,
}: InspectorProps) {
  if (objects.length === 0) {
    return (
      <section aria-labelledby="details-heading" className="flex flex-col gap-2 px-5 py-4">
        <h2 id="details-heading" className="sr-only">
          Details
        </h2>
        <p className="m-0 text-muted">
          Select an object in the outline or on the canvas to see and change its details.
        </p>
      </section>
    );
  }

  if (objects.length > 1) {
    const ids = objects.map((o) => o.id);
    return (
      <section aria-labelledby="details-heading" className={SECTION}>
        <h2 id="details-heading" className={SECTION_TITLE}>
          {objects.length} objects selected
        </h2>
        <ul className="m-0 list-disc ps-6">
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
  const hasText = obj.type === "text" || obj.type === "note" || obj.type === "shape";
  const isLine = obj.type === "shape" && isLineKind(obj.kind);
  const hasSize =
    obj.type === "shape" ||
    obj.type === "freehand" ||
    obj.type === "graph" ||
    obj.type === "geometry" ||
    obj.type === "image" ||
    obj.type === "frame" ||
    obj.type === "table";
  const textLike = obj.type === "text" || obj.type === "note" || obj.type === "equation" || obj.type === "system";

  const styled =
    !(obj.type === "graph" || obj.type === "geometry" || obj.type === "image" || obj.type === "frame") &&
    Object.values(styleParts(obj)).some(Boolean);
  const pointGroup = "m-0 grid min-w-0 grid-cols-2 gap-3 border-0 p-0";

  // The canvas's DetailsShape and DetailsGraph: full-width sections split by hairlines, never boxes.
  return (
    <section aria-labelledby="details-heading" className="flex flex-col" key={id}>
      <h2 id="details-heading" className="sr-only">
        Details: {displayName(obj)}
      </h2>
      {/* Said by screen readers, and read by the tests; the fields below show the same on screen. */}
      <p className="sr-only" data-testid="details-description">
        {doc ? describeInDocument(doc, obj) : describe(obj)}.
      </p>

      <div className={SECTION}>
        {hasText ? (
          <TextAreaField
            label={obj.type === "text" || obj.type === "note" ? "Text" : `Text on the ${typeName(obj).toLowerCase()}`}
            value={obj.text}
            onCommit={(text) => actions.setText(id, text)}
            inputRef={registerFirstField}
          />
        ) : null}

        {obj.type === "note" ? (
          <SelectField<NoteColor>
            label="Note color"
            value={obj.color}
            options={NOTE_COLOR_INFO.map((c) => ({ value: c.id, label: c.name[0]!.toUpperCase() + c.name.slice(1) }))}
            onChange={(color) => actions.update(id, { color }, `Made ${displayName(obj)} ${noteColor(color).name}`)}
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
          <TableDetails
            table={obj}
            shown={doc ? effectiveTable(doc, obj) : obj}
            actions={actions}
            registerFirstField={registerFirstField}
          />
        ) : null}

        {obj.type === "calculator" ? (
          <CalculatorDetails calc={obj} actions={actions} registerFirstField={registerFirstField} />
        ) : null}

        {obj.type === "xbox" ? (
          <XBoxDetails box={obj} actions={actions} registerFirstField={registerFirstField} />
        ) : null}

        {obj.type === "equation" ? (
          <EquationEditor
            equation={obj}
            actions={actions}
            registerFirstField={registerFirstField}
            onSolve={onSolve ? () => onSolve(obj.id) : undefined}
          />
        ) : null}

        {obj.type === "system" ? (
          <SystemDetails
            system={obj}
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
            const ownFirst = [
              "equation",
              "system",
              "graph",
              "geometry",
              "image",
              "table",
              "xbox",
              "calculator",
            ].includes(obj.type);
            if (!hasText && !ownFirst) {
              registerFirstField(el);
            }
          }}
        />

        {canLink(obj) ? <LinkDetails obj={obj} actions={actions} inputRef={registerLinkField} /> : null}
      </div>

      {obj.type === "graph" ? (
        <div className={SECTION}>
          <GraphEditor
            graph={obj}
            actions={actions}
            linked={doc ? graphLinkPhrase(doc, obj) : ""}
            registerFirstField={registerFirstField}
            onInteractive={onInteractive ? () => onInteractive(obj.id) : undefined}
          />
        </div>
      ) : null}

      {obj.type === "geometry" ? (
        <div className={SECTION}>
          <GeometryDetails
            geometry={obj}
            actions={actions}
            registerFirstField={registerFirstField}
            onGeometry={onGeometry ? () => onGeometry(obj.id) : undefined}
          />
        </div>
      ) : null}

      <div className={SECTION}>
        <h3 className={SECTION_TITLE}>Size and place</h3>
        {obj.type === "shape" && isBoxKind(obj.kind) ? (
          <SelectField<BoxKind>
            label="Shape"
            value={obj.kind}
            options={BOX_KINDS.map((k) => ({ value: k, label: k[0]!.toUpperCase() + k.slice(1) }))}
            onChange={(kind) => actions.update(id, { kind })}
          />
        ) : null}
        <fieldset className={pointGroup}>
          <legend className="sr-only">
            {isLine || obj.type === "freehand" ? "Start point" : "Position (top-left corner)"}
          </legend>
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
        </fieldset>
        {hasSize ? (
          <fieldset className={pointGroup}>
            <legend className="sr-only">Size</legend>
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
          </fieldset>
        ) : null}
        {/* A frame can't be turned, nor can grid math: its boxes sit on the board's grid. */}
        <div className="grid grid-cols-2 gap-3" hidden={obj.type === "frame" || obj.type === "gridMath"}>
          <NumberField
            label="Rotation (degrees)"
            value={obj.rotation}
            step={15}
            onCommit={(deg) => actions.rotate(id, deg)}
          />
          {textLike ? (
            <SelectField
              label={obj.type === "equation" || obj.type === "system" ? "Equation size" : "Text size"}
              value={String(obj.fontSize)}
              options={[
                ...(FONT_SIZES.includes(obj.fontSize as (typeof FONT_SIZES)[number])
                  ? []
                  : [{ value: String(obj.fontSize), label: String(Math.round(obj.fontSize)) }]),
                ...FONT_SIZES.map((s) => ({ value: String(s), label: String(s) })),
              ]}
              onChange={(size) => {
                if (obj.type !== "note")
                  rememberTextSize(
                    obj.type === "equation" || obj.type === "system" ? "equation" : "text",
                    Number(size),
                  );
                actions.setFontSize(id, Number(size));
              }}
            />
          ) : null}
        </div>
        {doc && obj.type === "frame" ? <FrameContents frame={obj} doc={doc} actions={actions} /> : null}
        {doc && obj.type !== "frame" ? <FrameChoice obj={obj} doc={doc} actions={actions} /> : null}
      </div>

      {styled ? (
        <div className={SECTION}>
          <h3 className={SECTION_TITLE}>Style</h3>
          <SelectionStyle
            label="Style"
            testId="details-style"
            align="start"
            parts={styleParts(obj)}
            value={shownStyleOf([obj])}
            dark={dark}
            onChange={(style) => actions.restyle([id], style)}
          />
        </div>
      ) : null}

      <div className={`${SECTION} flex-row flex-wrap border-b-0`}>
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

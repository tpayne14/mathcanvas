import { LocateFixed, Trash } from "lucide-react";
import { useMemo, type ReactNode } from "react";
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
import { glossaryWordsOf } from "../math/glossary";
import { Button, Section } from "./base";
import { HeadingField, NumberField, TextAreaField } from "./fields";
import { ChoiceField } from "./inspector/ChoiceField";
import { EquationEditor } from "./inspector/EquationEditor";
import { FrameChoice, FrameContents, WrapInFrameButton } from "./inspector/FrameDetails";
import { GeometryDetails, GeometryLook } from "./inspector/GeometryDetails";
import { CalculatorDetails } from "./inspector/CalculatorDetails";
import { XBoxDetails } from "./inspector/XBoxDetails";
import { TableDetails } from "./inspector/TableDetails";
import { GraphEditor, GraphLinked, GraphListen, GraphLook } from "./inspector/GraphEditor";
import { graphHasSound } from "./inspector/graphFacts";
import { LinkDetails } from "./inspector/LinkDetails";
import { setDetailsSection, rememberTextSize, useSettings } from "../settings/settings";
import { FONT_SIZES } from "./shell/textSizes";
import { SystemDetails } from "./inspector/SystemDetails";
import { SelectionStyle } from "./shell/SelectionStyle";
import { TextSizeControl } from "./inspector/TextSizeControl";
import { EquationListen, EquationWords } from "./inspector/SolveSection";
import { solveLatex } from "../doc/system";
import {
  contentTitle,
  DETAILS_SECTION_INFO,
  detailsSectionsFor,
  startsAtPoint,
  type DetailsSectionId,
} from "./inspector/sections";

export interface InspectorProps {
  objects: readonly DocObject[];
  actions: WorkspaceActions;
  onShowOnBoard(ids: readonly ObjectId[]): void;
  /** Reads objects aloud; absent when the browser has no speech. (Read aloud is in the contextual bar now.) */
  onRead?(objects: readonly DocObject[]): void;
  /** Registers the first editable field so Enter in the outline can jump to it. */
  registerFirstField(el: HTMLElement | null): void;
  /** Registers the Link field, so Ctrl + K on the board can jump to it. */
  registerLinkField?(el: HTMLElement | null): void;
  /** Opens a graph in Interactive graphing. */
  onInteractive?(id: ObjectId): void;
  /** Opens a geometry in Geometry mode. */
  onGeometry?(id: ObjectId): void;
  /** Opens an equation to solve step by step. */
  onSolve?(id: ObjectId): void;
  /** Edits a text block, note or table in place on the board. */
  onEdit?(id: ObjectId): void;
  /** The whole board: what frames hold and which frame an object is in. Without it, frames aren't shown. */
  doc?: WorkspaceDocument;
  /** Puts objects in a new frame around them (it needs the canvas to measure them). */
  onWrapInFrame?(ids: readonly ObjectId[]): void;
  /** The board is dark: the color swatches show as they look on it. */
  dark?: boolean;
}

/**
 * The name of the one object selected, edited in place as the heading of the Details tab (Track Q, Q6). It is the
 * only place an object is named, and it keeps the registered "name field" Rename and F2 jump to.
 */
export function DetailsName({
  obj,
  actions,
  registerNameField,
}: {
  obj: DocObject;
  actions: WorkspaceActions;
  registerNameField(el: HTMLElement | null): void;
}) {
  return (
    <HeadingField
      key={obj.id}
      label="Name"
      hint="What a screen reader calls this."
      value={displayName(obj)}
      testId="details-title"
      placeholder={displayName({ ...obj, label: "" })}
      onCommit={(label) => actions.rename(obj.id, label)}
      inputRef={registerNameField}
    />
  );
}

/** A Details section whose open or closed state is remembered by name. */
function Remembered({ id, heading, children }: { id: string; heading: string; children: ReactNode }) {
  const info = id === "content" ? { open: true } : DETAILS_SECTION_INFO[id as Exclude<DetailsSectionId, "content">];
  const open = useSettings((s) => s.detailsSections[id] ?? info.open);
  return (
    <Section title={heading} open={open} onOpenChange={(on) => setDetailsSection(id, on)} id={`details-section-${id}`}>
      {children}
    </Section>
  );
}

/**
 * Typed alternatives to every drag on the board: position, size, rotation, text and colors (SPEC section 3,
 * principle 3: no fine motor requirement). The same sections in the same order for every object: its own content,
 * Look, Words, Listen and read, Links and Position (Track Q, Q6; `detailsSectionsFor`). The name is the heading.
 */
export function Inspector({
  objects,
  actions,
  onShowOnBoard,
  registerFirstField,
  registerLinkField,
  onInteractive,
  onGeometry,
  onSolve,
  onEdit,
  doc,
  onWrapInFrame,
  dark = false,
}: InspectorProps) {
  const only = objects.length === 1 ? objects[0]! : null;
  const linked = only && doc && only.type === "graph" ? graphLinkPhrase(doc, only) : "";
  const latex = only?.type === "equation" ? only.latex : only?.type === "system" ? solveLatex(only) : "";
  const hasWords = useMemo(() => Boolean(latex) && glossaryWordsOf(latex).length > 0, [latex]);

  if (objects.length === 0) {
    return (
      <section aria-labelledby="details-heading" className="flex flex-col gap-2 px-5 py-4">
        <h2 id="details-heading" className="sr-only">
          Details
        </h2>
        <p className="m-0 text-muted">Choose something on the board or in the list to see its details.</p>
      </section>
    );
  }

  if (!only) {
    const ids = objects.map((o) => o.id);
    return (
      <section aria-labelledby="details-heading" className="flex flex-col gap-3 px-5 py-4">
        <h2 id="details-heading" className="sr-only">
          {objects.length} things selected
        </h2>
        <ul className="m-0 list-disc ps-6">
          {objects.map((o) => (
            <li key={o.id}>{displayName(o)}</li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button icon={<LocateFixed size={20} />} onClick={() => onShowOnBoard(ids)}>
            Show on board
          </Button>
          {onWrapInFrame && objects.every((o) => o.type !== "frame") ? (
            <WrapInFrameButton ids={ids} onWrap={onWrapInFrame} />
          ) : null}
          <Button variant="danger" icon={<Trash size={20} />} onClick={() => actions.remove(ids)}>
            Delete {objects.length} things
          </Button>
        </div>
      </section>
    );
  }

  const obj = only;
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

  const sections = detailsSectionsFor(obj, {
    hasWords,
    hasSound: obj.type === "graph" && graphHasSound(obj),
    linked,
    hasDoc: Boolean(doc),
  });

  const content = (
    <>
      {hasText ? (
        <TextAreaField
          label={obj.type === "text" || obj.type === "note" ? "Text" : `Text on the ${typeName(obj).toLowerCase()}`}
          value={obj.text}
          onCommit={(text) => actions.setText(id, text)}
          inputRef={registerFirstField}
        />
      ) : null}
      {onEdit && (obj.type === "text" || obj.type === "note") ? (
        <Button variant="primary" onClick={() => onEdit(id)}>
          Edit
        </Button>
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
          actions={actions}
          registerFirstField={registerFirstField}
          onEdit={onEdit ? () => onEdit(id) : undefined}
        />
      ) : null}
      {obj.type === "calculator" ? (
        <CalculatorDetails calc={obj} actions={actions} registerFirstField={registerFirstField} />
      ) : null}
      {obj.type === "xbox" ? <XBoxDetails box={obj} actions={actions} registerFirstField={registerFirstField} /> : null}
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
      {doc && obj.type === "frame" ? <FrameContents frame={obj} doc={doc} actions={actions} /> : null}
    </>
  );

  const look = (
    <>
      {obj.type === "note" ? (
        <NoteColors
          value={obj.color}
          onChange={(color) => actions.update(id, { color }, `Made ${displayName(obj)} ${noteColor(color).name}`)}
        />
      ) : null}
      {styled ? (
        <SelectionStyle
          label="Style"
          testId="details-style"
          align="start"
          parts={styleParts(obj)}
          value={shownStyleOf([obj])}
          dark={dark}
          onChange={(style) => actions.restyle([id], style)}
        />
      ) : null}
      {textLike ? (
        <TextSizeControl
          label={obj.type === "equation" || obj.type === "system" ? "Equation size" : "Text size"}
          value={obj.fontSize}
          options={FONT_SIZES.map((value) => ({ value }))}
          onChange={(size) => {
            if (obj.type !== "note")
              rememberTextSize(obj.type === "equation" || obj.type === "system" ? "equation" : "text", size);
            actions.setFontSize(id, size);
          }}
        />
      ) : null}
      {obj.type === "table" ? (
        <TextSizeControl
          label="Text size"
          value={obj.fontSize}
          options={FONT_SIZES.map((value) => ({ value }))}
          onChange={(size) => {
            rememberTextSize("table", size);
            actions.update(id, { fontSize: size });
          }}
        />
      ) : null}
      {obj.type === "graph" ? <GraphLook graph={obj} actions={actions} /> : null}
      {obj.type === "geometry" ? <GeometryLook geometry={obj} actions={actions} /> : null}
    </>
  );

  const body: Record<DetailsSectionId, () => ReactNode> = {
    content: () => content,
    look: () => look,
    words: () => <EquationWords latex={latex} />,
    listen: () => (obj.type === "graph" ? <GraphListen graph={obj} /> : <EquationListen latex={latex} />),
    links: () => (
      <>
        {canLink(obj) ? <LinkDetails obj={obj} actions={actions} inputRef={registerLinkField} /> : null}
        {linked ? <GraphLinked linked={linked} /> : null}
      </>
    ),
    position: () => (
      <>
        {obj.type === "shape" && isBoxKind(obj.kind) ? (
          <ChoiceField<BoxKind>
            label="Shape"
            value={obj.kind}
            options={BOX_KINDS.map((k) => ({ value: k, label: k[0]!.toUpperCase() + k.slice(1) }))}
            onChange={(kind) => actions.update(id, { kind })}
          />
        ) : null}
        <fieldset className={pointGroup}>
          <legend className="sr-only">
            {isLine || startsAtPoint(obj) ? "Start point" : "Position (top-left corner)"}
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
        {obj.type === "frame" || obj.type === "gridMath" ? null : (
          <NumberField
            label="Rotation (degrees)"
            value={obj.rotation}
            step={15}
            onCommit={(deg) => actions.rotate(id, deg)}
          />
        )}
        {doc && obj.type !== "frame" ? <FrameChoice obj={obj} doc={doc} actions={actions} /> : null}
        <div className="flex flex-wrap gap-2">
          <Button icon={<LocateFixed size={20} />} onClick={() => onShowOnBoard([id])}>
            Show on board
          </Button>
          {onWrapInFrame && obj.type !== "frame" ? <WrapInFrameButton ids={[id]} onWrap={onWrapInFrame} /> : null}
        </div>
      </>
    ),
  };

  return (
    <section aria-labelledby="details-heading" className="flex flex-col pb-2" key={id}>
      <h2 id="details-heading" className="sr-only">
        Details: {displayName(obj)}
      </h2>
      {/* Said by screen readers, and read by the tests; the fields below show the same on screen. */}
      <p className="sr-only" data-testid="details-description">
        {doc ? describeInDocument(doc, obj) : describe(obj)}.
      </p>
      {sections.map((section) => (
        <Remembered
          key={section}
          id={section}
          heading={section === "content" ? contentTitle(obj) : DETAILS_SECTION_INFO[section].title}
        >
          {body[section]()}
        </Remembered>
      ))}
    </section>
  );
}

/** A note's color as swatches, each named, the current one checked (the colors the contextual bar offers). */
function NoteColors({ value, onChange }: { value: NoteColor; onChange(color: NoteColor): void }) {
  return (
    <div role="radiogroup" aria-label="Note color" className="flex flex-wrap gap-(--mc-size-gap)">
      {NOTE_COLOR_INFO.map((c) => {
        const on = c.id === value;
        return (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={c.name[0]!.toUpperCase() + c.name.slice(1)}
            onClick={() => onChange(c.id)}
            className="inline-flex min-h-(--mc-size-target) min-w-(--mc-size-target) cursor-pointer items-center justify-center rounded-full border-(length:--mc-border-width) border-solid border-border p-0 focus-visible:outline-(length:--mc-focus-width) focus-visible:outline-offset-(--mc-focus-offset) focus-visible:outline-focus focus-visible:outline-solid aria-checked:shadow-[0_0_0_2px_var(--mc-accent)]"
            style={{ background: `var(--mc-note-${c.id})` }}
          >
            {on ? (
              <span aria-hidden="true" className="font-bold text-black">
                ✓
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** The few pieces every class screen uses. Looks are plain on purpose: a new design replaces them (function first). */
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { announce } from "../../a11y/announcer";
import { Button, Dialog } from "../../ui/base";
import { FOCUS_RING, TARGET } from "../../ui/base/styles";
import { inDemo, navigate, pathOf, type Route } from "../logic/router";
import type { Failure } from "../logic/api";
import { setNotice, useNotice } from "./notice";
import { FAILURES } from "./words";

export const LINK = `inline-flex items-center gap-2 rounded-(--mc-radius) px-2 text-accent underline aria-[current=page]:bg-selected aria-[current=page]:font-bold [overflow-wrap:anywhere] ${TARGET} ${FOCUS_RING}`;
export const PRIMARY_LINK = `inline-flex items-center justify-center rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-accent bg-accent px-4 text-accent-fg no-underline ${TARGET} ${FOCUS_RING}`;
export const LIST = "m-0 flex list-none flex-col gap-(--mc-size-gap) p-0";
export const ROW =
  "flex flex-wrap items-center justify-between gap-(--mc-size-gap) rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-line p-3";
export const STACK = "flex flex-col items-start gap-4";
export const WRAP = "min-w-0 [overflow-wrap:anywhere]";
export const CHECK = "flex items-center gap-3 " + TARGET;
export const CHECKBOX = "size-6 shrink-0 accent-(--mc-accent)";

/** A link to another class screen: a real link (it can be opened in a new tab), moved to without reloading. */
export function Go({
  to,
  className = LINK,
  children,
  current,
  label,
}: {
  to: Route;
  className?: string;
  children: ReactNode;
  current?: boolean;
  /** A name for the link when its words alone don't say enough ("Open Fractions"); it starts with them. */
  label?: string;
}) {
  return (
    <a
      href={pathOf(to)}
      aria-label={label}
      className={className}
      aria-current={current ? "page" : undefined}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}

/**
 * A screen with its heading. Once the heading is known (`title` isn't null) focus moves to it, so it is read out, and
 * the page takes its name. `notice`: what just happened, shown and read out.
 */
export function Screen({
  heading: title,
  page,
  children,
  notice,
}: {
  heading: string | null;
  /** Which part of the thing named this is ("Students"): read with the heading, and in the page's name. */
  page?: string;
  children?: ReactNode;
  notice?: string;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const focused = useRef(false);
  // What just happened on the screen before, shown here once.
  const [carried] = useState(() => useNotice.getState().text);
  useEffect(() => setNotice(""), []);
  const said = notice || carried;
  useEffect(() => {
    if (title === null) return;
    document.title = `${page ? `${page}: ` : ""}${title} · ${inDemo() ? "Demo · " : ""}MathCanvas`;
    if (focused.current) return;
    focused.current = true;
    heading.current?.focus();
  }, [title, page]);
  useEffect(() => {
    if (said) announce(said);
  }, [said]);
  return (
    <>
      <h1
        ref={heading}
        tabIndex={-1}
        aria-label={title !== null && page ? `${title}: ${page}` : undefined}
        className={`m-0 mb-4 text-(length:--mc-text-xl) leading-tight ${WRAP} ${FOCUS_RING}`}
      >
        {title ?? "Loading…"}
      </h1>
      {said ? (
        <p className="mt-0 rounded-(--mc-radius) bg-ok-bg p-3 font-bold" role="note">
          {said}
        </p>
      ) : null}
      <div className="flex flex-col gap-3">{children}</div>
    </>
  );
}

/** A failure, in words, with a way to try again when there is one. */
export function Problem({ failure, onRetry }: { failure: Failure | null | undefined; onRetry?(): void }) {
  if (!failure) return null;
  return (
    <div role="alert" className="my-3 flex flex-wrap items-center gap-3 rounded-(--mc-radius) bg-warn-bg p-3">
      <p className="m-0">{FAILURES[failure]}</p>
      {onRetry ? <Button onClick={onRetry}>Try again</Button> : null}
    </div>
  );
}

/** A choice from a short list, with its name above it. */
export function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange(value: string): void;
  options: { value: string; label: string }[];
}) {
  const id = useId();
  return (
    <div className="flex w-full max-w-md flex-col gap-1">
      <label htmlFor={id} className="text-(length:--mc-text-sm) text-muted">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full min-h-(--mc-size-target) rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border bg-bg px-3 font-sans text-(length:--mc-text-base) text-fg ${FOCUS_RING}`}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Asks before doing something that can't be undone, with what goes with it. No typing needed. */
export function Confirm({
  heading: title,
  confirm,
  keep = "Keep it",
  onConfirm,
  onClose,
  busy,
  children,
  failure,
  returnFocus,
}: {
  heading: string;
  returnFocus?: RefObject<HTMLElement | null>;
  /** The words on the button that does it. */
  confirm: string;
  keep?: string;
  onConfirm(): void;
  onClose(): void;
  busy?: boolean;
  children: ReactNode;
  failure?: Failure | null;
}) {
  return (
    <Dialog
      open
      title={title}
      returnFocus={returnFocus}
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" onClick={onClose}>
            {keep}
          </Button>
          <Button variant="danger" onClick={onConfirm} aria-disabled={busy}>
            {confirm}
          </Button>
        </>
      }
    >
      <div className={WRAP}>{children}</div>
      <Problem failure={failure} />
    </Dialog>
  );
}

/**
 * A name, which can be long: the box wraps and grows rather than cutting it off (a browser without field-sizing
 * shows three lines and scrolls). Enter sends the form, as in a one-line field.
 */
export function NameField({
  label,
  hint,
  value,
  error,
  maxLength,
  inputMode,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  error?: string;
  maxLength: number;
  /** "email" for an address: it wraps the same way, with the right keys on a phone. */
  inputMode?: "email";
  onChange(value: string): void;
}) {
  const id = useId();
  return (
    <div className="flex w-full flex-col gap-1">
      <label htmlFor={id} className="text-(length:--mc-text-sm) text-muted">
        {label}
      </label>
      {hint ? (
        <span id={`${id}-hint`} className="text-(length:--mc-text-sm) text-muted">
          {hint}
        </span>
      ) : null}
      <textarea
        id={id}
        data-text-entry=""
        rows={1}
        value={value}
        maxLength={maxLength}
        inputMode={inputMode}
        {...(inputMode === "email" && { autoCapitalize: "off", spellCheck: false, autoComplete: "off" })}
        aria-invalid={error ? true : undefined}
        aria-describedby={[error ? `${id}-error` : "", hint ? `${id}-hint` : ""].join(" ").trim() || undefined}
        onChange={(e) =>
          onChange(
            e.target.value.replace(inputMode === "email" ? /\s+/g : /[\r\n]+/g, inputMode === "email" ? "" : " "),
          )
        }
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          e.currentTarget.form?.requestSubmit();
        }}
        className={`field-sizing-content w-full min-h-(--mc-size-target) resize-none rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border bg-bg px-3 py-2 font-sans text-(length:--mc-text-base) leading-(--mc-leading) text-fg aria-invalid:border-danger ${FOCUS_RING}`}
      />
      {error ? (
        <span id={`${id}-error`} className="text-danger">
          {error}
        </span>
      ) : null}
    </div>
  );
}

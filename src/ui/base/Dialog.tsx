import {
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  type ComponentPropsWithRef,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { CloseButton } from "./CloseButton";
import { focusableIn, focusIfConnected, lockScroll, setRef } from "./behaviour";
import { FOCUS_RING } from "./styles";

export type DialogProps = Omit<
  ComponentPropsWithRef<"dialog">,
  "open" | "title" | "children" | "onClose" | "onCancel" | "aria-label" | "aria-labelledby" | "aria-modal"
> & {
  /** Shown or not. The dialog never closes itself: it asks with `onClose`, and the owner sets this. */
  open: boolean;
  /** Called when someone asks to close it: Close, Escape or (if allowed) a press on the dimmed page. */
  onClose: () => void;
  /** The visible title, and the dialog's name (aria-labelledby): "Name the graph". Required. */
  title: string;
  /** A sentence under the title, saying what the dialog is for. Linked with aria-describedby. */
  description?: string;
  /** What's in the dialog. Scrolls when it's taller than the screen; the title and Close stay put. */
  children?: ReactNode | ((parts: { titleId: string; close: () => void }) => ReactNode);
  /** The actions along the bottom (Save, Cancel…). Always in view. */
  footer?: ReactNode;
  /** What gets focus on opening. Otherwise the first thing in the content that Tab reaches, else the dialog. */
  initialFocus?: RefObject<HTMLElement | null>;
  /** Where focus goes on closing. Otherwise back to whatever had it when the dialog opened. */
  returnFocus?: RefObject<HTMLElement | null>;
  /**
   * While set, the dialog can't be closed (unsaved work): Close, Escape and the dimmed page don't call
   * `onClose`, and say this instead, as a sentence with what to do: "Save or discard your changes first."
   */
  cannotClose?: string;
  /** A press on the dimmed page around the dialog closes it. Off by default (see the component's notes). */
  closeOnBackdrop?: boolean;
  /** Classes for the content area; `className` goes on the dialog itself. */
  bodyClassName?: string;
  /**
   * `md` (default): up to 40rem wide. `lg`: 820 × 640 px, for a dialog with sections beside its content
   * (Settings); it fills the screen on a phone. `xl`: 920 × 680 px, three columns of shortcuts; same on a phone.
   */
  size?: "md" | "lg" | "xl";
  /**
   * The dialog draws its own header and body (a section list beside the content): `children` is then a
   * function given the id for the element that names the dialog, and `close` (which respects `cannotClose`).
   * There is no built-in title row or Close button, so the content must supply both.
   */
  bare?: boolean;
  /** Controls in the header row, between the title and Close (a search field, a view switch). */
  headerExtras?: ReactNode;
  // Hyphenated props escape TypeScript's excess-property check, so refused by name: the title is the name.
  "aria-label"?: never;
  "aria-labelledby"?: never;
  "aria-modal"?: never;
};

/**
 * A modal dialog over the board (docs/design-system.md, section 9): focus moves in and is kept there, and
 * returns when it closes.
 *
 * Built on the native `<dialog>` with `showModal()`: the browser puts it in the top layer (above every
 * z-index, so it can't be covered), makes the rest of the page inert to pointers, Tab and screen readers,
 * and gives it the dialog role. Our own code adds what it leaves out or leaves to chance, so the behaviour
 * is the same in every browser and in jsdom (whose <dialog> is polyfilled in src/test/setup.ts):
 * - Tab and Shift+Tab wrap inside the dialog, rather than going out to the browser's own buttons;
 * - Escape (and the `cancel` event, e.g. Android's back gesture) asks `onClose` instead of closing it,
 *   so the owner stays in control and `cannotClose` can refuse;
 * - focus goes in to `initialFocus`, else the first thing in the content, else the dialog itself (never
 *   first to Close, so an Enter pressed straight away doesn't throw away what was just opened; landing on
 *   the dialog makes a screen reader read its title and description), and back out on closing;
 * - the page behind doesn't scroll while it's open.
 *
 * A press on the dimmed page doesn't close it unless `closeOnBackdrop`: motor needs come first (principle 1),
 * and a stray press beside a dialog shouldn't lose what's in it. Close and Escape always work. The command
 * box, with nothing to lose, can turn it on, as the prototype's does.
 *
 * Looks: centred, up to 40rem wide, on `bg` with a `border` edge, --mc-radius-lg and --mc-shadow; the title
 * in --mc-text-lg bold, and a Close button with its word (principle 2) at --mc-size-target. It fades in over
 * --mc-duration, which Reduce motion makes instant (index.css, data-motion). The page behind is dimmed as
 * the prototype's command box is, with --mc-scrim.
 */
export function Dialog(props: DialogProps) {
  if (!props.open) return null;
  return <OpenDialog {...props} />;
}

function OpenDialog(props: DialogProps) {
  const {
    open: _open,
    onClose,
    title,
    description,
    children,
    footer,
    initialFocus,
    returnFocus,
    cannotClose,
    closeOnBackdrop = false,
    bodyClassName = "",
    size = "md",
    bare = false,
    headerExtras,
    className = "",
    id: givenId,
    ref,
    "aria-describedby": describedBy,
    onKeyDown,
    onClick,
    onPointerDown,
    ...rest
  } = props;
  const generatedId = useId();
  const id = givenId ?? generatedId;
  const titleId = `${id}-title`;
  const descriptionId = `${id}-description`;
  const reasonId = `${id}-cannot-close`;
  const dialog = useRef<HTMLDialogElement | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const footerEl = useRef<HTMLDivElement>(null);
  const pressedOnBackdrop = useRef(false);
  // Asked to close while it can't: the sentence saying why is shown (and read out) until it can.
  const [refused, setRefused] = useState(false);

  const requestClose = () => {
    if (cannotClose) setRefused(true);
    else onClose();
  };

  // Read on opening only: later changes to these don't move focus again.
  const focusInitial = useEffectEvent((el: HTMLDialogElement) => {
    const first = [body.current, footerEl.current].flatMap((part) => (part ? focusableIn(part) : []))[0];
    if (!focusIfConnected(initialFocus?.current) && !focusIfConnected(first)) el.focus();
  });
  const focusTarget = useEffectEvent(() => returnFocus?.current);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!el.open) el.showModal();
    const unlock = lockScroll();
    focusInitial(el);
    return () => {
      unlock();
      if (el.open) el.close();
      if (!focusIfConnected(focusTarget())) focusIfConnected(opener);
    };
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented || !dialog.current) return;
    if (event.key === "Escape") {
      // Stops the browser's own cancel, so the owner decides (and an outer drawer doesn't close too).
      event.preventDefault();
      event.stopPropagation();
      requestClose();
    } else if (event.key === "Tab" && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const stops = focusableIn(dialog.current);
      const at = stops.indexOf(document.activeElement as HTMLElement);
      const wrapTo = event.shiftKey
        ? at <= 0
          ? stops[stops.length - 1]
          : undefined
        : at === -1 || at === stops.length - 1
          ? stops[0]
          : undefined;
      if (wrapTo) {
        event.preventDefault();
        wrapTo.focus();
      }
    }
  };

  // A press on the dimmed page lands on the <dialog> itself, outside its box. Only when it started there
  // too, so selecting text that ends outside doesn't count.
  const onBackdrop = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target !== dialog.current) return false;
    const box = dialog.current.getBoundingClientRect();
    return (
      event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom
    );
  };

  const describedByIds = [description ? descriptionId : "", describedBy ?? ""].join(" ").trim();

  return (
    // Escape and Tab are handled on the dialog for everything inside it; it's focusable itself (tabIndex -1).
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <dialog
      {...rest}
      ref={(el: HTMLDialogElement | null) => {
        dialog.current = el;
        setRef(ref, el);
      }}
      id={id}
      tabIndex={-1}
      aria-labelledby={titleId}
      aria-describedby={describedByIds || undefined}
      onKeyDown={handleKeyDown}
      onCancel={(event) => {
        // A file input inside (cancelling the system picker) sends its own `cancel`, which bubbles up here:
        // only the dialog's own counts.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        requestClose();
      }}
      onPointerDown={(event) => {
        onPointerDown?.(event);
        pressedOnBackdrop.current = onBackdrop(event);
      }}
      onClick={(event) => {
        onClick?.(event);
        if (closeOnBackdrop && pressedOnBackdrop.current && onBackdrop(event)) requestClose();
        pressedOnBackdrop.current = false;
      }}
      className={[
        "z-(--mc-z-dialog) m-auto flex-col p-0 open:flex",
        size === "xl"
          ? "h-[min(42.5rem,90dvh)] max-h-[90dvh] w-[min(57.5rem,calc(100vw-2rem))] max-md:h-dvh max-md:max-h-none max-md:w-screen max-md:max-w-none max-md:rounded-none"
          : size === "lg"
            ? "h-[min(40rem,90dvh)] max-h-[90dvh] w-[min(51.25rem,calc(100vw-2rem))] max-md:h-dvh max-md:max-h-none max-md:w-screen max-md:max-w-none max-md:rounded-none"
            : "max-h-[90dvh] w-[min(40rem,calc(100vw-2rem))]",
        "overflow-hidden rounded-(--mc-radius-lg) border border-solid border-line bg-bg shadow-(--mc-shadow)",
        "font-sans text-(length:--mc-text-base) leading-(--mc-leading) text-fg",
        "backdrop:bg-(--mc-scrim)",
        "transition-[opacity,translate] duration-(--mc-duration) ease-(--mc-ease) starting:open:translate-y-2 starting:open:opacity-0",
        FOCUS_RING,
        className,
      ].join(" ")}
    >
      {bare ? (
        typeof children === "function" ? (
          children({ titleId, close: requestClose })
        ) : (
          children
        )
      ) : (
        <>
          <div
            data-testid="dialog-header"
            className={`flex flex-col gap-2 ${size === "md" ? "px-5 pt-3" : "border-0 border-b border-solid border-line px-7 py-3 pe-4"}`}
          >
            {/* The title and the Close X are one row, the X pinned at the top right of the dialog (the owner, 17
                December 2026: in the glossary it sat below the title and the search). Anything else the header
                carries (headerExtras: a search field) is its own row under them. */}
            <div className="flex items-start gap-4">
              <div className="me-auto flex min-w-0 flex-1 flex-col gap-1">
                <h2
                  id={titleId}
                  className="m-0 text-(length:--mc-text-lg) leading-tight font-bold [overflow-wrap:anywhere]"
                >
                  {title}
                </h2>
                {description ? (
                  <p id={descriptionId} className="m-0 text-muted">
                    {description}
                  </p>
                ) : null}
              </div>
              <CloseButton
                className="-mt-1 shrink-0"
                onClick={requestClose}
                aria-describedby={refused && cannotClose ? reasonId : undefined}
              />
            </div>
            {headerExtras}
          </div>
          {cannotClose ? (
            <p id={reasonId} role="status" className="m-0 px-4 font-bold text-(length:--mc-text-base) text-fg">
              {refused ? cannotClose : ""}
            </p>
          ) : null}
          <div
            ref={body}
            className={`min-h-0 flex-1 overflow-y-auto ${size === "md" ? "px-5 py-4" : "p-0"} ${bodyClassName}`}
          >
            {typeof children === "function" ? null : children}
          </div>
        </>
      )}
      {footer ? (
        <div
          ref={footerEl}
          className={`flex flex-wrap items-center justify-end gap-(--mc-size-gap) ${size === "md" ? "px-5 pb-5" : "border-0 border-t border-solid border-line px-7 py-3"}`}
        >
          {footer}
        </div>
      ) : null}
    </dialog>
  );
}

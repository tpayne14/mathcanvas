import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "./Button";

export interface ModalProps {
  open: boolean;
  title: string;
  onClose(): void;
  children: ReactNode;
  /** Optional element to focus when the dialog opens (defaults to the first field). */
  initialFocus?: () => HTMLElement | null;
  footer?: ReactNode;
}

/**
 * A native modal <dialog>: the browser handles focus trapping, Escape and
 * hiding the rest of the page from assistive technology.
 */
export function Modal({ open, title, onClose, children, initialFocus, footer }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const returnTo = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      returnTo.current = document.activeElement as HTMLElement | null;
      dialog.showModal();
      const target = initialFocus?.() ?? dialog.querySelector<HTMLElement>("input, select, textarea");
      target?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initialFocus is read once on open
  }, [open]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const onDialogClose = () => {
      onClose();
      // Browsers usually restore focus themselves; only step in if focus was lost,
      // and never pull focus back from somewhere the app deliberately moved it.
      const target = returnTo.current;
      requestAnimationFrame(() => {
        const lost = !document.activeElement || document.activeElement === document.body;
        if (lost && target?.isConnected) target.focus();
      });
    };
    dialog.addEventListener("close", onDialogClose);
    return () => dialog.removeEventListener("close", onDialogClose);
  }, [onClose]);

  // A click outside the dialog (on the dimmed page) closes it, like Escape.
  // Only when the press started outside too, so selecting text that ends
  // outside doesn't close it.
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const outside = (e: MouseEvent) => {
      if (e.target !== dialog) return false;
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    const onDown = (e: MouseEvent) => (pressedOutside = outside(e));
    const onClick = (e: MouseEvent) => {
      if (pressedOutside && outside(e)) dialog.close();
      pressedOutside = false;
    };
    dialog.addEventListener("mousedown", onDown);
    dialog.addEventListener("click", onClick);
    return () => {
      dialog.removeEventListener("mousedown", onDown);
      dialog.removeEventListener("click", onClick);
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className="m-auto max-h-[90dvh] w-[min(40rem,calc(100vw-2rem))] overflow-y-auto rounded-lg border-2 border-border bg-bg p-0 text-fg backdrop:bg-black/60"
    >
      {open ? (
        <div className="flex flex-col gap-4 p-5">
          <div className="flex items-start justify-between gap-4">
            <h2 id={titleId} className="text-xl font-bold">
              {title}
            </h2>
            <Button icon={<X size={20} />} iconOnly onClick={() => ref.current?.close()}>
              Close
            </Button>
          </div>
          {children}
          {footer}
        </div>
      ) : null}
    </dialog>
  );
}

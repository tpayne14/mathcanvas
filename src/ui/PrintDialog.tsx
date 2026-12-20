import { useId, useState } from "react";
import { Printer } from "lucide-react";
import { Button, Dialog, SegmentedControl, Switch } from "./base";
import type { PrintScope } from "./print";

/** The last choices, kept for the session (not saved in settings). */
let lastScope: PrintScope = "this";
let lastWorksheet = false;

/** "Print": which pages, plain or a blank worksheet (Track E step E2). The browser's own print dialog follows, and it can save a PDF. */
export function PrintDialog({
  open,
  onClose,
  onPrint,
  pageCount,
  worksheet,
}: {
  open: boolean;
  onClose(): void;
  onPrint(scope: PrintScope, worksheet: boolean): void;
  pageCount: number;
  /** Set when the dialog is opened by a worksheet command: the switch starts on. */
  worksheet?: boolean;
}) {
  const [scope, setScope] = useState<PrintScope>(lastScope);
  const [sheet, setSheet] = useState(lastWorksheet);
  const labelId = useId();
  // Each time it opens: the last choices, with the worksheet switch on if a worksheet command asked.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setScope(lastScope);
      setSheet(worksheet ? true : lastWorksheet);
    }
  }
  const one = pageCount < 2;
  const chosenScope: PrintScope = one ? "this" : scope;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Print"
      footer={
        <>
          <Button variant="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            className="min-h-(--mc-size-target-key)"
            icon={<Printer size={18} />}
            onClick={() => {
              lastScope = chosenScope;
              lastWorksheet = sheet;
              onPrint(chosenScope, sheet);
              onClose();
            }}
          >
            Print
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <span id={labelId}>Pages</span>
          {one ? (
            <span>This page (the board has one page)</span>
          ) : (
            <SegmentedControl
              aria-labelledby={labelId}
              options={[
                { value: "this", label: "This page" },
                { value: "all", label: `All pages (${pageCount})` },
              ]}
              value={scope}
              onValueChange={setScope}
            />
          )}
        </div>
        <Switch
          label="Blank worksheet"
          description="A copy to hand out: only what was added in Teacher mode and the page's background, with a name and date line."
          checked={sheet}
          onCheckedChange={setSheet}
        />
        <p className="m-0 text-muted">In the print window, choose Save as PDF to make a file. Nothing is uploaded.</p>
      </div>
    </Dialog>
  );
}

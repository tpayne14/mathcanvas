import { Printer } from "lucide-react";
import { Button, Dialog } from "./base";
import type { PrintScope } from "./print";

/** "Print or save as PDF": which pages (Track E step E2). The browser's own print dialog follows, and it can save a PDF. */
export function PrintDialog({
  open,
  onClose,
  onPrint,
  pageCount,
  worksheet = false,
}: {
  open: boolean;
  onClose(): void;
  onPrint(scope: PrintScope): void;
  pageCount: number;
  /** A worksheet: what students added is left out, and each page has a name and date line. */
  worksheet?: boolean;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={worksheet ? "Print as a worksheet" : "Print or save as PDF"}
      description={
        worksheet
          ? "A blank copy to hand out: what you added in Teacher mode and the page's background, without what students added, and a name and date line at the top of each page. Choose Save as PDF in the print window to make a file. Nothing is uploaded."
          : "Each page of the board is one printed page, black on white. In the print window that opens, choose Save as PDF to make a file. Nothing is uploaded."
      }
      footer={<Button onClick={onClose}>Cancel</Button>}
    >
      <ul aria-label="What to print" className="m-0 flex list-none flex-col gap-(--mc-size-gap) p-0">
        <li>
          <Button
            className="w-full justify-start text-start"
            icon={<Printer size={18} />}
            onClick={() => {
              onPrint("this");
              onClose();
            }}
          >
            This page
          </Button>
        </li>
        <li>
          <Button
            className="w-full justify-start text-start"
            icon={<Printer size={18} />}
            disabled={pageCount < 2}
            onClick={() => {
              onPrint("all");
              onClose();
            }}
          >
            All pages{pageCount > 1 ? ` (${pageCount})` : ""}
          </Button>
        </li>
      </ul>
    </Dialog>
  );
}

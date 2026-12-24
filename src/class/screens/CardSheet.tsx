/**
 * Cards to print, one student or a whole class. They exist only while this is on screen: the secrets in them can't be
 * asked for again, and are kept nowhere. Printing shows the sheet alone (src/index.css).
 */
import { useEffect, useRef } from "react";
import { Button } from "../../ui/base";
import { FOCUS_RING } from "../../ui/base/styles";
import type { PrintedCard } from "../logic/joining";
import { QrPicture } from "./QrPicture";
import { WRAP } from "./ui";

const WHOSE = {
  own: "For your own device. It works once.",
  shared: "For shared computers. Keep it safe: it works every time.",
} as const;

export function CardSheet({ cards, className, onDone }: { cards: PrintedCard[]; className: string; onDone(): void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <section data-card-sheet aria-labelledby="sheet-heading" className="flex flex-col gap-3">
      <div data-print="hide" className="flex flex-col gap-3">
        <h2 id="sheet-heading" ref={heading} tabIndex={-1} className={`m-0 text-(length:--mc-text-lg) ${FOCUS_RING}`}>
          Cards to print
        </h2>
        <p className="m-0">
          Print these now: they can't be shown again. Any older card of the same kind has stopped working.
        </p>
        <p className="m-0 flex flex-wrap gap-(--mc-size-gap)">
          <Button variant="primary" onClick={() => window.print()}>
            Print
          </Button>
          <Button onClick={onDone}>Done</Button>
        </p>
      </div>
      {cards.length === 0 ? <p>There are no students in this class yet.</p> : null}
      <ul
        aria-label="Cards"
        className="mc-cards m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-0 p-0"
      >
        {cards.map((card) => (
          <li
            key={card.studentId}
            className={`flex break-inside-avoid flex-col items-center gap-2 border-2 border-dashed border-border p-4 text-center ${WRAP}`}
          >
            <b className="text-(length:--mc-text-lg)">{card.name}</b>
            <span>{className}</span>
            <QrPicture text={card.link} label={`QR code for ${card.name}`} />
            <span>On the joining page of MathCanvas, choose Scan my card.</span>
            <span>{WHOSE[card.kind]}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

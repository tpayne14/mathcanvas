/**
 * The report on the screen and on paper: the engine's own blocks as React elements, so nothing anyone typed is ever
 * read as markup. Printing (PDF is printing) shows the same blocks alone on the page.
 */
import type { ReactNode } from "react";
import type { Block, ReportDocument } from "../../logic/reports/layout";
import { WRAP } from "../ui";
import { Graph, GraphWords } from "./Graph";

const CELL = "border border-solid border-current p-1 text-start align-top";

function BlockView({ block, iep, theme }: { block: Block; iep: boolean; theme: "screen" | "print" }) {
  if (block.type === "paragraph") return <p className={`m-0 whitespace-pre-wrap ${WRAP}`}>{block.text}</p>;
  if (block.type === "list")
    return (
      <ul className="m-0">
        {block.items.map((item, i) => (
          <li key={i} className={WRAP}>
            {item}
          </li>
        ))}
      </ul>
    );
  if (block.type === "graph")
    return (
      <>
        <Graph data={block.graph} iep={iep} theme={theme} />
        <GraphWords data={block.graph} iep={iep} />
      </>
    );
  if (block.type === "samples")
    return (
      <ul className="m-0">
        {block.samples.map((sample) => (
          <li key={sample.id} className={WRAP}>
            {sample.title}
          </li>
        ))}
      </ul>
    );
  const { caption, head, rows, rowHeads } = block;
  return (
    <div className="w-full min-w-0 overflow-x-auto">
      <table className="border-collapse text-(length:--mc-text-sm)">
        <caption className="sr-only">{caption}</caption>
        {head ? (
          <thead>
            <tr>
              {head.map((h, i) =>
                h ? (
                  <th key={i} scope="col" className={CELL}>
                    {h}
                  </th>
                ) : (
                  <td key={i} className={CELL} />
                ),
              )}
            </tr>
          </thead>
        ) : null}
        <tbody>
          {rows.map((row, r) => (
            <tr key={r}>
              {row.map((cell, i) =>
                rowHeads && i === 0 ? (
                  <th key={i} scope="row" className={CELL}>
                    {cell}
                  </th>
                ) : (
                  <td key={i} className={`${CELL} ${WRAP}`}>
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** `level`: the title's heading level (1 on paper, 3 under the preview's own heading). */
export function ReportView({
  report: { title, meta, sections, iep },
  level,
  theme,
}: {
  report: ReportDocument;
  level: 1 | 3;
  theme: "screen" | "print";
}) {
  const heading = (depth: number, children: ReactNode) => {
    const Tag = `h${depth}` as "h1" | "h2" | "h3" | "h4";
    return <Tag className={`m-0 ${WRAP}`}>{children}</Tag>;
  };
  return (
    <article className="flex min-w-0 flex-col gap-3">
      {heading(level, title)}
      <p className={`m-0 ${WRAP}`}>
        {meta.map((line) => (
          <span key={line} className="block">
            {line}
          </span>
        ))}
      </p>
      {sections.map((section) => (
        <section key={section.key} className="flex min-w-0 flex-col gap-2">
          {heading(level + 1, section.heading)}
          {section.blocks.map((block, i) => (
            <BlockView key={i} block={block} iep={iep} theme={theme} />
          ))}
        </section>
      ))}
    </article>
  );
}

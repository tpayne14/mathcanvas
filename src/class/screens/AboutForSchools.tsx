/**
 * /class/about-for-schools: what an administrator reads before approving a pilot, to print. The words are
 * docs/admin-review.md itself, built into the page, so there is one copy. It asks the server nothing.
 */
import document from "../../../docs/admin-review.md?raw";
import { Button } from "../../ui/base";
import { ShellKeyHint } from "../../ui/shell/KeyHint";
import { parseMarkdown, type Block } from "../logic/markdown";
import { Screen, WRAP } from "./ui";

const HINT = { kind: "mode", mode: "aboutSchools" } as const;
const [title, ...body] = parseMarkdown(document);

function Part({ block }: { block: Block }) {
  if (block.type === "list")
    return (
      <ul className={`m-0 flex list-disc flex-col gap-2 pl-6 ${WRAP}`}>
        {block.items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    );
  if (block.type === "paragraph") return <p className={`m-0 ${WRAP}`}>{block.text}</p>;
  const Heading = block.level === 3 ? "h3" : "h2";
  return <Heading className={`m-0 mt-2 break-after-avoid text-(length:--mc-text-lg) ${WRAP}`}>{block.text}</Heading>;
}

export function AboutForSchools() {
  return (
    <Screen heading={title && title.type === "heading" ? title.text : "Information for school review"}>
      <div data-print="hide" className="min-w-0 [&>p]:mx-0 [&>p]:w-full">
        <ShellKeyHint context={HINT} />
      </div>
      <p data-print="hide" className="m-0 flex flex-wrap gap-(--mc-size-gap)">
        <Button variant="primary" onClick={() => window.print()}>
          Print or save as PDF
        </Button>
      </p>
      {body.map((block, i) => (
        <Part key={i} block={block} />
      ))}
    </Screen>
  );
}

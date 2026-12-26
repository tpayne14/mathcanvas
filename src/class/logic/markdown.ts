/**
 * The little bit of Markdown the document for schools is written in (docs/admin-review.md): headings of one to three
 * `#`, paragraphs and `- ` lists. Text only: nothing inside a line is read as markup, and nothing is made into HTML.
 */
export type Block =
  | { type: "heading"; level: 1 | 2 | 3; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; items: string[] };

export function parseMarkdown(source: string): Block[] {
  const blocks: Block[] = [];
  // A blank line ends a paragraph or a list.
  let open: Block | null = null;
  for (const raw of source.split("\n")) {
    const line = raw.trim();
    const heading = /^(#{1,3}) +(.+)$/.exec(line);
    if (!line) open = null;
    else if (heading) {
      blocks.push({ type: "heading", level: heading[1]!.length as 1 | 2 | 3, text: heading[2]! });
      open = null;
    } else if (line.startsWith("- ")) {
      if (open?.type !== "list") blocks.push((open = { type: "list", items: [] }));
      open.items.push(line.slice(2));
    } else if (open?.type === "paragraph") open.text += ` ${line}`;
    else if (open?.type === "list") open.items[open.items.length - 1] += ` ${line}`;
    else blocks.push((open = { type: "paragraph", text: line }));
  }
  return blocks;
}

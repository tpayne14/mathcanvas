/**
 * The report as a Word file, with the `docx` package (docs/roadmap.md, Decisions), loaded only when one is made.
 * Word needs ordinary pictures, and drawing SVG takes a browser's canvas, so the screen hands over the graph (and
 * any SVG samples) as PNG. Without one, the graph is given in words.
 */
import type { Paragraph, Table } from "docx";
import { graphSummary } from "./graph";
import { layoutReport, sampleSource, type Block, type Report } from "./layout";
import type { Wording } from "./sentences";
import { clean } from "./text";
import type { SampleInput } from "./types";

export interface Picture {
  type: "png" | "jpg" | "gif";
  data: Uint8Array;
  /** In pixels. */
  width: number;
  height: number;
}

export interface DocxPictures {
  graph?: Picture;
  /** By the sample's id. */
  samples?: Record<string, Picture>;
}

/** The text width of a US letter page with one-inch margins, in pixels. */
const PAGE_WIDTH = 624;

/** A sample's own picture where Word can read it and its size is known. */
function ownPicture(sample: SampleInput): Picture | null {
  const source = sampleSource(sample);
  const found = source?.match(/^data:image\/(png|jpeg|gif);base64,(.*)$/);
  if (!found) return null;
  let data: Uint8Array;
  try {
    data = Uint8Array.from(atob(found[2]!), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
  const type = found[1] === "jpeg" ? "jpg" : (found[1] as "png" | "gif");
  let { width, height } = sample;
  // A PNG says its own size, at bytes 16 to 23.
  if (!(width && height) && type === "png" && data.length >= 24) {
    const view = new DataView(data.buffer);
    width = view.getUint32(16);
    height = view.getUint32(20);
  }
  return width && height ? { type, data, width, height } : null;
}

export async function toDocx(report: Report, wording: Wording, pictures: DocxPictures = {}): Promise<Blob> {
  const docx = await import("docx");
  const { title, meta, sections, iep } = layoutReport(report, wording);

  const paragraph = (text: string, more: ConstructorParameters<typeof docx.Paragraph>[0] = {}) =>
    new docx.Paragraph({
      ...(more as object),
      children: clean(text)
        .split(/\r\n|\r|\n/)
        .map((line, i) => new docx.TextRun({ text: line, break: i ? 1 : 0 })),
    });
  const image = ({ type, data, width, height }: Picture, alt: string) => {
    const scale = Math.min(1, PAGE_WIDTH / width);
    return new docx.Paragraph({
      children: [
        new docx.ImageRun({
          type,
          data,
          transformation: { width: Math.round(width * scale), height: Math.round(height * scale) },
          altText: { name: clean(alt), title: clean(alt), description: clean(alt) },
        }),
      ],
    });
  };
  const bullet = (text: string) => paragraph(text, { bullet: { level: 0 } });

  const blockChildren = (block: Block): (Paragraph | Table)[] => {
    if (block.type === "paragraph") return [paragraph(block.text)];
    if (block.type === "list") return block.items.map(bullet);
    if (block.type === "graph") {
      const summary = graphSummary(block.graph, { iep });
      return pictures.graph ? [image(pictures.graph, summary)] : [paragraph(summary)];
    }
    if (block.type === "samples") {
      return block.samples.flatMap((sample) => {
        const picture = pictures.samples?.[sample.id] ?? ownPicture(sample);
        return [...(picture ? [image(picture, sample.title)] : []), paragraph(sample.title)];
      });
    }
    const rows = block.head ? [block.head, ...block.rows] : block.rows;
    return [
      paragraph(block.caption),
      new docx.Table({
        width: { size: 100, type: docx.WidthType.PERCENTAGE },
        rows: rows.map(
          (row, r) =>
            new docx.TableRow({
              tableHeader: Boolean(block.head) && r === 0,
              cantSplit: true,
              children: row.map((cell) => new docx.TableCell({ children: [paragraph(cell)] })),
            }),
        ),
      }),
    ];
  };

  const document = new docx.Document({
    title: clean(title),
    creator: "MathCanvas",
    lastModifiedBy: "MathCanvas",
    sections: [
      {
        properties: { page: { size: { width: 12240, height: 15840 } } },
        children: [
          paragraph(title, { heading: docx.HeadingLevel.HEADING_1 }),
          ...meta.map((line) => paragraph(line)),
          ...sections.flatMap((section) => [
            paragraph(section.heading, { heading: docx.HeadingLevel.HEADING_2 }),
            ...section.blocks.flatMap(blockChildren),
          ]),
        ],
      },
    ],
  });
  return docx.Packer.toBlob(document);
}

/**
 * The progress graph on the screen. The report engine describes the drawing as plain elements (graph.ts, `graphNodes`)
 * and React makes them: no markup is ever parsed, so nothing a person typed can become part of the page (Trusted
 * Types stays on, and there is no policy for this).
 */
import { createElement, useEffect, useId, useRef, useState, type ReactElement } from "react";
import { graphNodes, graphSummary, type GraphData, type SvgNode } from "../../logic/reports/graph";

const camel = (name: string) =>
  name.startsWith("aria-") ? name : name.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

function element({ tag, attrs, body }: SvgNode, key: number): ReactElement {
  const props = Object.fromEntries(Object.entries(attrs).map(([name, value]) => [camel(name), value]));
  return createElement(tag, { ...props, key }, Array.isArray(body) ? body.map(element) : body);
}

/** Drawn at the width it is shown, so its words stay their own size; shrunk only below the narrowest drawing. */
export function Graph({
  data,
  iep = false,
  theme = "screen",
}: {
  data: GraphData;
  iep?: boolean;
  theme?: "screen" | "print";
}) {
  const here = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const id = useId().replace(/\W/g, "");
  useEffect(() => {
    const el = here.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      const now = Math.round(entry!.contentRect.width);
      if (now) setWidth(Math.min(900, now));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const node = graphNodes(data, { theme, iep, width, idPrefix: `graph-${id}` });
  return (
    <div ref={here} className="w-full min-w-0 [&>svg]:h-auto [&>svg]:max-w-full">
      {element(node, 0)}
    </div>
  );
}

export function GraphWords({ data, iep = false }: { data: GraphData; iep?: boolean }) {
  return <p className="m-0 [overflow-wrap:anywhere]">{graphSummary(data, { iep })}</p>;
}

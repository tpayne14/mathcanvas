import { ExternalLink, Unlink } from "lucide-react";
import { useState } from "react";
import type { WorkspaceActions } from "../../doc/actions";
import { linkInText, linkName, linkOf, webLink } from "../../doc/links";
import type { DocObject } from "../../doc/types";
import { Button } from "../base";
import { TextField } from "../fields";

/**
 * The link on a text block, shape, drawing or picture: a field to type it in
 * (Enter or leaving the field links it; emptied, the link goes), and a real
 * link that opens it in a new tab, for the keyboard and screen readers. Text
 * with a web address written in it links there without one being typed.
 */
export function LinkDetails({
  obj,
  actions,
  inputRef,
}: {
  obj: DocObject;
  actions: WorkspaceActions;
  inputRef?: (el: HTMLInputElement | null) => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const link = linkOf(obj);
  const written = obj.type === "text" || obj.type === "shape" ? linkInText(obj.text) : null;
  const hint = obj.link
    ? "Empty it to take the link away."
    : written
      ? `The web address in its text, ${linkName(written)}, is its link. Type another to link it somewhere else.`
      : "A web address, like example.com. The board shows a link icon on it, and Ctrl + click opens it.";
  return (
    <div className="flex flex-col gap-2" data-testid="link-details">
      <TextField
        label="Link"
        value={obj.link ?? ""}
        placeholder={written ? linkName(written) : "example.com"}
        hint={hint}
        inputRef={inputRef}
        onCommit={(typed) => {
          if (typed.trim() && !webLink(typed)) {
            setProblem(`“${typed.trim()}” isn't a web address. Try one like example.com.`);
            return;
          }
          setProblem(null);
          actions.setLink([obj.id], typed.trim() ? typed : null);
        }}
      />
      {problem ? (
        <p role="alert" className="text-sm font-semibold text-danger">
          {problem}
        </p>
      ) : null}
      {link ? (
        <div className="flex flex-wrap gap-2">
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="open-link"
            className="inline-flex min-h-(--mc-size-target) min-w-(--mc-size-target) items-center justify-center gap-2 rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border bg-surface px-2.5 py-1 leading-tight text-fg underline hover:bg-surface-2"
          >
            <ExternalLink size={18} aria-hidden="true" className="shrink-0" />
            Open {linkName(link)}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
          {obj.link ? (
            <Button icon={<Unlink size={18} />} onClick={() => actions.setLink([obj.id], null)}>
              Remove link
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

import { Cable, Unplug } from "lucide-react";
import { announce } from "../a11y/announcer";
import { pointsOf, offeredFrom, linkBetween } from "../canvas/svg/connectionPoints";
import { describeLink, effectiveLinks, linkKey, linksOf, portLabel } from "../doc/connections";
import { displayName } from "../doc/naming";
import type { Link, WorkspaceDocument } from "../doc/types";
import { closeConnectDialog, useConnectMode } from "./connectMode";
import { Button, Dialog } from "./base";

/**
 * "Connect to…" and "Disconnect…" (Track N, step N3): the way to connect with a switch, the keyboard, a voice or a
 * finger that can't drag. "Connect to…" lists, for each attachment point of the object, every point it may be joined
 * to, by name; "Disconnect…" lists the links the object is in. The same `connect` and `disconnect` commands as tapping
 * or dragging the points.
 */
export function ConnectDialog({
  doc,
  onConnect,
  onDisconnect,
}: {
  doc: WorkspaceDocument;
  onConnect(link: Link): { ok: boolean; message: string };
  /** A link that is stored is disconnected; one the older fields stand for is unlinked. */
  onDisconnect(link: Link, stored: boolean): void;
}) {
  const dialog = useConnectMode((s) => s.dialog);
  const obj = dialog ? doc.objects[dialog.id] : undefined;
  const open = Boolean(dialog && obj);
  const mine = (link: Link) => link.from.object === dialog?.id || link.to.object === dialog?.id;

  const connecting = dialog?.mode === "connect" && obj;
  const groups = connecting
    ? pointsOf(doc, obj.id, true)
        .map((p) => ({ point: p, targets: offeredFrom(doc, p.port) }))
        .filter((g) => g.targets.length)
    : [];
  const links = dialog?.mode === "disconnect" ? effectiveLinks(doc).filter(mine) : [];
  const stored = new Set(linksOf(doc).map(linkKey));

  return (
    <Dialog
      open={open}
      title={dialog?.mode === "disconnect" ? "Disconnect" : "Connect to…"}
      description={
        obj
          ? dialog?.mode === "disconnect"
            ? `Choose a connection of ${displayName(obj)} to take away.`
            : `Choose where ${displayName(obj)} is connected to.`
          : undefined
      }
      onClose={closeConnectDialog}
      footer={
        <Button variant="quiet" onClick={closeConnectDialog}>
          Cancel
        </Button>
      }
    >
      {connecting ? (
        groups.length ? (
          groups.map(({ point, targets }) => (
            <section key={point.name} className="mb-3" aria-label={point.name}>
              <h3 className="m-0 mb-2 text-(length:--mc-text-base) font-semibold">{point.name}</h3>
              <ul className="m-0 flex list-none flex-col gap-(--mc-size-gap) p-0">
                {targets.map((target) => (
                  <li key={portLabel(doc, target)}>
                    <Button
                      icon={<Cable size={18} />}
                      className="w-full justify-start"
                      onClick={() => {
                        const link = linkBetween(doc, point.port, target);
                        closeConnectDialog();
                        if (!link) return;
                        const out = onConnect(link);
                        announce(out.ok ? `Connected. ${describeLink(doc, link)}.` : out.message);
                      }}
                    >
                      {portLabel(doc, target)}
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        ) : (
          <p className="m-0">Nothing on the board can be connected to this yet.</p>
        )
      ) : links.length ? (
        <ul className="m-0 flex list-none flex-col gap-(--mc-size-gap) p-0" aria-label="Connections">
          {links.map((link) => (
            <li key={linkKey(link)}>
              <Button
                icon={<Unplug size={18} />}
                className="w-full justify-start"
                onClick={() => {
                  closeConnectDialog();
                  onDisconnect(link, stored.has(linkKey(link)));
                }}
              >
                {describeLink(doc, link)}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0">It isn't connected to anything.</p>
      )}
    </Dialog>
  );
}

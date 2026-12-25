/**
 * Asks before something unsaved is lost (logic/leave.ts): the question itself, a press on any link of the page, and the
 * browser's own question for closing or reloading the tab.
 */
import { useEffect } from "react";
import { Button, Dialog } from "../../ui/base";
import { mayLeave, unsaved, useLeave } from "../logic/leave";
import { WRAP } from "./ui";

export function LeaveGuard() {
  const asking = useLeave((s) => s.asking);
  useEffect(() => {
    const click = (event: MouseEvent) => {
      if (!unsaved() || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
      const link = (event.target as Element).closest<HTMLAnchorElement>("a[href]");
      if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      if (link.getAttribute("href")!.startsWith("#")) return;
      event.preventDefault();
      event.stopPropagation();
      void mayLeave().then((may) => may && link.click());
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (unsaved()) event.preventDefault();
    };
    document.addEventListener("click", click, true);
    window.addEventListener("beforeunload", unload);
    return () => {
      document.removeEventListener("click", click, true);
      window.removeEventListener("beforeunload", unload);
    };
  }, []);
  if (!asking) return null;
  return (
    <Dialog
      open
      title="Leave without saving?"
      onClose={() => asking.answer(false)}
      footer={
        <>
          <Button variant="primary" onClick={() => asking.answer(false)}>
            Stay
          </Button>
          <Button variant="danger" onClick={() => asking.answer(true)}>
            Leave without them
          </Button>
        </>
      }
    >
      <p className={`m-0 ${WRAP}`}>Some marks aren't saved: {asking.why} Leave anyway?</p>
    </Dialog>
  );
}

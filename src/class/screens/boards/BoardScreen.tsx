/** /class/board/:id: the app's own board, showing a board saved online. */
import { useEffect, useState } from "react";
import { Cloud } from "lucide-react";
import { App, type BoardKeeper } from "../../../App";
import { announce } from "../../../a11y/announcer";
import { LiveRegions } from "../../../a11y/LiveRegions";
import { useApplySettings, useResolvedSettings } from "../../../settings/settings";
import { Button } from "../../../ui/base";
import { openBoard, type OpenBoard } from "../../logic/boards/open";
import { LINK } from "../ui";
import { SaveNote, SaveWarning } from "./SaveNote";
import { useStatus } from "./status";
import { where } from "./words";

const toMyBoards = () => window.location.assign("/class/boards");

function Kept({ board }: { board: OpenBoard }) {
  const status = useStatus(board);
  const said = where(status);
  const warn = said.warn || status.bad > 0;
  // Read out when something starts to need saying.
  useEffect(() => {
    if (warn) announce(said.words);
  }, [warn, said.words]);
  const keeper: BoardKeeper = {
    note: <SaveNote board={board} />,
    warning: warn ? <SaveWarning board={board} /> : null,
    menuItems: [{ label: "My boards", icon: <Cloud size={20} />, onSelect: toMyBoards }],
  };
  return <App workspace={board.workspace} keeper={keeper} />;
}

export function BoardScreen({ userId, boardId }: { userId: string; boardId: string }) {
  const [tries, setTries] = useState(0);
  const [board, setBoard] = useState<OpenBoard | null>(null);
  const [arrived, setArrived] = useState<boolean | null>(null);
  useApplySettings(useResolvedSettings());
  useEffect(() => {
    document.title = "Board · MathCanvas";
    const opening = openBoard(userId, boardId);
    let left = false;
    void opening.arrive().then((here) => {
      if (left) return;
      setBoard(opening);
      setArrived(here);
    });
    return () => {
      left = true;
      setBoard(null);
      setArrived(null);
      void opening.close();
    };
  }, [userId, boardId, tries]);

  if (board && arrived) return <Kept board={board} />;
  return (
    <main className="flex min-h-dvh flex-col items-start gap-(--mc-size-gap) bg-bg p-4 font-sans text-(length:--mc-text-base) leading-(--mc-leading) text-fg">
      {arrived === false ? (
        <>
          <h1 className="m-0 text-(length:--mc-text-xl) leading-tight">This board couldn't be opened</h1>
          <p className="m-0">
            It isn't on this device yet, and it couldn't be fetched. Check the internet connection, and that it hasn't
            been deleted.
          </p>
          <Button variant="primary" onClick={() => setTries((n) => n + 1)}>
            Try again
          </Button>
          <a href="/class/boards" className={LINK}>
            My boards
          </a>
        </>
      ) : (
        <h1 className="m-0 text-(length:--mc-text-xl)">Opening your board…</h1>
      )}
      <LiveRegions />
    </main>
  );
}

import { useSyncExternalStore } from "react";
import type { OpenBoard } from "../../logic/boards/open";

/** Renders again when what the queue knows about an open board changes. */
export const useStatus = (board: OpenBoard) => useSyncExternalStore(board.sync.subscribe, board.sync.status);

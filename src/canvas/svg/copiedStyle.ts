import { create } from "zustand";
import type { ObjectStyle } from "../../doc/types";

/**
 * The style "Copy style" took, for "Paste style": kept here (not in the board) so the context bar's ··· menu
 * and the right-click menu both know whether one is waiting.
 */
export const useCopiedStyle = create<{ style: ObjectStyle | null }>(() => ({ style: null }));

export const setCopiedStyle = (style: ObjectStyle | null) => useCopiedStyle.setState({ style });

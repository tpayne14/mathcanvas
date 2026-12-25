import { ArrowUp, Lightbulb, Search, Sparkles, Star, ThumbsUp, type LucideIcon } from "lucide-react";
import type { StickerKind } from "../doc/stickers";

/** Each sticker's icon, beside its words on the board, in the + menu and in the list. */
export const STICKER_ICONS: Record<StickerKind, LucideIcon> = {
  wellDone: Star,
  goodEffort: ThumbsUp,
  greatThinking: Lightbulb,
  checkThis: Search,
  nearlyThere: ArrowUp,
  neatWork: Sparkles,
};

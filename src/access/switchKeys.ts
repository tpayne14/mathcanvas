import { useSettings } from "../settings/settings";
import { switchKey } from "./typing";

/**
 * Whether this key is a switch right now: switch scanning is on and the key is one of its two (Space and Enter by
 * default). The scanner takes such a key; the app's own key handling on the board (Enter edits the selected object,
 * Enter places a tool) must leave it alone, or a switch user's choice would also edit what is selected.
 */
export function isSwitchKey(e: Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey">): boolean {
  const { scanning, typingKeys, scanKeyNext, scanKeySelect } = useSettings.getState();
  if (scanning === "off") return false;
  return switchKey(e, { inField: false, active: true, scanning, typingKeys, scanKeyNext, scanKeySelect }) !== null;
}

import { create } from "zustand";
import type { Box, ScanState } from "./scanning";

/** What the scanning panel shows and can do: set by `useScanning` while switch scanning is on. */
interface ScanStore {
  state: ScanState;
  /** Where the box being typed in is, for the panel beside it (null: no field has the focus). */
  field: Box | null;
  controls: { back?(): void; exit?(): void };
}

export const useScan = create<ScanStore>()(() => ({
  state: { active: false, label: "", depth: 0, typing: false },
  field: null,
  controls: {},
}));

let held = 0;

/**
 * Lets the scanning keys through to something that is listening for a key to use (Settings → Switch scanning, "Change"),
 * until the returned function is called.
 */
export function holdScanKeys(): () => void {
  held += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    held -= 1;
  };
}

export const scanKeysHeld = () => held > 0;

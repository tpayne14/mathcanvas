/**
 * Dwell to click and switch scanning on the class pages, with the board's own code and settings. There is no board
 * here, so there are no board objects to rest on or scan.
 */
import { useDwell } from "../../access/useDwell";
import { useScanning } from "../../access/useScanning";

const noBoard = { current: null };

export function useAccess(): void {
  useDwell(noBoard, () => {});
  useScanning({ objects: () => [], box: () => null, select: () => {} });
}

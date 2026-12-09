import { ArrowLeft, X } from "lucide-react";
import { useScan } from "../../access/scanState";
import { useSettings } from "../../settings/settings";
import { Button } from "../base";
import { ISLAND } from "../base/styles";

/**
 * The scanning panel (roadmap 2.2): shown while switch scanning is on. It says where the ring is, and holds the
 * two items every level ends with: Back (one level up, not at the top) and Exit scanning. They are real buttons, so
 * a mouse or a finger can press them too; the scanner finds them by `data-scan-back` and `data-scan-exit`.
 */
export function ScanPanel() {
  const mode = useSettings((s) => s.scanning);
  const { state, controls } = useScan();
  if (mode === "off") return null;
  return (
    <div
      role="group"
      aria-label="Switch scanning"
      data-scan-skip=""
      data-testid="scan-panel"
      className={`${ISLAND} pointer-events-auto fixed top-20 left-1/2 z-(--mc-z-top) -translate-x-1/2 items-center`}
    >
      <span className="px-2 font-semibold" data-testid="scan-label">
        {state.active ? state.label : "Scanning is stopped"}
      </span>
      {state.depth > 0 ? (
        <Button data-scan-back="" icon={<ArrowLeft size={20} />} onClick={() => controls.back?.()}>
          Back
        </Button>
      ) : null}
      <Button data-scan-exit="" icon={<X size={20} />} onClick={() => controls.exit?.()}>
        Exit scanning
      </Button>
    </div>
  );
}

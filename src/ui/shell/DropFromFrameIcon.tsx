/**
 * The "Drop objects from frame" icon: a frame (a square) with an arrow leaving it at the corner, so it reads as
 * objects going out of a box and not as a download (the owner, 17 December 2026). Drawn as the other icons are
 * (24 units, a 2-unit line in the text's color, round ends).
 */
export function DropFromFrameIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-icon="drop-from-frame"
    >
      <rect x="2.5" y="2.5" width="12" height="12" rx="2" strokeDasharray="3 2.5" />
      <path d="M9 9l12 12" />
      <path d="M15 21h6v-6" />
    </svg>
  );
}

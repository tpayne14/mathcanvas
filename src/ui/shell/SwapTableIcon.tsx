/**
 * The Swap rows and columns icon: a square split along its diagonal, with a curved two-way arrow over it,
 * drawn as the other icons are (24 units, a 2-unit line in the text's color, round ends).
 */
export function SwapTableIcon({ size = 18 }: { size?: number }) {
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
    >
      <rect x="3" y="3" width="13" height="13" rx="2" />
      <path d="M3 3l13 13" />
      <path d="M12 21h5a4 4 0 0 0 4-4v-5" />
      <path d="M18.5 14.5L21 12l2.5 2.5M9.5 18.5L12 21l-2.5 2.5" />
    </svg>
  );
}

/**
 * The Bigger text and Smaller text icons, drawn as Microsoft Word's Grow Font and Shrink Font: a capital A
 * with a small caret above it pointing up (bigger), and a slightly smaller capital A with a caret pointing
 * down (smaller). No letters or "+" and "−" in the text, so a screen reader reads only the button's name.
 * Drawn as the other icons are (24 units, a 2-unit line in the text's color, round ends).
 */
export function TextSizeIcon({ bigger, size = 18 }: { bigger: boolean; size?: number }) {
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
      data-icon={bigger ? "bigger-text" : "smaller-text"}
    >
      {bigger ? (
        <>
          <path d="M3 21L9.5 5L16 21M5.4 15.5h8.2" />
          <path d="M17.5 8.5L20 6l2.5 2.5" />
        </>
      ) : (
        <>
          <path d="M3.5 21L9 8.5L14.5 21M5.4 17h7.2" />
          <path d="M17.5 15.5L20 18l2.5-2.5" />
        </>
      )}
    </svg>
  );
}

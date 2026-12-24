/** A QR code on screen or on paper: always black on white, whatever the theme, because a camera has to read it. */
import { useEffect, useState } from "react";
import { qrPath, qrSquares } from "../logic/qr";

export function QrPicture({ text, label, className = "" }: { text: string; label: string; className?: string }) {
  const [code, setCode] = useState<{ size: number; path: string } | null>(null);
  useEffect(() => {
    let current = true;
    void qrSquares(text).then((squares) => {
      if (current) setCode({ size: squares.length, path: qrPath(squares) });
    });
    return () => {
      current = false;
    };
  }, [text]);
  if (!code) return <p className="m-0">Making the code…</p>;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${code.size} ${code.size}`}
      shapeRendering="crispEdges"
      className={`aspect-square w-full max-w-64 ${className}`}
    >
      <rect width={code.size} height={code.size} fill="#fff" />
      <path d={code.path} fill="#000" />
    </svg>
  );
}

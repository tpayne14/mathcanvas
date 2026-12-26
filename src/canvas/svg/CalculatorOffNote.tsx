import { CALCULATOR_OFF, useCalculatorAllowed } from "../../ui/classRules";

/** Over a calculator the teacher turned off: said in words, on a plate that covers what was on its lines. */
export function CalculatorOffNote({ width, height, unit }: { width: number; height: number; unit: number }) {
  if (useCalculatorAllowed()) return null;
  return (
    <foreignObject x={0} y={0} width={width} height={height} data-part="calculator-off">
      <div
        className="flex h-full w-full items-center justify-center overflow-hidden rounded-(--mc-radius) border-(length:--mc-border-width) border-solid border-border bg-bg p-1 text-center font-bold text-fg [overflow-wrap:anywhere]"
        style={{ fontSize: Math.max(14, unit * 0.55) }}
      >
        {CALCULATOR_OFF}
      </div>
    </foreignObject>
  );
}

interface Props {
  x: number;
  y: number;
  w: number;
  h: number;
  border: string;
  strokeWidth: number;
  dash: string;
}

/** Dashed/dotted cell edges, measured from the top left. An SVG rect wraps
 * dashes around its perimeter, so its neighbor can paint over every gap.
 * Run all edges forward, with a shared phase even across merged rows. */
export function TableCellBorder({ x, y, w, h, border, strokeWidth, dash }: Props) {
  const stroke = { fill: 'none', stroke: border, strokeWidth, strokeDasharray: dash, pointerEvents: 'none' };
  return <>
    <path d={`M${x} ${y}h${w} M${x} ${y + h}h${w}`} strokeDashoffset={x} {...stroke} />
    <path d={`M${x} ${y}v${h} M${x + w} ${y}v${h}`} strokeDashoffset={y} {...stroke} />
  </>;
}

import type { ThemeTokens } from '@/components/design-tokens/theme';
import type { TableFrame } from './tableFrameGeometry';

/** 실제 셀은 NodeRenderer가 그린다. 이 레이어는 표 전체 바탕과 비어 있는 뒤쪽 열만 그린다. */
export function TableGridLayer({ frames, t }: { frames: TableFrame[]; t: ThemeTokens }) {
  return <g data-testid="table-grid-layer" pointerEvents="none">
    {frames.map(frame => <g key={frame.rootId} data-table-root={frame.rootId}>
      <rect data-testid="table-frame" x={frame.x} y={frame.y} width={frame.w} height={frame.h}
        fill={t.canvas} stroke={t.borderStrong} strokeWidth={1} />
      {frame.blanks.map((cell, i) => <rect key={i} data-testid="table-empty-cell"
        x={cell.x} y={cell.y} width={cell.w} height={cell.h}
        fill="none" stroke={t.borderStrong} strokeWidth={1} />)}
    </g>)}
  </g>;
}

import type { ThemeTokens } from '@/components/design-tokens/theme';
import type { LaidOutNode } from '@/layout/types';
import { useTr } from '@/i18n';
import { TableCellBorder } from '@/editor/node-renderer/TableCellBorder';
import { resolveNodePaint } from '@/editor/node-renderer/resolveNodePaint';
import { tableBodyEdge } from './tableBodyEdge';
import type { TableFrame } from './tableFrameGeometry';

type BlankCell = TableFrame['blanks'][number];
interface Props {
  frames: TableFrame[];
  nodesById: ReadonlyMap<string, LaidOutNode>;
  t: ThemeTokens;
  editable?: boolean;
  onCreateCell?: (rootId: string, cell: BlankCell) => void;
}

/** Empty trailing slots carry their row's style; the whole body gets one incoming branch. */
export function TableGridLayer({ frames, nodesById, t, editable, onCreateCell }: Props) {
  const tr = useTr();
  return <g data-testid="table-grid-layer">
    {frames.map(frame => {
      const title = nodesById.get(frame.rootId);
      return <g key={frame.rootId} data-table-root={frame.rootId}>
        {title && <path data-testid="table-body-edge"
          data-branch-shape={title.style?.branchShape ?? 'default'}
          {...tableBodyEdge(title, frame, t.edge)} strokeLinecap="round" strokeLinejoin="round"
          pointerEvents="none" />}
        {/* Never paint a solid frame behind dashed/dotted cell borders. */}
        <rect data-testid="table-frame" x={frame.x} y={frame.y} width={frame.w} height={frame.h}
          fill="none" stroke="none" pointerEvents="none" />
        {frame.blanks.map(cell => {
          const leaf = nodesById.get(cell.leafId);
          if (!leaf) return null;
          const paint = resolveNodePaint(leaf, t);
          const canEdit = !!editable && !!onCreateCell && !(leaf.collapsed && (leaf._childCount ?? 0) > 0);
          return <g key={`${cell.leafId}:${cell.column}`}>
            <rect data-testid="table-empty-cell" data-table-leaf={cell.leafId} data-table-column={cell.column}
              x={cell.x} y={cell.y} width={cell.w} height={cell.h}
              fill={paint.fill} stroke={paint.dash ? 'none' : paint.border} strokeWidth={paint.strokeWidth}
              role={canEdit ? 'button' : undefined} tabIndex={canEdit ? 0 : undefined}
              aria-label={canEdit ? tr('editor.table.emptyCellEdit', { column: cell.column + 1 }) : undefined}
              style={{ cursor: canEdit ? 'text' : undefined }} pointerEvents={canEdit ? 'all' : 'none'}
              onPointerDown={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()}
              onClick={e => e.stopPropagation()}
              onDoubleClick={e => { e.preventDefault(); e.stopPropagation(); if (canEdit) onCreateCell!(frame.rootId, cell); }}
              onKeyDown={e => {
                if (canEdit && (e.key === 'Enter' || e.key === 'F2')) {
                  e.preventDefault(); e.stopPropagation(); onCreateCell!(frame.rootId, cell);
                }
              }} />
            {paint.dash && <TableCellBorder x={cell.x} y={cell.y} w={cell.w} h={cell.h}
              border={paint.border} strokeWidth={paint.strokeWidth} dash={paint.dash} />}
            {paint.innerStrokeWidth !== undefined && <rect data-testid="table-empty-cell-double"
              x={cell.x + 4.5} y={cell.y + 4.5} width={Math.max(0, cell.w - 9)} height={Math.max(0, cell.h - 9)}
              fill="none" stroke={paint.border} strokeWidth={paint.innerStrokeWidth} pointerEvents="none" />}
          </g>;
        })}
      </g>;
    })}
  </g>;
}

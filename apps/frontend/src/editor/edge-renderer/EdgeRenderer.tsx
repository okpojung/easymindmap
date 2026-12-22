import type { ThemeTokens } from '@/components/design-tokens/theme';
import type { LayoutType } from '@/editor/__samples__/types';
import type { LaidOutNode } from '@/layout/types';
import { resolveBranchEdge, treeEdgePath } from './edgePaths';
import { branchPolyline, nearestBranchPoint } from '../canvas/branchConnectorGeometry';
import { useTr } from '@/i18n';

interface Props {
  from: LaidOutNode;
  to: LaidOutNode;
  t: ThemeTokens;
  layoutType: LayoutType;
  onConnect?: (nodeId: string, ratio: number) => void;
}

export function EdgeRenderer({ from, to, t, layoutType, onConnect }: Props) {
  const tr = useTr();
  // 표 내부의 계층 관계는 병합 셀과 열로 표현한다. 표 제목으로 들어오는 선은 유지한다.
  if (to._tableCell) return null;
  return (
    <g>
    <path
      data-testid="tree-branch-edge"
      data-branch-shape={from.style?.branchShape ?? 'default'}
      {...resolveBranchEdge(from, to, layoutType, t.edge)}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {onConnect && <path
      data-branch-target={to.id}
      d={treeEdgePath(from, to, layoutType)}
      fill="none" stroke="transparent" strokeWidth={14}
      strokeLinecap="round" style={{ cursor: 'crosshair' }}
      onClick={e => {
        e.stopPropagation();
        const matrix = e.currentTarget.getScreenCTM();
        if (!matrix) return;
        const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
        const hit = nearestBranchPoint(branchPolyline(treeEdgePath(from, to, layoutType)), point);
        if (hit) onConnect(to.id, Math.round(hit.ratio * 10000) / 10000);
      }}>
      <title>{tr('editor.canvas.connectBranch')}</title>
    </path>}
    </g>
  );
}

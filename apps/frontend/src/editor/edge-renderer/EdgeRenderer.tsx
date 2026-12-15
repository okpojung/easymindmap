import type { ThemeTokens } from '@/components/design-tokens/theme';
import type { LayoutType } from '@/editor/__samples__/types';
import type { LaidOutNode } from '@/layout/types';
import { resolveBranchEdge } from './edgePaths';

interface Props {
  from: LaidOutNode;
  to: LaidOutNode;
  t: ThemeTokens;
  layoutType: LayoutType;
}

export function EdgeRenderer({ from, to, t, layoutType }: Props) {
  // 표 내부의 계층 관계는 병합 셀과 열로 표현한다. 표 제목으로 들어오는 선은 유지한다.
  if (to._tableCell) return null;
  return (
    <path
      data-testid="tree-branch-edge"
      data-branch-shape={from.style?.branchShape ?? 'default'}
      {...resolveBranchEdge(from, to, layoutType, t.edge)}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

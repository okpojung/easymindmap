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

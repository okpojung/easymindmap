import type { LaidOutNode } from '@/layout/types';
import { resolveBranchEdge } from '@/editor/edge-renderer/edgePaths';
import type { TableFrame } from './tableFrameGeometry';

/** The grid is one rectangular child, not a separate branch for every cell. */
export function tableBodyEdge(title: LaidOutNode, frame: TableFrame, defaultColor: string) {
  const source: LaidOutNode = { ...title, layoutType: 'tree-down' };
  const body: LaidOutNode = {
    id: `${title.id}:table-body`, text: '', parent: title.id, depth: title.depth + 1,
    x: frame.x + frame.w / 2, y: frame.y + frame.h / 2, w: frame.w, h: frame.h,
    side: 'down', layoutType: 'tree-down', style: { shapeType: 'rectangle' },
  };
  return resolveBranchEdge(source, body, 'tree-down', defaultColor);
}

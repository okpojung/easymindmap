// 표의 테두리는 최종 배치 좌표에서 얻는다. 서브트리 이동·간격·다중 중심 이동 뒤에도
// 별도의 절대 좌표를 유지할 필요가 없으며, 포커스 모드의 일부 표에도 쓸 수 있다.
export interface TableGeometryNode {
  id: string;
  parent: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
  _tableCell?: { tableRootId: string; column: number };
}
export interface TableFrame {
  rootId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  blanks: { x: number; y: number; w: number; h: number; leafId: string; column: number; steps: number }[];
}

export function collectTableFrames(nodes: readonly TableGeometryNode[]): TableFrame[] {
  const groups = new Map<string, TableGeometryNode[]>();
  for (const n of nodes) {
    if (!n._tableCell) continue;
    const key = n._tableCell.tableRootId;
    const cells = groups.get(key) ?? [];
    cells.push(n);
    groups.set(key, cells);
  }
  const frames: TableFrame[] = [];
  for (const [rootId, cells] of groups) {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    const columns = new Map<number, { left: number; right: number }>();
    const parentIds = new Set(cells.map(n => n.parent));
    for (const n of cells) {
      const x0 = n.x - n.w / 2, x1 = n.x + n.w / 2;
      left = Math.min(left, x0); right = Math.max(right, x1);
      top = Math.min(top, n.y - n.h / 2); bottom = Math.max(bottom, n.y + n.h / 2);
      const col = n._tableCell!.column;
      const previous = columns.get(col);
      columns.set(col, { left: Math.min(previous?.left ?? x0, x0), right: Math.max(previous?.right ?? x1, x1) });
    }
    const blanks: TableFrame['blanks'] = [];
    const sortedColumns = [...columns].sort((a, b) => a[0] - b[0]);
    for (const n of cells) {
      // 부모는 자식 행 전체를 병합한 셀이다. 빈 칸은 보이는 잎의 오른쪽에만 생긴다.
      if (parentIds.has(n.id)) continue;
      for (const [col, bounds] of sortedColumns) {
        if (col <= n._tableCell!.column) continue;
        blanks.push({ x: bounds.left, y: n.y - n.h / 2, w: bounds.right - bounds.left, h: n.h,
          leafId: n.id, column: col, steps: col - n._tableCell!.column });
      }
    }
    frames.push({ rootId, x: left, y: top, w: right - left, h: bottom - top, blanks });
  }
  return frames;
}

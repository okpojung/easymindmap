/** The visible tree only: a folded node has no children here. */
export interface TableItem {
  id: string;
  w: number;
  h: number;
  children?: TableItem[];
}

export interface TableCellRect {
  id: string;
  column: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Pure geometry shared with the standalone viewer. Keep this function self-contained.
 * Centers are relative to the grid's top left, not the title. A short branch ends
 * in its own column, leaving the remaining columns empty on that row.
 */
export function layoutTableBody(input: TableItem[]) {
  const widths: number[] = [];
  const heights = new Map<string, number>();
  function measure(rows: TableItem[], column: number): number {
    let total = 0;
    for (const row of rows) {
      widths[column] = Math.max(widths[column] ?? 130, row.w);
      const h = Math.max(40, row.h, measure(row.children ?? [], column + 1));
      heights.set(row.id, h);
      total += h;
    }
    return total;
  }
  const h = measure(input, 0);
  const cells: TableCellRect[] = [];
  function place(rows: TableItem[], column: number, left: number, top: number, height: number) {
    const w = widths[column];
    // A tall parent may need more space than its children combined. Pass that
    // surplus all the way down, so both ends of every span match its children.
    const extra = height - rows.reduce((sum, row) => sum + heights.get(row.id)!, 0);
    let y = top;
    let distributed = 0;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const cumulative = i === rows.length - 1 ? extra : Math.floor(extra * (i + 1) / rows.length);
      const h = heights.get(row.id)! + (cumulative - distributed);
      distributed = cumulative;
      cells.push({ id: row.id, column, x: left + w / 2, y: y + h / 2, w, h });
      if (row.children?.length) place(row.children, column + 1, left + w, y, h);
      y += h;
    }
  }
  place(input, 0, 0, 0, h);
  return { w: widths.reduce((sum, width) => sum + width, 0), h, cells };
}

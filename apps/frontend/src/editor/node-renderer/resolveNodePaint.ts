import type { ThemeTokens } from '@/components/design-tokens/theme';
import type { LaidOutNode } from '@/layout/types';
import { resolveNodeColors } from './resolveNodeColors';

function borderDash(style: string | undefined, width: number): string | undefined {
  if (style === 'dashed') return `${Math.max(4, width * 3)} ${Math.max(3, width * 2)}`;
  if (style === 'dotted') return `${Math.max(1, width)} ${Math.max(3, width * 2)}`;
  return undefined;
}

/** Empty table cells use their row's leaf without transient selection/search highlights. */
export function resolveNodePaint(
  n: LaidOutNode,
  t: ThemeTokens,
  { selected, searchHit }: { selected?: boolean; searchHit?: boolean } = {},
) {
  const colors = resolveNodeColors(n, t);
  const style = n.style ?? {};
  const fill = searchHit ? '#FFE066' : (style.fillColor ?? colors.fill);
  const border = searchHit ? '#DC2626' : (style.borderColor ?? colors.border);
  const strokeWidth = searchHit ? 2.6 : n._tableCell
    ? Math.max(1, style.borderWidth ?? 1)
    : (style.borderWidth ?? (n.depth === 0 ? 2 : selected ? 1.5 : 1));
  const dash = borderDash(style.borderStyle, strokeWidth);
  const innerStrokeWidth = style.borderStyle === 'double' ? Math.max(1, strokeWidth * 0.85) : undefined;
  return { colors, fill, border, strokeWidth, dash, innerStrokeWidth };
}

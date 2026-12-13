// 맵 바탕 CSS (2026-12-13) — 캔버스·칸반·HTML 뷰어가 같은 규칙을 쓴다.
//   · 색: settings.canvas.color 가 있으면 그 색, 없으면 테마 바탕(밝은 테마 흰색)
//   · 무늬: 'dots'(기본, 24px 격자 점) · 'grid'(24px 선) · 'none'
//   무늬 선 색은 바탕의 밝기에 따라 — 밝은 바탕은 검정 12%, 어두운 바탕은 흰 14%.
import type { CanvasStyle } from '@emm/model';

export type CanvasPattern = NonNullable<CanvasStyle['pattern']>;
export const CANVAS_PATTERNS: CanvasPattern[] = ['none', 'grid', 'dots'];
export const CANVAS_DEFAULT_PATTERN: CanvasPattern = 'dots';

/** ThinkWise 식 바탕 묶음 — 색 다섯 × (격자 · 점) 타일로 한 번에 고른다 */
export const CANVAS_PRESET_COLORS = ['#E5E5E5', '#CFF4FF', '#FFFFFF', '#D5F6E0', '#FFF4B8'];

const lum = (hex: string): number => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 1;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
};

/** 바탕색을 정한다 — 맵 설정 > 테마 */
export function canvasColor(themeCanvas: string, style: CanvasStyle | undefined): string {
  const c = style?.color;
  return c && /^#[0-9a-f]{6}$/i.test(c) ? c.toUpperCase() : themeCanvas;
}

/** 무늬 선 색 (바탕 밝기 기준) */
export function patternInk(bg: string): string {
  return lum(bg) > 0.55 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.14)';
}

/**
 * CSS background 값. pan/scale 은 에디터 캔버스(무늬가 맵과 함께 움직인다)용 —
 * 칸반·뷰어는 0,0 / 1.
 */
export function canvasBackground(themeCanvas: string, style: CanvasStyle | undefined, panX = 0, panY = 0, scale = 1): string {
  const bg = canvasColor(themeCanvas, style);
  const pattern = style?.pattern ?? CANVAS_DEFAULT_PATTERN;
  const ink = patternInk(bg);
  const size = 24 * scale;
  if (pattern === 'none') return bg;
  if (pattern === 'grid') {
    return `${bg} linear-gradient(${ink} 1px, transparent 1px) ${panX}px ${panY}px / ${size}px ${size}px repeat, `
      + `linear-gradient(90deg, ${ink} 1px, transparent 1px) ${panX}px ${panY}px / ${size}px ${size}px repeat`;
  }
  return `${bg} radial-gradient(circle at center, ${ink} 1px, transparent 1px) ${panX}px ${panY}px / ${size}px ${size}px repeat`;
}

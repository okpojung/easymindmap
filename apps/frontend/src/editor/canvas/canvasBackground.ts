// 맵 바탕 CSS (2026-12-13) — 캔버스·칸반·HTML 뷰어가 같은 규칙을 쓴다.
//   · 색: settings.canvas.color 가 있으면 그 색, 없으면 테마 바탕(밝은 테마 흰색)
//   · 무늬: 'none'(기본) · 'grid'(24px 선) · 'dots'(24px 격자 점)
//   무늬 선 색은 바탕의 밝기에 따라 — 밝은 바탕은 검정 12%, 어두운 바탕은 흰 14%.
//
// ★ CSS `background` 축약형은 **여러 층일 때 색을 마지막 층에만** 둘 수 있다. 처음 구현은
//   색을 첫 층에 두어 격자가 통째로 무시됐다(2026-12-13 사용자 보고 "격자가 표시되지 않는다").
//   그래서 캔버스에는 개별 속성(backgroundColor/Image/Size/Position)을 주고, 문자열이 필요한
//   뷰어에는 색을 마지막 층에 둔 축약형을 만든다.
import type { CanvasStyle } from '@emm/model';

export type CanvasPattern = NonNullable<CanvasStyle['pattern']>;
export const CANVAS_PATTERNS: CanvasPattern[] = ['none', 'grid', 'dots'];
/** 기본 무늬 = 없음 (2026-12-13 사용자 지정) */
export const CANVAS_DEFAULT_PATTERN: CanvasPattern = 'none';
/** 기본 바탕색 (밝은 테마) — [기본값] 단추가 되돌리는 값 */
export const CANVAS_DEFAULT_COLOR = '#FFFFFF';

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

export interface CanvasBackgroundCss {
  backgroundColor: string;
  backgroundImage?: string;
  backgroundSize?: string;
  backgroundPosition?: string;
  backgroundRepeat?: string;
}

/**
 * 개별 CSS 속성 — React style 에 펼쳐 넣는다. pan/scale 은 에디터 캔버스(무늬가 맵과 함께
 * 움직인다)용, 칸반·타일은 0,0 / 1.
 */
/** 무늬의 그림 층들 (없으면 무늬 없음) */
function patternLayers(pattern: CanvasPattern, ink: string): string[] {
  if (pattern === 'grid') return [`linear-gradient(${ink} 1px, transparent 1px)`, `linear-gradient(90deg, ${ink} 1px, transparent 1px)`];
  if (pattern === 'dots') return [`radial-gradient(circle at center, ${ink} 1px, transparent 1px)`];
  return [];
}

export function canvasBackgroundStyle(themeCanvas: string, style: CanvasStyle | undefined, panX = 0, panY = 0, scale = 1): CanvasBackgroundCss {
  const bg = canvasColor(themeCanvas, style);
  const pattern = style?.pattern ?? CANVAS_DEFAULT_PATTERN;
  const layers = patternLayers(pattern, patternInk(bg));
  if (!layers.length) return { backgroundColor: bg, backgroundImage: 'none' };
  const size = `${24 * scale}px ${24 * scale}px`;
  const pos = `${panX}px ${panY}px`;
  return {
    backgroundColor: bg,
    backgroundImage: layers.join(', '),
    backgroundSize: layers.map(() => size).join(', '),
    backgroundPosition: layers.map(() => pos).join(', '),
    backgroundRepeat: 'repeat',
  };
}

/** 축약형 문자열(뷰어 등 문자열이 필요한 곳) — 색은 마지막 층에만 */
export function canvasBackground(themeCanvas: string, style: CanvasStyle | undefined, panX = 0, panY = 0, scale = 1): string {
  const bg = canvasColor(themeCanvas, style);
  const pattern = style?.pattern ?? CANVAS_DEFAULT_PATTERN;
  const layers = patternLayers(pattern, patternInk(bg));
  if (!layers.length) return bg;
  const size = `${24 * scale}px ${24 * scale}px`;
  const pos = `${panX}px ${panY}px`;
  return layers.map((img, i) => `${i === layers.length - 1 ? bg + ' ' : ''}${img} ${pos} / ${size} repeat`).join(', ');
}

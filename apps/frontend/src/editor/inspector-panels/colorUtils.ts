// 색 고르기 창(ColorSwatchInput)의 계산 — React 없이 시험할 수 있게 따로 둔다.
// 2026-10-24 UI/UX 검토 ②③: 브라우저 기본 색 창은 Windows Chrome·Whale 에서
// RGB 칸을 먼저 보여 준다. 웹 디자인에서 흔히 쓰는 HEX 를 바로 넣고, 맵 팔레트·
// 최근 색을 고르고, 글자와 바탕의 대비를 바로 보이게 하려고 자체 창을 만들었다.

/** 맵 팔레트 16색 — 윗줄은 옅은 채움, 아랫줄은 진한 테두리·글자용 (가지 색 계열) */
export const COLOR_PALETTE: readonly string[] = [
  '#FEF3C7', '#DBEAFE', '#DCFCE7', '#FCE7F3', '#EDE9FE', '#FFE4E6', '#E0F2FE', '#F1F5F9',
  '#F59E0B', '#3B82F6', '#22C55E', '#EC4899', '#8B5CF6', '#EF4444', '#0EA5E9', '#64748B',
];

// ── ThinkWise 식 팔레트 (2026-12-13 사용자 요청) ──────────────────────────
// 윗줄 = 기본 10색(흰·검·하늘·초록·노랑·파랑·빨강·갈색·주황·보라), 그 아래
// 열마다 **밝은 → 어두운 8단계**. 숫자로 만든다(손으로 80칸을 적지 않는다).
export interface PaletteColumn { base: string; shades: string[] }
const hslToHex = (h: number, s: number, l: number): string => {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return '#' + [r, g, b].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
};
/** 기본색의 색상(H)·채도(S) — 밝기만 바꿔 단계를 만든다 */
const PALETTE_HUES: { base: string; h: number; s: number }[] = [
  { base: '#FFFFFF', h: 0, s: 0 },      // 흰색 → 회색 단계(밝은 → 중간)
  { base: '#000000', h: 0, s: 0 },      // 검정 → 회색 단계(중간 → 검정)
  { base: '#22B8F0', h: 196, s: 0.85 }, // 하늘
  { base: '#22A54B', h: 139, s: 0.66 }, // 초록
  { base: '#F2EA1C', h: 57, s: 0.88 },  // 노랑
  { base: '#1F4FD8', h: 224, s: 0.75 }, // 파랑
  { base: '#E8272E', h: 358, s: 0.80 }, // 빨강
  { base: '#A55A2B', h: 23, s: 0.58 },  // 갈색
  { base: '#F39A1B', h: 35, s: 0.90 },  // 주황
  { base: '#7B3FB8', h: 272, s: 0.49 }, // 보라
];
const SHADE_L = [0.94, 0.86, 0.76, 0.64, 0.52, 0.42, 0.32, 0.22];
/** 10열 × (기본색 1 + 단계 8). 흰색 열은 밝은 회색 → 중간 회색, 검정 열은 중간 회색 → 거의 검정 */
export function paletteColumns(): PaletteColumn[] {
  return PALETTE_HUES.map(({ base, h, s }, col) => {
    if (col === 0) return { base, shades: [0.97, 0.93, 0.89, 0.85, 0.81, 0.77, 0.73, 0.69].map((l) => hslToHex(0, 0, l)) };
    if (col === 1) return { base, shades: [0.62, 0.54, 0.46, 0.38, 0.30, 0.22, 0.14, 0.07].map((l) => hslToHex(0, 0, l)) };
    return { base, shades: SHADE_L.map((l) => hslToHex(h, s, l)) };
  });
}

/**
 * 사람이 친 HEX 를 `#RRGGBB`(대문자)로 바꾼다. 못 읽으면 null.
 * `#abc` · `abc` · `#AABBCC` · `aabbcc` · 앞뒤 공백을 받는다.
 */
export function normalizeHex(input: string): string | null {
  const s = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(s)) {
    return ('#' + s.split('').map((c) => c + c).join('')).toUpperCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(s)) return ('#' + s).toUpperCase();
  return null;
}

function channel(v: number): number {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** WCAG 상대 휘도 (0~1). HEX 가 아니면 null */
export function luminance(hex: string): number | null {
  const n = normalizeHex(hex);
  if (!n) return null;
  const r = parseInt(n.slice(1, 3), 16);
  const g = parseInt(n.slice(3, 5), 16);
  const b = parseInt(n.slice(5, 7), 16);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG 대비 (1~21), 소수 한 자리. 둘 중 하나라도 HEX 가 아니면 null */
export function contrastRatio(a: string, b: string): number | null {
  const la = luminance(a);
  const lb = luminance(b);
  if (la == null || lb == null) return null;
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 10) / 10;
}

/**
 * 배경 위에서 안 보이는 글자색을 같은 색상(hue)으로 밝기만 조정해 읽히게 한다 (2026-12-28 달력 표의 빨간 날짜).
 * · 대비가 min(기본 3) 이상이면 원색 그대로.
 * · 아니면 배경이 어두울 때 밝게, 밝을 때 어둡게 — 채도·색상 유지, 대비 4.5 이상이 될 때까지 명도를 옮긴다.
 * · 그래도 안 되면(회색 배경 중간 밝기 등) 흰/검정 중 대비가 큰 쪽.
 * · 색이나 배경이 HEX 가 아니면(투명·그라디언트 등) 그대로 둔다.
 */
export function adaptColorOn(color: string | undefined, bg: string | undefined, min = 3): string | undefined {
  if (!color || !bg) return color;
  const c = normalizeHex(color);
  const b = normalizeHex(bg);
  if (!c || !b) return color;
  const r0 = contrastRatio(c, b);
  if (r0 == null || r0 >= min) return color;
  const lb = luminance(b) ?? 0;
  const goLight = lb < 0.4;
  const rgb = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
  const mx = Math.max(...rgb), mn = Math.min(...rgb), d = mx - mn;
  let h = 0;
  if (d) h = mx === rgb[0] ? ((rgb[1] - rgb[2]) / d) % 6 : mx === rgb[1] ? (rgb[2] - rgb[0]) / d + 2 : (rgb[0] - rgb[1]) / d + 4;
  h = (h * 60 + 360) % 360;
  const l0 = (mx + mn) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l0 - 1));
  const hex = (l: number): string => {
    const k = (n: number) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return '#' + [f(0), f(8), f(4)].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
  };
  for (let i = 1; i <= 40; i++) {
    const l = goLight ? Math.min(0.97, l0 + i * 0.02) : Math.max(0.03, l0 - i * 0.02);
    const cand = hex(l);
    if ((contrastRatio(cand, b) ?? 0) >= 4.5) return cand;
  }
  return (contrastRatio('#FFFFFF', b) ?? 0) >= (contrastRatio('#1F1B16', b) ?? 0) ? '#FFFFFF' : '#1F1B16';
}

/** 대비 등급 — 4.5 이상 읽기 좋음, 3 이상 큰 글자만, 그 아래 잘 안 보임 */
export function contrastLevel(ratio: number): 'good' | 'large' | 'bad' {
  if (ratio >= 4.5) return 'good';
  if (ratio >= 3) return 'large';
  return 'bad';
}

const RECENT_KEY = 'emm.color.recent';
const RECENT_MAX = 9; // ThinkWise 식 팔레트의 사용자 색 줄 9칸 (2026-12-13)

/** 최근 쓴 색 — 이 브라우저에만 둔다 (맵 데이터가 아니다) */
export function readRecentColors(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): string[] {
  try {
    const raw = storage?.getItem(RECENT_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(arr)) return [];
    return arr.map((v) => (typeof v === 'string' ? normalizeHex(v) : null))
      .filter((v): v is string => !!v).slice(0, RECENT_MAX);
  } catch {
    return [];
  }
}

/** 맨 앞에 넣고 중복은 빼고 8개까지. 새 목록을 돌려준다 */
export function pushRecentColor(
  hex: string,
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = safeStorage(),
): string[] {
  const n = normalizeHex(hex);
  const cur = readRecentColors(storage);
  if (!n) return cur;
  const next = [n, ...cur.filter((c) => c !== n)].slice(0, RECENT_MAX);
  try { storage?.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* 저장 불가(사생활 모드 등) — 무시 */ }
  return next;
}

function safeStorage(): Storage | undefined {
  try { return typeof localStorage !== 'undefined' ? localStorage : undefined; } catch { return undefined; }
}

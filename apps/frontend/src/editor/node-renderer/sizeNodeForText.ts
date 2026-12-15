// Auto-size + auto-wrap for node text — spec NR-03 / NR-04 (see 10-canvas.md § 23)
// Returns the SVG box dimensions and wrapped line list given a node's text
// and depth. Honors manual line breaks (\n) first, then wraps by word, then
// breaks long unbreakable words by character.
//
// 레벨별 폰트(맵 설정): setLevelFontConfig()로 주입된 맵 전체 설정이
// 깊이별 글자 크기·글꼴을 결정한다 (기본 18/14/13…). Canvas가 레이아웃
// 계산 직전에 map.settings.levelFonts를 주입하므로 모든 레이아웃 전략의
// 측정과 NodeRenderer의 그리기가 항상 같은 값을 쓴다.

import { setCountShapeDefault } from '@/utils/variables/mapVariables';
import type { LevelFontSetting } from '@/editor/__samples__/types';
import { mediaKindsOf } from './mediaContent';
import { MD_CODE_PAD_X } from './mdCode';
import { blockGaps, layoutNodeBlocks, type NodeBlockLayout } from './nodeBlocks';
import { parseCheckLine, checkGlyphW } from './mdCheck';
import { parseInlineMarks, CODE_FONT } from './inlineMarks';
import { measureTextPx, measureVersion } from './textMeasure';
import { codeRenderEpoch } from './codeRender';

/**
 * '도형 없음' 노드의 안쪽 여백 (2026-10-23 사용자 요청: "markmap 처럼 더 붙여 맵 간격도 촘촘하게",
 * "밑줄이 글자를 넘어서지 않도록"). 도형이 없으면 두른 테두리가 없으므로 박스를 글자에
 * 딱 맞춘다 — 밑줄(박스 아래 변)이 글자 바로 밑에 붙고, 밑줄 길이 = 글자 폭이다.
 * NodeRenderer·HTML 뷰어가 같은 값을 쓴다.
 */
export const NO_SHAPE_PAD_X = 0;
export const NO_SHAPE_PAD_Y = 3;
/** 도형 없음 노드의 최소 폭 — 빈 노드도 고를 수 있게만 */
export const NO_SHAPE_MIN_W = 24;

/** 노드 안쪽 가로 여백 — sizeNodeForText·NodeRenderer 가 같이 쓴다.
 *  pad = 스타일 탭 '안쪽 여백'(2026-10-28): tight 좁게 · (없음) 보통 · wide 넓게. 도형 없음은 늘 0 */
export function nodePadX(depth: number, noShape: boolean, pad?: string): number {
  if (noShape) return NO_SHAPE_PAD_X;
  const base = depth === 0 ? 22 : 14;
  return pad === 'tight' ? (depth === 0 ? 8 : 4) : pad === 'wide' ? base + 10 : base;
}
/** 노드 안쪽 세로 여백 — 같은 규칙 */
export function nodePadY(depth: number, noShape: boolean, pad?: string): number {
  if (noShape) return NO_SHAPE_PAD_Y;
  const base = depth === 0 ? 14 : 9;
  return pad === 'tight' ? (depth === 0 ? 6 : 3) : pad === 'wide' ? base + 6 : base;
}
/** 손으로 정한 폭(sizeW) → 실제로 쓰는 폭. 60 미만이면 없는 것으로 (스토어 updateNodesSize 와 같은 범위) */
export function manualWidthOf(sizeW?: number): number | undefined {
  return sizeW && sizeW >= 60 ? Math.min(900, Math.round(sizeW)) : undefined;
}

export interface SizeOpts {
  minW?: number;
  maxW?: number;
  hasIcon?: boolean;
  /** Override level defaults for renderers with explicit typography or icon insets. */
  fontSize?: number;
  iconReserve?: number;
  // Content-indicator icons (🔗📝📎▶️) drawn INSIDE the box right of the
  // text — the box widens so they all fit (contentIndicatorCount()).
  indicators?: number;
  // 노드 우하단 핸들로 수동 조절한 박스 크기 — 폭은 고정(텍스트가 이 폭에
  // 맞춰 다시 줄바꿈), 높이는 최소값으로 취급 (내용이 더 크면 내용 우선).
  manualW?: number;
  manualH?: number;
  // 노드 안에 붙여넣은 사진의 원본 크기 — 노드 폭에 맞춰 축소한 높이만큼
  // 박스가 커진다 (표시는 NodeRenderer의 scaleNodeImage와 동일 공식).
  image?: { w: number; h: number };
  // 텍스트 중간에 끼워 넣은 사진들(기사 붙여넣기) — 각 사진은 위아래
  // INLINE_IMG_PAD 여백 포함 (h + 6)만큼 박스를 키운다. 위치(afterLine)는
  // 높이 합계에 영향이 없어 여기서는 크기만 받는다.
  images?: { w: number; h: number }[];
  // 노드 도형 (노드별 설정; 없으면 레벨 기본 도형) — 원통은 뚜껑만큼 높이를 더한다
  shape?: string;
  // 노드별 글자 굵기·기울임(스타일 탭) — 도형 없음 노드의 실측 폭에만 쓴다
  textWeight?: number;
  textItalic?: boolean;
  /** 안쪽 여백 (스타일 탭) — nodePadX/nodePadY */
  pad?: string;
}

/**
 * 원통 뚜껑(위 타원)의 높이 (2026-10-23 사용자 요청: "원통일 때 글자가 원통의 원에 걸치지
 * 않도록 선 밑에서부터"). 원통 노드는 이만큼 키우고, 글자는 뚜껑 아래 몸통 가운데에 둔다.
 * NodeRenderer·HTML 뷰어가 같은 값을 쓴다.
 */
export const CYLINDER_CAP = 18;

export interface NodeSize {
  w: number;
  h: number;
  lines: string[];
  fontSize: number;
  fontWeight: number;
  lineHeight: number;
  padX: number;
  padY: number;
  // 노드 텍스트 속 표·코드 블록 전부의 측정 결과(원문 순서, 2026-09-22
  // nodeBlocks) — lines에는 블록을 뺀 나머지 텍스트만 남는다. NodeRenderer가
  // 같은 값으로 그린다. `at` = 블록이 끼어드는 래핑 줄 인덱스 (이 인덱스
  // "앞"에 블록이 놓이고 그 이후 줄은 블록 아래로 밀린다 — 원문 순서 보존).
  blocks?: (NodeBlockLayout & { at: number })[];
  // 수동 줄바꿈(\n) 세그먼트가 시작하는 lines 인덱스 — 인라인 마커 상태
  // 이월의 리셋 지점 (자동 줄바꿈 줄에는 상태가 이어진다)
  manualStarts?: number[];
}

// 인라인 사진의 위아래 여백(px) — 측정·에디터 렌더·HTML 뷰어가 같은 값.
export const INLINE_IMG_PAD = 3;

// 인라인 사진(텍스트 중간)의 세로 배치 — 래핑된 줄 수(wrappedCount)와
// 수동 줄 시작 인덱스(manualStarts, 논리 줄 L이 시작하는 래핑 줄 번호)를
// 기준으로 afterLine(논리 줄 기준 위치)을 래핑 줄 사이 자리로 바꿔,
// 각 줄의 상단(lineTops)과 각 사진의 상단(bands[].top)을 콘텐츠 상단
// 기준 상대좌표로 돌려준다. NodeRenderer와 HTML 뷰어가 같은 규칙을 쓴다.
export function layoutInlineImages(
  images: { afterLine: number }[],
  scaled: { w: number; h: number }[],
  wrappedCount: number,
  manualStarts: number[] | undefined,
  lineHeight: number,
): { lineTops: number[]; bands: { idx: number; top: number }[]; totalH: number } {
  const ws = manualStarts && manualStarts.length ? manualStarts : [0];
  // 논리 줄 위치(afterLine) → 래핑 줄 삽입 인덱스
  const insAt = images.map((im) => {
    const a = Math.max(0, Math.round(im.afterLine));
    return a < ws.length ? ws[a] : wrappedCount;
  });
  const lineTops: number[] = [];
  const bands: { idx: number; top: number }[] = [];
  let y = 0;
  for (let i = 0; i <= wrappedCount; i++) {
    for (let k = 0; k < images.length; k++) {
      if (insAt[k] !== i) continue;
      bands.push({ idx: k, top: y + INLINE_IMG_PAD });
      y += scaled[k].h + INLINE_IMG_PAD * 2;
    }
    if (i < wrappedCount) {
      lineTops.push(y);
      y += lineHeight;
    }
  }
  return { lineTops, bands, totalH: y };
}

// 노드 폭(w)에 맞춘 사진 표시 크기 — 측정과 그리기가 같은 공식을 쓴다.
export function scaleNodeImage(
  image: { w: number; h: number },
  nodeW: number,
  padX: number,
): { w: number; h: number } {
  const innerW = Math.max(40, nodeW - padX * 2);
  const scale = Math.min(1, innerW / Math.max(1, image.w));
  return { w: Math.round(image.w * scale), h: Math.round(image.h * scale) };
}

// --- 레벨별 폰트 (맵 전체 설정) ---------------------------------------------
// index 0=Root, 1=Level1, 2=Level2, 3=Level3, 4=Level4+
export const LEVEL_FONT_DEFAULT_SIZES = [18, 14, 13, 13, 13];

let levelFontConfig: LevelFontSetting[] = [];
/** 레벨 글꼴·도형 설정이 바뀔 때마다 오른다 — 크기 캐시 열쇠 */
let sizeCfgVer = 0;

export function setLevelFontConfig(cfg?: LevelFontSetting[]): void {
  const next = cfg ?? [];
  if (next !== levelFontConfig && JSON.stringify(next) !== JSON.stringify(levelFontConfig)) sizeCfgVer++;
  levelFontConfig = next;
}

export function levelIndex(depth: number): number {
  return Math.max(0, Math.min(depth, 4));
}

export function levelFontSize(depth: number): number {
  const li = levelIndex(depth);
  const s = levelFontConfig[li]?.size;
  return s && s > 0 ? s : LEVEL_FONT_DEFAULT_SIZES[li];
}

export function levelFontFamily(depth: number): string | undefined {
  const f = levelFontConfig[levelIndex(depth)]?.family;
  return f && f.trim() ? f : undefined;
}

// 레벨 기본 텍스트 맞춤 (맵 설정) — 노드별 textAlign이 없을 때 적용
export function levelTextAlign(depth: number): 'left' | 'center' | 'right' | undefined {
  return levelFontConfig[levelIndex(depth)]?.align ?? undefined;
}

// 레벨 기본 도형 (맵 설정) — 노드별 shapeType이 없을 때 적용
let levelShapeConfig: (string | null | undefined)[] = [];
export function setLevelShapeConfig(cfg?: (string | null | undefined)[]): void {
  const next = cfg ?? [];
  if (next !== levelShapeConfig && JSON.stringify(next) !== JSON.stringify(levelShapeConfig)) sizeCfgVer++;
  levelShapeConfig = next;
}
export function levelShape(depth: number): string | undefined {
  const v = levelShapeConfig[levelIndex(depth)];
  return v ?? undefined;
}
// 변수 '노드 수'의 도형 조건이 화면과 같은 규칙(노드 도형 → 레벨 기본 → 둥근)으로 세게 한다
setCountShapeDefault((depth) => levelShape(depth) ?? 'rounded');

const CJK_RE = /[\u3000-\u9FFF\uAC00-\uD7AF]/;

// ★ 크기 계산 결과를 기억한다 (2026-11-05 성능 — "고친 가지만 다시 계산").
//   글·깊이·옵션·맵 글꼴 설정·글꼴 도착·코드 그림 세대가 모두 같으면 지난 결과를 그대로 쓴다.
//   5,000 노드 맵에서 글 하나를 고치면 그 노드만 새로 재고, 나머지는 기억한 크기로 자리만 다시 잡는다.
//   (결과 객체는 여럿이 함께 쓰므로 고치지 말 것 — 지금 고치는 곳은 없다)
const sizeCache = new Map<string, NodeSize>();
const SIZE_CACHE_MAX = 50_000;

export function sizeNodeForText(text: string, depth: number, opts: SizeOpts = {}): NodeSize {
  const key = String(text ?? '') + '\u0001' + depth + '\u0001' + JSON.stringify(opts) + '\u0001'
    + sizeCfgVer + '.' + measureVersion() + '.' + codeRenderEpoch();
  const hit = sizeCache.get(key);
  if (hit) return hit;
  const r = sizeNodeForTextRaw(text, depth, opts);
  if (sizeCache.size >= SIZE_CACHE_MAX) sizeCache.clear();
  sizeCache.set(key, r);
  return r;
}

function sizeNodeForTextRaw(text: string, depth: number, opts: SizeOpts = {}): NodeSize {
  const fontSize   = opts.fontSize ?? levelFontSize(depth);
  const fontWeight = depth === 0 ? 700 : depth === 1 ? 600 : 500;
  // 기본 줄 높이(루트 24, 이하 18)를 유지하되, 맵 설정으로 글자 크기가
  // 바뀌면 그 차이만큼 따라 움직인다 (기본값일 땐 기존과 완전히 동일).
  const baseLineH  = depth === 0 ? 24 : 18;
  const lineHeight = baseLineH + (fontSize - LEVEL_FONT_DEFAULT_SIZES[levelIndex(depth)]);
  // 도형 없음 — 박스를 글자에 딱 맞춘다 (NO_SHAPE_PAD_*)
  const noShape    = (opts.shape ?? levelShape(depth)) === 'none';
  const padX       = nodePadX(depth, noShape, opts.pad);
  const padY       = nodePadY(depth, noShape, opts.pad);

  // Per-char width estimate. CJK chars are wider; mix of latin+CJK averages ~0.62*fontSize.
  const charW = (ch: string): number => {
    if (CJK_RE.test(ch)) return fontSize * 1.0;
    if (/[ ]/.test(ch)) return fontSize * 0.34;
    if (/[\d]/.test(ch)) return fontSize * 0.62;
    // 대문자 라틴은 소문자보다 넓다 (KISTI·NHN·POS 등 약어가 많은 줄이
    // 과소측정되어 텍스트가 테두리를 넘던 문제 보정 — mdTable.ts와 동일)
    if (/[A-Z]/.test(ch)) return fontSize * 0.72;
    return fontSize * 0.55;
  };
  const measure = (s: string): number =>
    Array.from(s).reduce((acc, ch) => acc + charW(ch), 0);

  // 수동 폭(우하단 핸들)이 있으면 그 폭에 고정 — 텍스트는 이 폭에 맞춰
  // 다시 줄바꿈된다.
  const manualW = manualWidthOf(opts.manualW);
  // 사진이 있으면 기본 최소 폭을 조금 넉넉하게 (너무 작게 축소되지 않게)
  const imageMin = (opts.image || (opts.images && opts.images.length)) ? 170 : 0;
  // 도형 없음은 최소 폭을 두지 않는다 — 짧은 글자 아래 밑줄이 글자보다 길어지지 않게
  const minW = manualW ?? Math.max(imageMin, noShape ? NO_SHAPE_MIN_W : (opts.minW ?? (depth === 0 ? 160 : 130)));
  const maxW = manualW ?? Math.max(minW, opts.maxW ?? (depth === 0 ? 260 : 320));
  // Reserve space for branch icon (NS-05) when present
  // 도형 없음은 박스가 글자에 딱 맞아 여백에 기대질 수 없으므로 모든 깊이에서 아이콘 자리를 둔다
  // (NodeRenderer 왼쪽 맞춤이 아이콘 뒤로 24 밀어 쓴다)
  const iconReserve = opts.hasIcon ? opts.iconReserve ?? (noShape ? 24 : depth === 1 ? 22 : 0) : 0;
  // Reserve space for content-indicator icons inside the right edge
  const indicatorReserve = (opts.indicators ?? 0) > 0
    ? (opts.indicators ?? 0) * (fontSize + 5) + 4
    : 0;

  // Markdown 코드 펜스(```)가 있으면 코드 구간을 먼저 떼어 낸다 —
  // 표·코드 블록(전부, 원문 순서)은 자동 줄바꿈·인라인 마크 없이 따로 그린다 —
  // 블록을 뺀 나머지 텍스트만 줄바꿈한다 (파이프·펜스 원문을 자동 줄바꿈하면
  // 망가지므로). 리치 노드 P1 · 2026-09-22 여러 블록.
  // 손으로 폭을 정한 노드는 Mermaid·HTML 그림도 그 폭에 맞춰 키우고 줄인다 (2026-10-28, 사진과 같은 규칙)
  const blocksLay = layoutNodeBlocks(String(text || ''), fontSize, manualW ? manualW - padX * 2 - MD_CODE_PAD_X * 2 : undefined);
  const mdTable = !!blocksLay; // 블록이 하나라도 있나
  const mdCode = false;
  const plainText = blocksLay ? blocksLay.plainText : String(text || '');

  // Honor manual breaks first, then word-wrap each segment.
  // (표·코드만 있는 노드는 텍스트 줄이 없다 — 빈 줄 하나를 만들지 않는다)
  // 사진만 있는 노드도 글 줄을 두지 않는다 — 빈 줄 하나가 사진 아래(태그 위)에 빈자리로 남았다 (2026-10-28)
  const imageOnly = !!(opts.image || (opts.images && opts.images.length)) && String(text || '').trim() === '';
  const manualLines = ((mdTable || mdCode) && plainText === '') || imageOnly ? [] : plainText.split('\n');
  const wrappedLines: string[] = [];
  const manualStarts: number[] = [];
  const innerMaxW = maxW - padX * 2 - iconReserve;

  // 체크리스트 줄(- [x] …)은 마커를 떼고(글리프로 대체 렌더) 글리프
  // 폭만큼 좁게 줄바꿈한다 — 어느 래핑 줄이 체크 항목에 속하는지 기록
  // (폭 계산에 글리프 폭을 더한다. 렌더는 NodeRenderer가 재구성)
  const glyphW = checkGlyphW(fontSize);
  const checkRanges: [number, number][] = [];

  // 줄바꿈 폭 — 브라우저에서는 그리는 글꼴로 **실측** (2026-10-28). 밖(시험)은 근사
  const inBrowser = typeof document !== 'undefined';
  const wrapFamily = levelFontFamily(depth) ?? 'inherit';
  const wrapWeight = opts.textWeight ?? fontWeight;
  const wrapMeasure = (str: string): number => (inBrowser
    ? measureTextPx(str, fontSize, { weight: wrapWeight, italic: opts.textItalic, family: wrapFamily })
    : measure(str));
  const wrapCharW = (ch: string): number => (inBrowser ? wrapMeasure(ch) : charW(ch));

  manualLines.forEach((seg) => {
    manualStarts.push(wrappedLines.length);
    const chk = parseCheckLine(seg);
    const segText = chk ? chk.text : seg;
    const segMaxW = chk ? Math.max(40, innerMaxW - glyphW) : innerMaxW;
    const segStart = wrappedLines.length;
    if (segText === '') {
      wrappedLines.push('');
      if (chk) checkRanges.push([segStart, wrappedLines.length]);
      return;
    }
    const words = segText.split(/(\s+)/); // keep spaces
    let cur = '';
    let curW = 0;
    for (const w of words) {
      const wLen = wrapMeasure(w);
      if (wLen > segMaxW) {
        // 한 단어가 줄 폭보다 길다 — 줄 어디에서 나와도(줄 처음뿐 아니라
        // 중간에서도) 지금 줄을 끊고 문자 단위로 분해한다. 그러지 않으면
        // '과기정통부·…·나이스정보통신이' 같은 무공백 토큰이 한 줄로
        // 밀려 들어가 테두리를 넘는다.
        if (cur.trim()) wrappedLines.push(cur.trimEnd());
        let buf = '';
        let bufW = 0;
        for (const ch of Array.from(w)) {
          const cw = wrapCharW(ch);
          if (bufW + cw > segMaxW && buf) {
            wrappedLines.push(buf);
            buf = ch; bufW = cw;
          } else {
            buf += ch; bufW += cw;
          }
        }
        cur = buf; curW = bufW;
        continue;
      }
      if (curW + wLen > segMaxW) {
        wrappedLines.push(cur.trimEnd());
        cur = w.replace(/^\s+/, '');
        curW = wrapMeasure(cur);
      } else {
        cur += w;
        curW += wLen;
      }
    }
    if (cur) wrappedLines.push(cur.trimEnd());
    if (chk) checkRanges.push([segStart, wrappedLines.length]);
  });
  if (!mdTable && !mdCode && !imageOnly && wrappedLines.length === 0) wrappedLines.push('');

  // 블록이 끼어드는 래핑 줄 위치 — 블록 "앞" 텍스트의 래핑 줄 수 (원문 순서
  // 규칙, 2026-07-31: 표 뒤 텍스트(※첨부 등)가 표 위로 올라가던 문제). 블록이
  // 여러 개면 각각 자기 앞 텍스트의 누적 줄 수로 자리를 잡는다 (2026-09-22).
  const blocks = (blocksLay?.blocks ?? []).map((b) => ({
    ...b,
    at: b.beforeLines < manualStarts.length ? manualStarts[b.beforeLines] : wrappedLines.length,
  }));

  // Width = widest wrapped line + padding (clamped between min and max).
  // 표·코드가 있으면 그 폭만큼은 항상 확보한다 (maxW보다 넓어도 잘리지 않게).
  // 수동 폭이면 그 값 그대로 (표·코드가 더 넓을 때만 예외적으로 확장).
  const blockW = Math.max(...blocks.map((b) => b.w), 0);
  const inCheck = (i: number) =>
    checkRanges.some(([s, e]) => i >= s && i < e);
  // 도형 없음은 박스 폭 = 밑줄 길이라 근사 폭(넉넉하게 잡는다)을 쓰면 밑줄이
  // 글자보다 길어진다 — NodeRenderer 가 글자를 그리는 것과 같은 **캔버스 실측**을
  // 쓴다(인라인 마커는 무게만 반영하고 문자는 뺀다). 브라우저 밖(테스트)은 근사.
  // 2026-10-28: 도형 있는 노드도 실측한다 — 근사 폭(한글 1.0em)이 넉넉해 줄 끝에 빈 공간이 남고
  // 손으로 폭을 줄여도 줄바꿈이 일찍 일어났다 (사용자 보고: "글 뒤 공간이 남는데 더 줄여지지 않는다")
  const realMeasure = typeof document !== 'undefined';
  const baseWeight = opts.textWeight ?? fontWeight;
  const family = levelFontFamily(depth) ?? 'inherit';
  const lineW = (l: string): number => realMeasure
    ? parseInlineMarks(l).reduce((acc, sg) => acc + measureTextPx(sg.text, fontSize, {
        weight: sg.b ? 700 : baseWeight,
        italic: sg.i || opts.textItalic,
        family: sg.c ? CODE_FONT : family,
      }), 0)
    : measure(l);
  const widest = wrappedLines.reduce(
    (m, l, i) => Math.max(m, lineW(l) + (inCheck(i) ? glyphW : 0)),
    0,
  );
  const contentW = Math.max(widest, blockW);
  const wCap = Math.max(maxW, blockW ? blockW + padX * 2 : 0) + indicatorReserve;
  const w = manualW
    ? Math.max(manualW, blockW ? blockW + padX * 2 : 0)
    : Math.min(
        wCap,
        Math.max(minW, Math.ceil(contentW + padX * 2 + iconReserve + indicatorReserve)),
      );
  const textH = wrappedLines.length * lineHeight;
  // 블록마다 위·아래 여백(blockGaps) + 블록 높이(표는 복사 ⧉ 스트립 포함)
  const tableH = blocks.reduce((acc, b, i) => acc + blockGaps(blocks, i, wrappedLines.length).total + b.blockH, 0);
  const codeH = 0;
  // 붙여넣은 사진 — 노드 폭에 맞춰 축소한 높이만큼 박스가 커진다
  const imgH = opts.image
    ? scaleNodeImage(opts.image, w, padX).h +
      (wrappedLines.length > 0 || mdTable || mdCode ? 6 : 0)
    : 0;
  // 텍스트 중간 인라인 사진들 — 각 사진이 (축소 높이 + 위아래 여백)만큼
  const inlineImgsH = (opts.images ?? []).reduce(
    (acc, im) => acc + scaleNodeImage(im, w, padX).h + INLINE_IMG_PAD * 2,
    0,
  );
  let h = textH + tableH + codeH + imgH + inlineImgsH + padY * 2;
  if ((opts.shape ?? levelShape(depth)) === 'cylinder') h += CYLINDER_CAP;
  // 수동 높이는 최소값 — 내용이 더 크면 내용에 맞춘다.
  // 단, **그림만 담은 노드**(사진·Mermaid·HTML)는 그림이 폭에 맞춰 비율대로 커지므로 높이를 그림에 맞춘다 —
  // 손으로 늘린 높이가 남으면 그림 위아래가 비고 태그가 그림에서 멀리 떨어졌다 (2026-11-01 사용자 보고)
  const mediaOnly = !!mediaKindsOf({ text: String(text || ''), image: opts.image, images: opts.images });
  if (!mediaOnly && opts.manualH && opts.manualH > h) h = Math.min(1200, Math.round(opts.manualH));

  return {
    w, h, lines: wrappedLines, fontSize, fontWeight, lineHeight,
    padX, padY, blocks: blocks.length ? blocks : undefined, manualStarts,
  };
}


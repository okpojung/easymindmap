import { firstHttpLink, stripLoginLinks } from '@emm/login-link';
import { captureExportGuard, hasLocalScheme, readLocalAttachmentBytes } from '@/utils/localAttachments';
// File: src/export/exportHtml.ts
// Version: MVP-ExportHtml-LayoutPreserving-v2.0.0
// Spec: docs/04-extensions/import-export/20-export.md — EXPORT-02 (Standalone HTML)
// Description:
// - Builds a SINGLE self-contained .html file for the current map:
//   no external CDN, all CSS/JS inlined, works offline (spec § Standalone
//   HTML 요건).
// - LAYOUT-PRESERVING: the embedded viewer arranges every node by its
//   EFFECTIVE layoutType (own override, else inherited — same rule as
//   SubtreeStrategy), so the exported file reproduces the editor's map
//   layout AND per-node subtree overrides:
//   · radial-bidirectional / radial-right / radial-left  (curved edges)
//   · tree-right/left (indented outlines), tree-down/up (centered rows)
//   · hierarchy-right/left (first child on the parent's row)
//   · process-tree-right/left (indented rows below, elbow connectors)
//   · table (title above a grid with merged parent cells)
//   · freeform / kanban fall back to radial-right (viewer is a mindmap view)
// - READ-ONLY interactive viewer (spec § 뷰어 기능 목록): wheel zoom at the
//   cursor, drag pan, Fit, expand/collapse per node + all, tag badges,
//   links, note panel. Collapsed nodes export with their saved state.
// - The map data is embedded as JSON; '<' is escaped so closing tags inside
//   node text can never break out of the <script> block.

import { emmHtmlFileName } from './emmHtmlName';
import type { LayoutType, MindNode, NodeAttachment, SampleMap } from '@/editor/__samples__/types';
import { contentIndicatorCount } from '@/editor/node-renderer/nodeContent';
import { applyVariableView } from '@/utils/variables/mapVariables';
import { applyMediaView } from '@/editor/node-renderer/mediaView';
import { mixedMediaOf, mixedFoldedText } from '@/editor/node-renderer/mediaContent';
import { collectCodeRenders, prepareCodeRenders } from '@/editor/node-renderer/codeRender';
// 내보낸 HTML 의 파비콘·제목 옆 아이콘은 20px 정사각형 — 가로형 로고 대신 정사각형 마크 (2026-10-25)
import brandLogoRaw from '@/assets/brand-favicon.svg?raw';
import { branchGeometry } from '@/editor/edge-renderer/branchGeometry';
import { branchPointAt, branchPolyline } from '@/editor/canvas/branchConnectorGeometry';
import { computeLayout, type LayoutSpacing } from '@/layout/LayoutEngine';
import { collectTableFrames } from '@/editor/canvas/tableFrameGeometry';
import { layoutTableBody } from '@/layout/tableGeometry';
import { measureTableCell } from '@/layout/strategies/TableStrategy';
import { nodeOverhang } from '@/layout/tagOverhang';
import {
  setLevelFontConfig, setLevelShapeConfig,
  levelFontFamily, levelTextAlign, levelShape,
  nodePadX, nodePadY, sizeNodeForText,
} from '@/editor/node-renderer/sizeNodeForText';
import { splitNodeParts } from '@/editor/node-renderer/nodeBlocks';
import { computeNodeChecks } from '@/editor/node-renderer/mdCheck';
import { buildZip, type ZipEntry } from './zip';
import { attachmentFetchUrl, serverAttachmentId } from '@/services/cloud/apiClient';
import { boundedExportBytes, fetchServerImageDataUrls, type AttachmentBytesFetcher } from './serverImages';
import {
  buildMapMeta,
  countMapNodes,
  bytesToDataUrl,
  withInlinedAttachments,
  withInlinedImages,
  INLINE_ATTACHMENT_LIMIT,
} from './mapMeta';
import { currentLang, tr } from '@/i18n';
import { projectChips } from '@/editor/node-renderer/projectTags';
import { shareViewerAssets, SHARED_VIEWER_ASSET_BOOTSTRAP } from './sharedViewerAssets';
import { viewerIcons } from './viewerIcons';
import { buildGanttRows } from '@/editor/gantt/ganttModel';
import { GANTT_THEMES } from '@/editor/gantt/ganttThemes';
import { fmtBytes, measureDocument } from '@/utils/mapWeight';
import bottomCopy from '@/components/bottom-status-bar/bottom-toolbar-copy.json';

// 앱 하단 상태바(layoutStatus.ts)와 같은 레이아웃 이름 표 — 뷰어 상태줄이 앱과 같은 글을 보인다
const STATUS_LAYOUT_LABEL: Record<string, string> = {
  'radial-bidirectional': 'editor.layout.radialBoth', 'radial-right': 'editor.layout.radialRight',
  'radial-left': 'editor.layout.radialLeft', 'tree-right': 'editor.layout.treeRight',
  'tree-left': 'editor.layout.treeLeft', 'tree-up': 'editor.layout.treeUp',
  'tree-down': 'editor.layout.treeDown', 'hierarchy-right': 'editor.layout.hierarchyRight',
  'hierarchy-left': 'editor.layout.hierarchyLeft', 'process-tree-left': 'editor.layout.processTreeLeft',
  'process-tree-right': 'editor.layout.processTreeRight', freeform: 'editor.layout.free',
  kanban: 'editor.layout.kanban', table: 'editor.layout.table', timeline: 'editor.layout.timeline', 'timeline-center': 'editor.layout.timelineCenter',
};
// 앱과 같은 글꼴 (index.html 의 Pretendard) — 설치 안 된 PC 에서 더 넓은 대체 글꼴로 그려
// 글이 노드 밖·아이콘 밑으로 넘치던 것(2026-11-27 보고). 막힌 곳(암호 HTML)은 뷰어가 줄을 줄여 맞춘다.
const PRETENDARD_CSS = 'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable.min.css';

// 에디터가 계산한 노드의 최종 배치 좌표 — 뷰어는 이 좌표를 그대로 사용해
// 에디터 화면과 100% 동일한 레이아웃을 재현한다 (자체 레이아웃은 좌표가
// 없을 때의 폴백). 접기/펴기는 표시/숨김만 하고 재배치하지 않는다.
interface ExportPos {
  // Resolved subtree direction can differ from the saved override on mixed maps.
  lt?: string;
  timelineDir?: string;
  mirroredUp?: boolean;
  // A merged cell's baked rectangle is not its natural size after a fold.
  column?: number;
  cellSize?: { w: number; h: number };
  tableOverhang?: number;
  x: number;
  y: number;
  w: number;
  h: number;
  lines: string[];
  // 수동 줄바꿈 세그먼트 시작 인덱스 — 인라인 마커 이월 리셋 지점
  ms?: number[];
  fs: number;
  lh: number;
  // 맵 설정(레벨별 폰트)의 글꼴 — 없으면 뷰어 기본 글꼴
  ff?: string;
  // 체크리스트 항목(- [x] …) — 래핑 줄 범위 a..e(exclusive)와 체크 여부.
  // 에디터가 계산한 값을 그대로 실어 뷰어가 같은 자리에 글리프를 그린다
  // (뷰어는 읽기 전용 — 리치 노드 P2)
  ck?: { a: number; e: number; c: number }[];
  /** 안쪽 여백(가로·세로) — 스타일 탭 '안쪽 여백'을 고르거나 손으로 폭을 정한 노드만 (2026-10-28) */
  px?: number;
  py?: number;
  /** 손으로 폭을 정한 노드 — 그림(Mermaid·HTML)이 노드 폭을 따른다 */
  mw?: 1;
}

interface ExportAttachment {
  name: string;
  // 'files/…' relative path when packaged into the zip next to the HTML,
  // or the original absolute URL when it couldn't be fetched (external).
  href?: string;
  kind: string;
  external?: boolean;
  localOnly?: boolean;
}

interface ExportNode {
  id: string;
  text: string;
  icon?: string;
  tags?: string[];
  /** 노드를 누르면 바로 여는 주소 (http/https 만) — 있으면 Site 표식 */
  go?: string;
  links?: { url: string; label?: string }[];
  // id — 뷰어에서 체크리스트를 눌렀을 때 "어느 블록인지" 가리는 열쇠
  notes?: {
    id?: string; type: string; text: string;
    checked?: boolean; lang?: string; html?: string;
  }[];
  attachments?: ExportAttachment[];
  collapsed?: boolean;
  colorKey?: string;
  // 텍스트 강조·정렬 (에디터 스타일 탭과 동일하게 표시)
  textAlign?: string;
  style?: {
    strike?: boolean; underline?: boolean; highlight?: boolean;
    // 노드별 지정 색 — 뷰어가 팔레트보다 우선 적용
    fillColor?: string; borderColor?: string; textColor?: string;
    borderWidth?: number; borderStyle?: string;
    branchShape?: string; branchWidth?: number; branchColor?: string;
    // 실효 도형 — 노드별 지정이 없으면 맵 설정의 레벨 기본 도형.
    // 에디터와 같은 도형 및 테두리 속성을 독립 HTML에 보존한다.
    shapeType?: string;
  };
  // 노드 안 사진 (data URL 또는 원본 URL) — 노드 폭에 맞춰 축소 표시
  image?: { src: string; w: number; h: number };
  // 텍스트 중간 인라인 사진 — afterLine(논리 줄 기준 위치)째 원문 자리에
  images?: { src: string; w: number; h: number; afterLine: number }[];
  // Layout preservation: per-node subtree override + radial side.
  layoutType?: string;
  side?: string;
  pos?: ExportPos; // 에디터 계산 좌표 (있으면 뷰어가 그대로 사용)
  children?: ExportNode[];
}

type PosResolver = (nodeId: string) => ExportPos | undefined;
// 레이아웃 엔진이 계산한 유효 side (자식이 자라는 방향) — 노드에 저장된
// side(방사형의 left/right)가 아니라 현재 레이아웃 기준이어야 뷰어의
// 접기 토글이 에디터와 같은 자리에 놓인다.
type SideResolver = (nodeId: string) => string | undefined;

// Maps attachment id → packaged relative href ('files/…'). Attachments not in
// the map keep their original URL and are marked external.
type AttachmentHrefResolver = (attachmentId: string) => string | undefined;

function toExportNode(
  node: MindNode,
  resolveHref?: AttachmentHrefResolver,
  resolvePos?: PosResolver,
  resolveSide?: SideResolver,
  depth = 0,
): ExportNode {
  // 프로젝트 태그(📅 @ %)를 일반 태그 앞에 — 뷰어는 같은 태그 줄에 그린다 (2026-10-23)
  const plain = Array.isArray(node.tags) && node.tags.length > 0 ? node.tags : node.tag ? [node.tag] : [];
  const allTags = [...projectChips(node.project).map((c) => c.label), ...plain];
  const tags = allTags.length ? allTags : undefined;

  // 실효 도형을 굽는다 — 뷰어는 맵 설정(레벨별 기본 도형)을 모른다.
  // 에디터 NodeRenderer 와 같은 우선순위: 노드별 → 레벨 기본 → 둥근.
  // 뷰어는 이 실효 도형을 사용해 에디터와 같은 SVG 도형을 그린다.
  const shapeType = node.style?.shapeType ?? levelShape(depth);
  const pos = resolvePos?.(node.id);
  if (pos?.column != null) {
    const { w } = measureTableCell(node, depth);
    // Keep the height matching the baked wrapping, scaled images and chips,
    // not the span allotted to the parent by its children.
    pos.cellSize = { w, h: measureTableCell(node, depth, pos.w).h };
  }

  return {
    id: node.id,
    text: node.text,
    icon: node.icon,
    tags,
    links: node.links?.map((l) => ({ url: l.url, label: l.label })),
    go: node.clickAction === 'open' ? firstHttpLink(node.links) ?? undefined : undefined,
    notes: node.notes?.map((n) => ({
      id: n.id, type: n.type, text: n.text, checked: n.checked, lang: n.lang,
      // 리치 붙여넣기(사진+서식) — sanitizeRichHtml을 통과한 HTML만 저장됨
      html: n.html,
    })),
    attachments: node.attachments?.map((a) => {
      const packaged = resolveHref?.(a.id);
      // blob: 원본은 이 브라우저 세션에서만 유효하다 — 패키징하지 못한
      // blob: 을 href 로 내보내면 죽은 링크가 되므로 비워서 뷰어가
      // "(파일 없음)" 으로 표시하게 한다. http(s) 는 외부 링크로 유지.
      const live = packaged ?? (a.url && !hasLocalScheme(a.url) && !a.url.startsWith('blob:') ? a.url : undefined);
      return {
        name: a.name,
        href: live,
        localOnly: !live && hasLocalScheme(a.url) || undefined,
        kind: a.kind,
        external: packaged || !live ? undefined : true,
      };
    }),
    collapsed: node.collapsed || undefined,
    colorKey: node.colorKey,
    image: node.image,
    images: node.images?.length ? node.images : undefined,
    // 실효 정렬을 굽는다 — 뷰어는 맵 설정(레벨별 맞춤)을 모른다
    textAlign: node.textAlign ?? levelTextAlign(depth),
    style: (node.style && (node.style.strike || node.style.underline ||
      node.style.highlight ||
      node.style.fillColor || node.style.borderColor || node.style.textColor ||
      node.style.borderWidth != null || node.style.borderStyle ||
      node.style.branchShape || node.style.branchWidth != null || node.style.branchColor)) ||
      shapeType
      ? {
        strike: node.style?.strike || undefined,
        underline: node.style?.underline || undefined,
        highlight: node.style?.highlight || undefined,
        // 노드별 지정 색 — 뷰어가 팔레트보다 우선 적용 (원본 색 파리티)
        fillColor: node.style?.fillColor || undefined,
        borderColor: node.style?.borderColor || undefined,
        borderWidth: node.style?.borderWidth,
        borderStyle: node.style?.borderStyle,
        branchShape: node.style?.branchShape,
        branchWidth: node.style?.branchWidth,
        branchColor: node.style?.branchColor,
        textColor: node.style?.textColor || undefined,
        shapeType,
      }
      : undefined,
    layoutType: node.layoutType,
    side: resolveSide?.(node.id) ?? node.side,
    pos,
    // 그림만 담은 노드 — 접었을 때의 크기·글(종류 이름)과 처음 접힘 상태 (2026-10-28).
    // 뷰어의 모두 접기/펼치기·칩이 이것으로 바꿔 그린다 (에디터 mediaView 와 같은 규칙)
    ...((node as { _media?: string[] })._media ? (() => {
      const label = ((node as { _media?: string[] })._media ?? []).join(', ');
      const sz = sizeNodeForText(label, depth, { shape: shapeType, hasIcon: !!node.icon, indicators: contentIndicatorCount(node) });
      return {
        mf: { w: Math.round(sz.w * 10) / 10, h: Math.round(sz.h * 10) / 10, lines: sz.lines, lh: sz.lineHeight, label },
        cf: node.contentFolded ? 1 : undefined,
      };
    })() : (node as { _mediaFold?: string[] })._mediaFold ? (() => {
      // 글과 그림이 섞인 노드 (2026-11-14) — 그림만 접는다: 접힌 글 = 제목 글 + "▸ Mermaid"
      const mixed = mixedMediaOf(node);
      if (!mixed) return {};
      const label = mixedFoldedText(mixed.rest, mixed.kinds);
      const plain = splitNodeParts(label).filter((p) => p.kind === 'text').map((p) => (p as { body: string }).body).join('\n');
      const sz = sizeNodeForText(label, depth, { shape: shapeType, hasIcon: !!node.icon, indicators: contentIndicatorCount(node) });
      return {
        mf: { w: Math.round(sz.w * 10) / 10, h: Math.round(sz.h * 10) / 10, lines: sz.lines, lh: sz.lineHeight, label, ms: sz.manualStarts, ck: computeNodeChecks(plain.split('\n'), sz.manualStarts, sz.lines.length).map((c) => ({ a: c.at, e: c.end, c: c.checked ? 1 : 0, s: c.seq })) },
        mx: 1,
        cf: node.contentFolded ? 1 : undefined,
      };
    })() : {}),
    children: (node.children ?? []).map((c) =>
      toExportNode(c, resolveHref, resolvePos, resolveSide, depth + 1)),
  };
}

// EasyMindMap 로고 (2026-08 v3 — 사용자 제공 원본 벡터 SVG를 그대로 내장).
// 원본 파일 = src/assets/brand-logo.svg (docs/assets/brand/logo.svg와 동일
// 바이트) — I.Logo·index.html 파비콘도 같은 파일을 쓴다 (brand-logo.md).
// 뷰어 헤더 아이콘 + 브라우저 파비콘(data URL)으로 쓰인다. 고정
// width/height 속성은 제거해 사용처에서 크기를 지정한다.
const LOGO_SVG = brandLogoRaw
  .trim()
  .replace(' width="1254" height="1254"', '');

// The read-only viewer that runs inside the exported file. Plain ES5-ish JS,
// no dependencies, no backticks (this whole script lives inside a template
// literal). Layout is a recursive block model: measure() computes each
// subtree's block (bw × bh) plus the node's center offset (nx, ny) inside it
// according to the node's EFFECTIVE layout; arrange() then walks down
// assigning absolute coordinates. Collapse/expand just re-runs both passes.
const VIEWER_JS = String.raw`
(function () {
  'use strict';
  var DATA = window.__MINDMAP__;
  // 화면 문구 — 내보내는 순간의 언어로 굳힌 표 (buildStandaloneHtml 의 viewerStrings)
  var MML = window.__MM_L__ || {};
  // 앱 아이콘을 구운 SVG 문자열 (buildStandaloneHtml 의 viewerIcons) — 단추 그림을 앱과 같게
  var IC = window.__MM_IC__ || {};
  function mmFmt(s, v) {
    return String(s).replace(/\{(\w+)\}/g, function (m, k) { return k in v ? String(v[k]) : m; });
  }
  var svg = document.getElementById('mm-svg');
  var world = document.getElementById('mm-world');
  var notePanel = document.getElementById('mm-note');
  var noteBody = document.getElementById('mm-note-body');
  // 노트 글꼴·크기 (맵 설정 — 기본 13pt, 에디터 노트 뷰어와 동일)
  var NOTE_FONT = DATA.noteFont || {};
  // 맵 바탕 (2026-12-13) — 밝은 모드에서 설정한 색·무늬를 뷰어에도. 어두운 모드는 뷰어 기본 유지.
  (function () {
    var cv = DATA.canvas; if (!cv || (!cv.color && !cv.pattern)) return;
    var svg = document.getElementById('mm-svg'); if (!svg) return;
    var bg = /^#[0-9a-fA-F]{6}$/.test(cv.color || '') ? cv.color : '#FFFFFF';
    var n = parseInt(bg.slice(1), 16), lum = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
    var ink = lum > 0.55 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.14)';
    // 기본 무늬 = 없음. 축약형 background 는 여러 층일 때 색을 **마지막 층**에만 둘 수 있다 (앞 층에 두면 격자가 통째로 무시된다).
    var p = cv.pattern || 'none';
    var css = p === 'none' ? bg : p === 'grid'
      ? 'linear-gradient(' + ink + ' 1px, transparent 1px) 0 0 / 24px 24px repeat, ' + bg + ' linear-gradient(90deg, ' + ink + ' 1px, transparent 1px) 0 0 / 24px 24px repeat'
      : bg + ' radial-gradient(circle at center, ' + ink + ' 1px, transparent 1px) 0 0 / 24px 24px repeat';
    var st = document.createElement('style');
    st.textContent = 'body:not(.mm-dark) #mm-svg { background: ' + css + ' !important; }';
    document.head.appendChild(st);
  })();
  noteBody.style.fontSize = ((NOTE_FONT.size > 0 ? NOTE_FONT.size : 15)) + 'px';
  if (NOTE_FONT.family) noteBody.style.fontFamily = NOTE_FONT.family;
  var noteTitle = document.getElementById('mm-note-title');
  var NS = 'http://www.w3.org/2000/svg';
  // ── 휴대폰 (2026-10-05) — CSS 의 휴대폰 규칙과 **같은 조건**. 앱의 useCompact(폭 < 768)
  //    + 가로로 눕힌 휴대폰(굵은 포인터 · 높이 ≤ 500). 데스크톱에서는 늘 false 라 예전 그대로다.
  var COMPACT_MQ = '(max-width: 767px), (pointer: coarse) and (max-height: 500px)';
  function isCompact() {
    return window.matchMedia ? window.matchMedia(COMPACT_MQ).matches : window.innerWidth < 768;
  }
  // 손가락 — 접기 칩의 누르는 자리를 넓힌다 (마우스 화면에서는 아무것도 더하지 않는다)
  var COARSE = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

  var COLORS = {
    root: '#C2410C',
    l1A: '#B45309', l1B: '#1D4ED8', l1C: '#15803D',
    l1D: '#BE185D', l1E: '#7C3AED', l2: '#64748B'
  };
  // 노드/엣지 스킨 — 다크 모드에서 에디터(THEMES.dark)와 동일한 느낌으로
  // 노드 카드·글자·연결선까지 통째로 바뀐다 (setDark → render()).
  // 노드 패밀리 팔레트 — 에디터 디자인 토큰(THEMES.light/dark)과 동일.
  // depth1 = colorKey 패밀리(파스텔 채움 + 컬러 테두리), depth2+ = L2
  // (흰 채움 + 황갈 테두리) — "뷰어 테두리 색이 원본과 다르다" 수정.
  var FAM_LIGHT = {
    root: { fill: '#D97706', text: '#FFFFFF', border: '#B45309' },
    l1A: { fill: '#FEF3C7', text: '#78350F', border: '#F59E0B' },
    l1B: { fill: '#DBEAFE', text: '#1E3A8A', border: '#3B82F6' },
    l1C: { fill: '#DCFCE7', text: '#14532D', border: '#22C55E' },
    l1D: { fill: '#FEE2E2', text: '#7F1D1D', border: '#EF4444' },
    l1E: { fill: '#EDE9FE', text: '#4C1D95', border: '#8B5CF6' },
    l2:  { fill: '#FFFFFF', text: '#1F1B16', border: '#D6CBB7' }
  };
  var FAM_DARK = {
    root: { fill: '#F59E0B', text: '#1A120A', border: '#FBBF24' },
    l1A: { fill: '#3B2A0A', text: '#FBBF24', border: '#F59E0B' },
    l1B: { fill: '#0C2340', text: '#93C5FD', border: '#3B82F6' },
    l1C: { fill: '#0F2F1E', text: '#86EFAC', border: '#22C55E' },
    l1D: { fill: '#3B1414', text: '#FCA5A5', border: '#EF4444' },
    l1E: { fill: '#231640', text: '#C4B5FD', border: '#8B5CF6' },
    l2:  { fill: '#1C1F26', text: '#E8E6E3', border: '#3A3F4B' }
  };
  var SKIN_LIGHT = {
    // accent = 에디터 t.primary — 마커 개수 배지 글자색
    fam: FAM_LIGHT, edge: '#B8A888', tagBase: '#FFFDF8', hl: '#FFE066',
    accent: '#D97706'
  };
  var SKIN_DARK = {
    // 형광펜 띠(hl)는 다크에서도 노란색 유지 — 진한 글자(#1F1B16)와
    // 짝을 이뤄 항상 읽힌다 (에디터와 동일). 예전 어두운 갈색 띠는
    // 진한 글자와 대비가 낮아 안 보였다.
    fam: FAM_DARK, edge: '#4A4E5A', tagBase: '#14171D', hl: '#FFE066',
    accent: '#F59E0B'
  };
  var SKIN = SKIN_LIGHT;
  function famOf(colorKey) { return SKIN.fam[colorKey] || SKIN.fam.l2; }
  function branchColor(key) { return COLORS[key] || '#8B7355'; }

  // ---- effective layout ----------------------------------------------------
  // Same inheritance rule as the editor (08-layout.md §6.2 / SubtreeStrategy):
  // a node uses its own layoutType if set, otherwise its parent's effective
  // layout. freeform/kanban render as radial-right in this mindmap viewer.
  var KNOWN = {
    'radial-bidirectional': 1, 'radial-right': 1, 'radial-left': 1,
    'tree-right': 1, 'tree-left': 1, 'tree-down': 1, 'tree-up': 1,
    'hierarchy-right': 1, 'hierarchy-left': 1,
    'process-tree-right': 1, 'process-tree-left': 1, 'timeline': 1, 'timeline-center': 1, 'table': 1
  };
  function normalize(lt) {
    if (!lt) return null;
    if (lt === 'radial') return 'radial-right';
    if (lt === 'both-radial') return 'radial-bidirectional';
    if (lt === 'tree') return 'tree-right';
    if (lt === 'hierarchy') return 'hierarchy-right';
    if (lt === 'progress-tree' || lt === 'process-tree-right-a' ||
        lt === 'process-tree-right-b') return 'process-tree-right';
    if (lt === 'freeform' || lt === 'free' || lt === 'kanban') return 'radial-right';
    return KNOWN[lt] === 1 ? lt : 'radial-right';
  }
  function effectiveLayout(n, inherited) {
    // An internal override remains in the document, but cannot break a grid.
    if (inherited === 'table') return 'table';
    var eff = normalize(n.pos && n.pos.lt) || normalize(n.layoutType) || inherited;
    // The editor may turn a radial override outward to clear the center.
    // Use the direction it actually gave the children, even after folding.
    if ((eff === 'radial-left' || eff === 'radial-right') && n.children && n.children.length) {
      var first = n.children[0];
      if (first.pos && (first.side === 'left' || first.side === 'right')) return 'radial-' + first.side;
    }
    return eff;
  }

  // ---- geometry constants ----------------------------------------------------
  var OUT_INDENT = 36;   // outline depth step
  var PROC_INDENT = 24;  // process row inset from parent leading edge
  var PAD_X = 13, PAD_Y = 8;
  // 노드별 안쪽 여백 — 에디터가 '안쪽 여백'을 고른 노드만 실어 보낸다 (2026-10-28)
  function padXOf(n) { return n.pos && n.pos.px != null ? n.pos.px : PAD_X; }
  function padYOf(n) { return n.pos && n.pos.py != null ? n.pos.py : PAD_Y; }
  // 그림만 담은 노드의 내용 접기 (에디터 mediaView 와 같음, 2026-10-28) — 글을 종류 이름으로,
  // 크기를 접힌 크기(mf)로 바꾸고 사진·태그를 숨긴다. 펴면 되돌린다.
  function setMediaFold(n, fold) {
    if (!n.mf) return;
    if (fold && !n._mfold) {
      n._mfold = true;
      n._mfSave = { text: n.text, image: n.image, images: n.images, tags: n.tags, pos: n.pos };
      var p0 = n.pos || {};
      n.pos = { x: p0.x, y: p0.y, lt: p0.lt, column: p0.column, w: n.mf.w, h: n.mf.h, lines: n.mf.lines, ms: n.mf.ms, ck: n.mf.ck, lh: n.mf.lh, fs: p0.fs, ff: p0.ff };
      n.text = n.mf.label; n.image = null; n.images = null; if (!n.mx) n.tags = null;
    } else if (!fold && n._mfold) {
      var sv = n._mfSave || {};
      n.text = sv.text; n.image = sv.image; n.images = sv.images; n.tags = sv.tags; n.pos = sv.pos;
      n._mfold = false; n._mfSave = null;
    }
  }
  function eachNode(f) { ROOTS().forEach(function walk(n) { f(n); (n.children || []).forEach(walk); }); }
  var TAG_H = 15;

  function measureText(text, fontSize) {
    var w = 0;
    for (var i = 0; i < text.length; i++) {
      var c = text.charCodeAt(i);
      w += c > 0x2E7F ? fontSize : (c === 32 ? fontSize * 0.34 : fontSize * 0.56);
    }
    return w;
  }

  // 인라인 강조 구간(tspan)의 표시 좌표용 "실측" 폭 — 근사 폭(measureText)으로
  // x를 정하면 실제 렌더 폭과 어긋나 인접 구간 글자가 겹친다 (에디터
  // textMeasure.ts와 동일한 방식). 캔버스 불가 환경은 근사 폭으로 폴백.
  var _mCtx = null;
  function measureReal(text, fontSize, weight, italic, family) {
    try {
      if (!_mCtx) _mCtx = document.createElement('canvas').getContext('2d');
      if (!_mCtx) return measureText(text, fontSize);
      _mCtx.font = (italic ? 'italic ' : '') + (weight || 500) + ' ' + fontSize + 'px ' +
        (family || "'Pretendard Variable',Pretendard,'Inter',-apple-system,BlinkMacSystemFont,system-ui,'Malgun Gothic',sans-serif");
      return _mCtx.measureText(text).width;
    } catch (e) { return measureText(text, fontSize); }
  }

  function wrapText(text, fontSize, maxW) {
    var out = [];
    var starts = []; // 수동 줄바꿈 세그먼트가 시작하는 줄 인덱스 (마커 이월 리셋점)
    var manual = String(text || '').split('\n');
    for (var m = 0; m < manual.length; m++) {
      starts.push(out.length);
      var words = manual[m].split(/(\s+)/), cur = '', curW = 0;
      for (var i = 0; i < words.length; i++) {
        var ww = measureText(words[i], fontSize);
        if (curW + ww > maxW && cur !== '') { out.push(cur.replace(/\s+$/, '')); cur = ''; curW = 0; }
        if (ww > maxW) {
          for (var k = 0; k < words[i].length; k++) {
            var cw = measureText(words[i][k], fontSize);
            if (curW + cw > maxW && cur !== '') { out.push(cur); cur = ''; curW = 0; }
            cur += words[i][k]; curW += cw;
          }
        } else { cur += words[i]; curW += ww; }
      }
      out.push(cur.replace(/\s+$/, ''));
    }
    var w = 0;
    for (var j = 0; j < out.length; j++) w = Math.max(w, measureText(out[j], fontSize));
    return { lines: out, w: w, starts: starts };
  }

  // 노드 텍스트 속 Markdown 표 감지 — 에디터(mdTable.ts)와 같은 규칙.
  // 파이프 행 + 바로 다음 줄이 구분선(:?--:?)이면 표. 첫 표 하나만.
  // GFM: 셀 안의 '|' 는 '\|' 로 이스케이프 — 이스케이프를 존중해 셀을 나누고
  // 표시용으로 '\|' → '|' (에디터 mdTable.ts splitPipeCells 와 같은 규칙)
  function splitPipeCells(line) {
    var s = String(line || '').replace(/^\s+|\s+$/g, '');
    if (s.charAt(0) === '|') s = s.slice(1);
    if (s.charAt(s.length - 1) === '|' && s.charAt(s.length - 2) !== '\\') s = s.slice(0, -1);
    var out = [], cur = '', i;
    for (i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (ch === '\\' && s.charAt(i + 1) === '|') { cur += '|'; i++; continue; }
      if (ch === '|') { out.push(cur.replace(/^\s+|\s+$/g, '')); cur = ''; continue; }
      cur += ch;
    }
    out.push(cur.replace(/^\s+|\s+$/g, ''));
    return out;
  }
  function parseMdTable(text) {
    var lines = String(text || '').split('\n');
    function trimS(s) { return s.replace(/^\s+|\s+$/g, ''); }
    function isPipe(s) { s = trimS(s); return s.length > 1 && s.indexOf('|') >= 0; }
    function cells(s) { return splitPipeCells(s); }
    function isSep(s) {
      if (!isPipe(s)) return false;
      var c = cells(s), i2;
      if (!c.length) return false;
      for (i2 = 0; i2 < c.length; i2++) { if (!/^:?-{2,}:?$/.test(c[i2])) return false; }
      return true;
    }
    // MD 구분선(|---|)은 선택 사항 — 구분선 없이 파이프 행 2줄 이상이면
    // 표로 취급 (줄=행, |=열, 첫 행=헤더. 에디터 mdTable.ts와 동일 규칙)
    for (var i = 0; i < lines.length - 1; i++) {
      if (!isPipe(lines[i]) || isSep(lines[i])) continue;
      if (!isPipe(lines[i + 1])) continue;
      var headers = cells(lines[i]);
      if (headers.length < 2) continue;
      var rows = [], j = i + 1;
      // GFM 열 정렬 — 구분선 셀의 콜론 (:--- 왼쪽 · :---: 가운데 · ---: 오른쪽)
      var aligns = [], ai;
      for (ai = 0; ai < headers.length; ai++) aligns.push(null);
      if (isSep(lines[j])) {
        var sepc = cells(lines[j]);
        for (ai = 0; ai < headers.length; ai++) {
          var sc = sepc[ai] || '';
          var sl = sc.charAt(0) === ':', sr = sc.charAt(sc.length - 1) === ':';
          aligns[ai] = sl && sr ? 'center' : sr ? 'right' : sl ? 'left' : null;
        }
        j++;
      }
      while (j < lines.length && isPipe(lines[j]) && !isSep(lines[j])) {
        var c2 = cells(lines[j]);
        while (c2.length < headers.length) c2.push('');
        rows.push(c2.slice(0, headers.length));
        j++;
      }
      if (!rows.length) continue;
      // before/after — 표 앞·뒤 텍스트 (원문 위치 렌더용, 에디터와 동일)
      return {
        headers: headers, rows: rows, aligns: aligns,
        before: lines.slice(0, i).join('\n').replace(/\s+$/, ''),
        after: lines.slice(j).join('\n').replace(/^\s+|\s+$/g, '')
      };
    }
    return null;
  }
  // 글 속 표 전부 — 원문 순서 (에디터 mdTable.parseMdTables 와 동일, 2026-09-22:
  // 두 번째 표가 파이프 원문으로 보이던 문제). 각 표의 before = 앞 표 뒤부터.
  function parseMdTables(text) {
    var out = [], rest = String(text || ''), t;
    while (out.length < 200 && (t = parseMdTable(rest))) { out.push(t); rest = t.after; }
    return out;
  }
  // lines[i] 에서 시작하는 표 — 아니면 null (에디터 mdTable.parseTableAt 동일)
  function parseTableAt(lines, i) {
    function trimS(s) { return s.replace(/^\s+|\s+$/g, ''); }
    function isPipe(s) { s = trimS(s); return s.length > 1 && s.indexOf('|') >= 0; }
    function isSep(s) {
      if (!isPipe(s)) return false;
      var c = splitPipeCells(s), i2;
      if (!c.length) return false;
      for (i2 = 0; i2 < c.length; i2++) { if (!/^:?-{2,}:?$/.test(c[i2])) return false; }
      return true;
    }
    if (i >= lines.length - 1) return null;
    if (!isPipe(lines[i]) || isSep(lines[i]) || !isPipe(lines[i + 1])) return null;
    var headers = splitPipeCells(lines[i]);
    if (headers.length < 2) return null;
    var rows = [], j = i + 1, aligns = [], ai;
    for (ai = 0; ai < headers.length; ai++) aligns.push(null);
    if (isSep(lines[j])) {
      var sepc = splitPipeCells(lines[j]);
      for (ai = 0; ai < headers.length; ai++) {
        var sc = sepc[ai] || '';
        var sl = sc.charAt(0) === ':', sr = sc.charAt(sc.length - 1) === ':';
        aligns[ai] = sl && sr ? 'center' : sr ? 'right' : sl ? 'left' : null;
      }
      j++;
    }
    while (j < lines.length && isPipe(lines[j]) && !isSep(lines[j])) {
      var c2 = splitPipeCells(lines[j]);
      while (c2.length < headers.length) c2.push('');
      rows.push(c2.slice(0, headers.length));
      j++;
    }
    if (!rows.length) return null;
    return { k: 't', headers: headers, rows: rows, aligns: aligns, end: j };
  }
  // lines[i] 가 여는 펜스면 그 코드 블록 — 아니면 null (에디터 mdCode.parseCodeAt 동일)
  function parseCodeAt(lines, i) {
    if (!isFenceLine(lines[i])) return null;
    var code = [], j = i + 1;
    while (j < lines.length && !isFenceLine(lines[j])) { code.push(lines[j]); j++; }
    if (!code.join('').replace(/\s/g, '')) return null;
    var lang = lines[i].replace(/^\s+/, '').slice(3).replace(/^\s+|\s+$/g, '');
    return { k: 'c', code: code, lang: lang || undefined, end: j < lines.length ? j + 1 : lines.length };
  }
  // Mermaid·HTML 코드 블록 — 내보낼 때 앱이 그려 둔 결과 (2026-10-28, codeRender.ts 와 같은 열쇠·크기).
  // 없으면(그리지 못했으면) 예전처럼 코드 패널이다.
  var CODE_RENDERS = DATA.codeRenders || {};
  function renderKindOf(lang) {
    var l = String(lang || '').replace(/^\s+|\s+$/g, '').toLowerCase();
    if (l === 'mermaid' || l === 'mmd') return 'mermaid';
    if (l === 'html' || l === 'htm') return 'html';
    return null;
  }
  function codeRenderFor(b) {
    var kind = renderKindOf(b.lang);
    if (!kind) return null;
    var s = kind + '\n' + b.code.join('\n');
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    var r = CODE_RENDERS[h.toString(16) + '-' + s.length.toString(36)];
    return r && r.kind === kind ? r : null;
  }
  // 노드 본문의 표·코드 블록 전부 — 원문 순서, 각 블록의 beforeLines = 앞 일반 글의
  // 누적 줄 수 (에디터 nodeBlocks.splitNodeParts/layoutNodeBlocks 와 같은 규칙,
  // 2026-09-22: 두 번째 표·코드 블록이 원문 그대로 보이던 문제)
  function splitNodeBlocks(text) {
    var lines = String(text || '').split('\n');
    var blocks = [], buf = [], count = 0, first = true, i = 0;
    function flush() {
      if (!buf.length) return;
      var joined = buf.join('\n'); buf = [];
      var body = first ? joined.replace(/\s+$/, '') : joined.replace(/^\s+|\s+$/g, '');
      first = false;
      if (body) count += body.split('\n').length;
    }
    while (i < lines.length) {
      var b = null;
      if (isFenceLine(lines[i])) {
        b = parseCodeAt(lines, i);
        if (!b) {
          // 빈 펜스 — 여닫는 줄을 글로 두고 닫는 펜스 뒤부터 (에디터 동일)
          var j2 = i + 1;
          while (j2 < lines.length && !isFenceLine(lines[j2])) j2++;
          var end2 = Math.min(lines.length, j2 + 1);
          for (var k2 = i; k2 < end2; k2++) buf.push(lines[k2]);
          i = end2; continue;
        }
      }
      if (!b) b = parseTableAt(lines, i);
      if (b) { flush(); first = false; b.beforeLines = count; blocks.push(b); i = b.end; continue; }
      buf.push(lines[i]); i++;
    }
    return blocks;
  }
  // 코드 블록 전부 (아웃라인 행이 코드 사이 글을 순서대로 그릴 때)
  function parseMdCodes(text) {
    var out = [], rest = String(text || ''), c;
    while (out.length < 200 && (c = parseMdCode(rest))) { out.push(c); rest = c.after; }
    return out;
  }

  // 노드 속 코드 펜스(백틱x3) 파서 — 에디터 mdCode.ts와 동일 규칙 (P1).
  // 백틱 문자는 템플릿 문자열 안이라 charCode(96)로 검사한다.
  function isFenceLine(s) {
    var t2 = s.replace(/^\s+/, '');
    return t2.charCodeAt(0) === 96 && t2.charCodeAt(1) === 96 && t2.charCodeAt(2) === 96;
  }
  function parseMdCode(text) {
    var lines = String(text || '').split('\n');
    for (var i = 0; i < lines.length; i++) {
      if (!isFenceLine(lines[i])) continue;
      var code = [], j = i + 1;
      while (j < lines.length && !isFenceLine(lines[j])) { code.push(lines[j]); j++; }
      if (!code.join('').replace(/\s/g, '')) return null;
      var lang = lines[i].replace(/^\s+/, '').slice(3).replace(/^\s+|\s+$/g, '');
      // before = 펜스 앞 일반 텍스트 (에디터 mdCode.ts와 동일 trimEnd) —
      // 코드 패널을 원문 순서(앞 텍스트 위 / 뒤 텍스트 아래)에 놓기 위함
      var before = lines.slice(0, i).join('\n').replace(/\s+$/, '');
      // after = 닫는 펜스 뒤 일반 텍스트 (아웃라인 행이 원문 순서대로 그린다)
      var after = j < lines.length ? lines.slice(j + 1).join('\n').replace(/^\s+|\s+$/g, '') : '';
      return { code: code, lang: lang || undefined, before: before, after: after };
    }
    return null;
  }

  // 한 줄 요약(검색 결과·아웃라인 행) — 블록 마커 원문 대신 접어 표시:
  // 코드 펜스 → "⧉코드" · 파이프 표 → "⊞표" · - [x] → ☑/☐ (에디터
  // flattenNodeText와 동일 규칙 — 리치 노드 P4)
  function flattenText(text) {
    var lines = String(text || '').split('\n');
    var out = [], inFence = false, codeChip = false, tableChip = false;
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      if (isFenceLine(ln)) {
        if (!inFence && !codeChip) { out.push(MML.chipCode); codeChip = true; }
        inFence = !inFence;
        continue;
      }
      if (inFence) continue;
      var t2 = ln.replace(/^\s+|\s+$/g, '');
      if (t2.length > 1 && t2.indexOf('|') >= 0 && t2.split('|').length >= 2) {
        if (!/^(?=[^-]*-)[\s|:\-]+$/.test(t2) && !tableChip) { out.push(MML.chipTable); tableChip = true; }
        continue;
      }
      var m3 = /^[ \t]*[-*+][ \t]+\[([ xX])\][ \t]?(.*)$/.exec(ln);
      if (m3) { out.push((m3[1] === ' ' ? '☐ ' : '☑ ') + m3[2]); continue; }
      if (t2) out.push(t2);
    }
    return out.join(' ');
  }

  // 인라인 강조 파서 — 에디터 inlineMarks.ts와 동일 (마커 토글, 짝이
  // 없는 마커는 글자 그대로). t=텍스트, b/i/s/u/h=굵게/기울임/취소선/밑줄/형광
  // 마커 위치 idx 의 종류와 길이 — 없으면 null (상태와 무관)
  function markAtPos(line, idx) {
    var two = line.substr(idx, 2);
    if (two === '**') return { k: 'b', n: 2 };
    if (two === '~~') return { k: 's', n: 2 };
    if (two === '==') return { k: 'h', n: 2 };
    if (two === '__') return { k: 'u', n: 2 };
    if (line.charAt(idx) === '*') return { k: 'i', n: 1 };
    if (line.charCodeAt(idx) === 96) return { k: 'c', n: 1 }; // 96 = backtick
    return null;
  }
  // 짝이 없는 마커의 시작 위치 — 종류별 (이월 상태 + 이 줄 마커 수 + 뒷부분 마커 수)가
  // 홀수면 마지막 마커 하나가 닫는 짝이 없다. 에디터 inlineMarks.ts 와 동일 규칙.
  function lonePositions(line, init, rest) {
    var mine = { b: [], i: [], s: [], u: [], h: [], c: [] }, out = {}, k, idx, m;
    for (idx = 0; idx < line.length;) { m = markAtPos(line, idx); if (m) { mine[m.k].push(idx); idx += m.n; } else idx += 1; }
    var cnt = { b: 0, i: 0, s: 0, u: 0, h: 0, c: 0 };
    rest = rest || '';
    for (idx = 0; idx < rest.length;) { m = markAtPos(rest, idx); if (m) { cnt[m.k] += 1; idx += m.n; } else idx += 1; }
    for (k in mine) {
      if (!mine[k].length || cnt[k] > 0) continue;
      if (((init && init[k] ? 1 : 0) + mine[k].length) % 2 === 1) out[mine[k][mine[k].length - 1]] = true;
    }
    return out;
  }
  // init 상태에서 시작해 파싱하고 줄 끝 상태를 함께 반환 — 마커 구간이
  // 자동 줄바꿈 경계에 걸치면 다음 줄로 상태를 이월한다 (에디터와 동일)
  // 글자색 <span style="color:#DC2626">글</span> (2026-12-28, 에디터 inlineMarks.ts 와 같은 규칙) —
  // 정규식 없이 문자열로만 읽는다(이 스크립트는 문자열로 실려 나가 백슬래시가 어긋난다). 닫는 태그가 없으면 글자 그대로.
  function spanOpenAtPos(line, idx, rest) {
    if (line.charCodeAt(idx) !== 60) return null;
    var s0 = line.substr(idx, 80);
    if (s0.substr(0, 5).toLowerCase() !== '<span') return null;
    var gt = s0.indexOf('>');
    if (gt < 0) return null;
    var tag = s0.substr(0, gt + 1).toLowerCase().split(' ').join('');
    var pre = '<spanstyle="color:#';
    if (tag.indexOf(pre) !== 0) return null;
    var tail = tag.substr(pre.length), hex = '', k = 0;
    while (k < tail.length && '0123456789abcdef'.indexOf(tail.charAt(k)) >= 0) { hex += tail.charAt(k); k++; }
    if (hex.length !== 3 && hex.length !== 6) return null;
    var end = tail.substr(k);
    if (end !== '">' && end !== ';">') return null;
    var after = idx + gt + 1;
    if (line.indexOf('</span>', after) < 0 && String(rest || '').indexOf('</span>') < 0) return null;
    return { n: gt + 1, col: '#' + hex };
  }
  function parseInlineSegsState(line, init, rest) {
    var lone = lonePositions(line, init, rest);
    var segs = [], buf = '';
    var b = init ? !!init.b : false, it = init ? !!init.i : false,
      st2 = init ? !!init.s : false, u = init ? !!init.u : false,
      h = init ? !!init.h : false, c = init ? !!init.c : false,
      col = init && init.col ? init.col : '';
    function push() { if (buf) { var sg0 = { t: buf, b: b, i: it, s: st2, u: u, h: h, c: c }; if (col) sg0.col = col; segs.push(sg0); buf = ''; } }
    var idx = 0;
    while (idx < line.length) {
      var spn = spanOpenAtPos(line, idx, rest);
      if (spn) { push(); col = spn.col; idx += spn.n; continue; }
      if (col && line.substr(idx, 7) === '</span>') { push(); col = ''; idx += 7; continue; }
      var mk = markAtPos(line, idx);
      if (mk && lone[idx]) { buf += line.substr(idx, mk.n); idx += mk.n; continue; } // 짝 없음 → 글자
      if (mk) {
        push();
        if (mk.k === 'b') b = !b; else if (mk.k === 's') st2 = !st2; else if (mk.k === 'h') h = !h;
        else if (mk.k === 'u') u = !u; else if (mk.k === 'i') it = !it; else c = !c;
        idx += mk.n;
        continue;
      }
      buf += line.charAt(idx);
      idx += 1;
    }
    push();
    if (!segs.length) segs.push({ t: '' });
    var endSt = { b: b, i: it, s: st2, u: u, h: h, c: c };
    if (col) endSt.col = col;
    return { segs: segs, end: endSt };
  }
  // 인라인 코드 렌더 색 — 에디터 inlineMarks.ts CODE_* 와 동일 (테마 무관 고정)
  var CODE_BG = '#ECEFF3', CODE_TEXT = '#334155';
  var CODE_FONT = "ui-monospace, 'Cascadia Mono', 'Consolas', 'D2Coding', monospace";
  // 코드 격자 (utils/monoGrid 와 같은 규칙) — 글자마다 x 를 지정해
  // 폰트 폴백과 무관하게 칸을 맞춘다. 한글·한자·가나·전각기호 = 2칸.
  var WIDE_RE = /[\u1100-\u115F\u2E80-\u303E\u3041-\u33FF\u3400-\u4DBF\u4E00-\u9FFF\uA000-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6]/;
  var CELL_RATIO = 0.6;
  function cellsOf(str) {
    var n = 0;
    for (var i = 0; i < str.length; i++) n += WIDE_RE.test(str[i]) ? 2 : 1;
    return n;
  }
  function gridXAttr(str, fs, x0) {
    var cw = fs * CELL_RATIO, col = 0, out = [];
    for (var i = 0; i < str.length; i++) {
      out.push(Math.round((x0 + col * cw) * 100) / 100);
      col += WIDE_RE.test(str[i]) ? 2 : 1;
    }
    return out.join(' ');
  }
  function parseInlineSegs(line) { return parseInlineSegsState(line).segs; }

  // ── 표 셀 전용 도우미 (2026-09-12) ────────────────────────────────
  //
  // 표는 **박스 폭을 에디터가 정하고 격자는 뷰어가 그린다.** 그래서 둘이
  // 같은 규칙으로 재지 않으면 표가 노드 밖으로 삐져나온다 (실제로 그랬다).
  //
  //   · 에디터: measureTextApprox(stripInlineMarks(셀), cellFs) + 패딩
  //   · 뷰어(예전): measureText(셀 원문, cellFs) + 패딩
  //
  // 어긋난 곳이 둘이었다. ⑴ 백틱·별표 같은 **마커 문자까지 세었고**
  // ⑵ 위의 measureText 는 노드 본문용 근사라 **숫자·대문자 계수가 다르다**
  // (0.56 단일 vs 0.62·0.72). 코드 표시(백틱)가 많은 표에서 특히 크게
  // 벌어진다.
  //
  // measureText 자체를 바꾸지는 않는다 — 노드 본문 폭 계산이 함께 흔들린다.
  // 표 셀에만 에디터와 같은 공식을 쓴다.
  // ★ 정규식에 유니코드 이스케이프를 쓰지 않는다 — 이 스크립트는 문자열로
  // 실려 나가서 백슬래시가 한 겹 더 남는다. 실제로 그렇게 어긋나 한글이
  // CJK 로 안 잡혔고 열이 45%쯤 좁아졌다(실측). 코드포인트로 직접 본다.
  // 범위는 에디터 mdTable.CJK_RE 와 같다 (U+3000~U+9FFF · U+AC00~U+D7AF).
  function isCjkCell(ch) {
    var c = ch.charCodeAt(0);
    return (c >= 0x3000 && c <= 0x9FFF) || (c >= 0xAC00 && c <= 0xD7AF);
  }
  function cellApproxW(s2, fontSize) {
    var w = 0, arr = Array.from(String(s2 || ''));
    for (var i = 0; i < arr.length; i++) {
      var ch = arr[i];
      if (isCjkCell(ch)) w += fontSize;
      else if (ch === ' ') w += fontSize * 0.34;
      else if (ch >= '0' && ch <= '9') w += fontSize * 0.62;
      else if (ch >= 'A' && ch <= 'Z') w += fontSize * 0.72;
      else w += fontSize * 0.55;
    }
    return w;
  }
  // 마커 문자를 뺀 **보이는 글자**만 남긴다 (에디터 stripInlineMarks 와 같은 뜻)
  function stripCellMarks(s2) {
    var segs = parseInlineSegs(String(s2 || '')), out = '', i;
    for (i = 0; i < segs.length; i++) out += segs[i].t;
    return out;
  }

  // ── 셀 안 줄바꿈 = '<br>' (2026-10-15) ───────────────────────────────
  //
  // GFM 표는 **줄 하나가 곧 행 하나**라 셀 안에 진짜 줄바꿈을 넣을 길이
  // 없다. 그래서 '<br>' 을 쓴다(GitHub 이 안내하는 방법) — 에디터
  // mdTable.ts 의 cellLines/rowHs 와 **같은 규칙**으로 재고 그린다.
  // 어긋나면 표가 노드 박스를 넘친다 (폭·높이를 에디터가 정한다).
  var CELL_BR_RE = /<br\s*\/?>/gi;
  function cellLines2(s2) {
    var arr = String(s2 || '').split(CELL_BR_RE), out = [], i;
    for (i = 0; i < arr.length; i++) out.push(arr[i].trim());
    return out;
  }
  /* 셀의 **가장 긴 줄** 폭 — 한 줄로 이은 폭으로 재면 줄바꿈한 보람이 없다 */
  function cellWidestW(s2, fontSize) {
    var lns = cellLines2(s2), m = 0, i;
    for (i = 0; i < lns.length; i++) m = Math.max(m, cellApproxW(stripCellMarks(lns[i]), fontSize));
    return m;
  }
  /* 행 높이 = 그 행에서 줄이 가장 많은 셀 기준 (한 줄이면 예전 cellFs+10) */
  function rowHOf2(cells, lineH) {
    var n = 1, i;
    for (i = 0; i < cells.length; i++) n = Math.max(n, cellLines2(cells[i]).length);
    return n * lineH + 6;
  }
  /* r 번째 행(0 = 머리글)의 위쪽 오프셋 */
  function rowTop2(rowHs, r) {
    var y = 0, i;
    for (i = 0; i < r && i < rowHs.length; i++) y += rowHs[i];
    return y;
  }
  /* 셀 안 k 번째 줄의 글자 기준선 — 행 안에서 세로 가운데 (에디터 cellLineY) */
  function cellLineY2(lineH, fontSize, rowHeight, lineCount, k) {
    return (rowHeight - lineCount * lineH) / 2 + k * lineH + lineH / 2 + fontSize * 0.34;
  }
  /* 셀 한 칸을 DOM 에 — 줄바꿈마다 <br> 요소 (withMarks = 인라인 서식까지) */
  function appendCellLines(cell, text, withMarks) {
    var lns = cellLines2(text), i;
    for (i = 0; i < lns.length; i++) {
      if (i > 0) cell.appendChild(document.createElement('br'));
      if (withMarks) cell.appendChild(inlineSpansEl(lns[i]));
      else cell.appendChild(document.createTextNode(lns[i]));
    }
  }

  // ---- measure pass (bottom-up, per-layout block model) ----------------------
  // Sets on each node: _w/_h (box), _boxH (box + tag reserve), _lines/_fs/
  // _lineH, _open, _eff (effective layout for ITS children), _bw/_bh (block),
  // _nx/_ny (node CENTER offset within the block).
  function sum(kids, f) { var s = 0; for (var i = 0; i < kids.length; i++) s += f(kids[i]); return s; }
  function maxOf(kids, f) { var s = 0; for (var i = 0; i < kids.length; i++) s = Math.max(s, f(kids[i])); return s; }

  // 노트 종류(문단/코드/표/체크) — 종류별로 개별 마커를 그린다.
  // 에디터의 NOTE_KIND_META(nodeContent.ts)와 동일한 규격.
  var NOTE_STYLE = {
    'note-paragraph': { color: '#64748B', letter: 'T', label: MML.noteParagraph, type: 'paragraph' },
    'note-code':      { color: '#B45309', letter: 'C', label: MML.noteCode, type: 'code_block' },
    'note-table':     { color: '#1D4ED8', letter: '',  label: MML.noteTable, type: 'table' },
    'note-check':     { color: '#15803D', letter: '',  label: MML.noteChecklist, type: 'checklist' }
  };
  var NOTE_KIND_ORDER = ['note-paragraph', 'note-code', 'note-table', 'note-check'];
  function noteType(b) {
    return b.type === 'warning' || b.type === 'tip' ? 'paragraph' : b.type;
  }
  function notesOf(node, type) {
    var out = [], i, list = node.notes || [];
    for (i = 0; i < list.length; i++) { if (noteType(list[i]) === type) out.push(list[i]); }
    return out;
  }

  // 마커 옆 선택 팝업 — 에디터 ChooserPopover와 동일 규격 (2026-08-02
  // 파리티 수정: 링크·첨부·미디어 복수 항목은 우상단 상세 패널이 아니라
  // 클릭한 마커 **옆**에 목록을 띄우고, 호버 항목을 강조한다).
  var chooser = null;
  function closeChooser() {
    if (chooser) { chooser.parentNode.removeChild(chooser); chooser = null; }
  }
  document.addEventListener('pointerdown', function (e) {
    if (chooser && !chooser.contains(e.target)) closeChooser();
  }, true);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeChooser();
  });
  // 줌/팬으로 마커가 움직이면 고정 위치 팝업이 어긋난다 — 닫는다.
  document.addEventListener('wheel', function () { closeChooser(); }, true);
  // rows: [{ icon, label, title, act }] — act 없는 행은 비활성(파일 없음).
  function openChooser(markerEl, rows) {
    closeChooser();
    var box = document.createElement('div');
    box.id = 'mm-chooser';
    for (var i = 0; i < rows.length; i++) {
      (function (rowDef) {
        var b = document.createElement('button');
        b.className = 'mm-chooser-item' + (rowDef.act ? '' : ' off');
        b.textContent = rowDef.icon + ' ' + rowDef.label;
        b.setAttribute('title', rowDef.title || rowDef.label);
        if (rowDef.act) {
          b.addEventListener('click', function (ev) {
            ev.stopPropagation();
            rowDef.act();
            closeChooser();
          });
        }
        box.appendChild(b);
      })(rows[i]);
    }
    document.body.appendChild(box);
    // 마커 오른쪽 옆, 세로는 마커 중심 정렬 (화면 밖으로 나가면 안쪽으로)
    var r = markerEl.getBoundingClientRect();
    var bw = box.offsetWidth, bh = box.offsetHeight;
    var left = r.right + 10;
    if (left + bw > window.innerWidth - 8) left = Math.max(8, r.left - 10 - bw);
    var top = r.top + r.height / 2 - bh / 2;
    top = Math.max(8, Math.min(top, window.innerHeight - bh - 8));
    box.style.left = left + 'px';
    box.style.top = top + 'px';
    chooser = box;
  }
  // 첨부 열기 — 상세 패널의 attachmentRow와 동일 정책: 새 탭에서 열고,
  // 패키지에 내장된 파일(external 아님)은 download 속성으로 저장 유도.
  function openAttachmentHref(att) {
    if (!att.href) return null;
    return function () {
      var a = document.createElement('a');
      a.href = att.href;
      a.target = '_blank';
      a.rel = 'noopener';
      if (!att.external) a.setAttribute('download', att.name);
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    };
  }

  // 인디케이터 개수 — 노드 박스 안(텍스트 뒤)에 그려지므로 폭 계산에
  // 포함해 모든 마커가 박스 안에 들어가게 한다. 노트는 종류 수만큼.
  function markerCount(node) {
    var n = 0, hasFile = false, hasMedia = false, i;
    if (node.links && node.links.length) n++;
    if (node.notes && node.notes.length) {
      var seen = {};
      for (i = 0; i < node.notes.length; i++) {
        var tp = noteType(node.notes[i]);
        if (!seen[tp]) { seen[tp] = 1; n++; }
      }
    }
    if (node.attachments) {
      for (i = 0; i < node.attachments.length; i++) {
        if (node.attachments[i].kind === 'audio' || node.attachments[i].kind === 'video') hasMedia = true;
        else hasFile = true;
      }
    }
    if (hasFile) n++;
    if (hasMedia) n++;
    return n;
  }

  function measure(node, depth, inheritedEff, parentEff, parentRole, subtree) {
    var eff = effectiveLayout(node, inheritedEff);
    node._eff = eff;
    subtree = subtree || (depth > 0 && eff !== parentEff);

    // 시간배치에서 이 노드가 맡은 자리 (에디터 _timelineRole 과 같은 뜻).
    //   'axis'  = 시간축 위에 놓인 노드 (축 시작점 바로 아래 단계)
    //   'stack' = 그 아래로 세로로 쌓이는 노드
    // **깊이로 판정하지 않는다** — 시간배치를 서브트리에 걸면 축 노드의
    // 깊이가 1 이 아니다 (2026-08-07 에디터와 같은 수정).
    node._tlRole = null;
    if (parentEff === 'timeline' || parentEff === 'timeline-center') {
      node._tlRole = parentRole ? 'stack' : 'axis';
    }

    var fontSize = depth === 0 ? 17 : depth === 1 ? 13.5 : 12.5;
    var wrapped = wrapText(node.text, fontSize, depth === 0 ? 240 : 220);
    var lineH = fontSize * 1.35;
    var iconW = node.icon ? fontSize + 6 : 0;
    var mfs = fontSize + 1;
    var marks = markerCount(node);
    var marksW = marks ? marks * (mfs + 3) + 5 : 0; // 마커 영역(텍스트 뒤)
    node._marksW = marksW;
    // 도형 없음 — 박스를 글자에 딱 맞춘다 (에디터 sizeNodeForText 와 같은 0/3 여백, 최소 폭 24)
    var tight0 = (node.style || {}).shapeType === 'none';
    var w = tight0
      ? Math.max(24, wrapped.w + iconW + marksW)
      : Math.max(depth === 0 ? 120 : 90, wrapped.w + iconW + marksW) + PAD_X * 2;
    var h = wrapped.lines.length * lineH + (tight0 ? 6 : PAD_Y * 2);
    // 사진 높이 (폴백 측정 모드 — 에디터 좌표가 없을 때만 쓰인다)
    var mInner = Math.max(40, w - PAD_X * 2);
    if (node.images && node.images.length) {
      for (var mi2 = 0; mi2 < node.images.length; mi2++) {
        var mim = node.images[mi2];
        h += Math.round(mim.h * Math.min(1, mInner / Math.max(1, mim.w))) + 6;
      }
    } else if (node.image && node.image.src) {
      h += Math.round(node.image.h * Math.min(1, mInner / Math.max(1, node.image.w))) + 6;
    }
    if ((node.style || {}).shapeType === 'cylinder') h += 18; // 원통 뚜껑 (에디터와 같은 값)
    var tagsH = (node.tags && node.tags.length) ? tagRows(node.tags, w) * (TAG_H + 4) + 3 : 0;

    node._fs = fontSize; node._lines = wrapped.lines; node._lineH = lineH;
    node._manualStarts = wrapped.starts;
    node._w = w; node._h = h; node._boxH = h + tagsH;
    node._open = !node.collapsed;

    var kids = node.children || [];
    for (var i = 0; i < kids.length; i++) measure(kids[i], depth + 1, eff, eff, node._tlRole, subtree);
    layoutBlock(node, depth, parentEff, subtree);
  }

  // 블록(서브트리 묶음) 크기·자기 위치 계산 — 크기(_w/_h/_boxH)·_eff·
  // _open이 준비된 노드에 대해 동작한다. measure()(자체 측정)와
  // reflowFixed()(에디터 좌표 크기 유지 + 접기 재배치)가 공유한다.
  // The editor uses different row spacing inside subtree overrides.
  function layoutBlock(node, depth, parentEff, subtree) {
    node._tableCell = parentEff === 'table';
    if (node._tableCell) return; // the title lays out its entire visible body at once
    measureBlock(node, depth, parentEff, subtree);
    // Left outlines and process rows on the upper half of a timeline
    // grow above the anchor. Keep the direction even while folded.
    node._upward = node.pos && node.pos.mirroredUp &&
      (node._eff === 'tree-left' || node._eff === 'process-tree-left');
    if (node._upward) node._ny += node._bh - node._boxH;
    node._turn = null;
    node._hasTurn = node._open && (node.children || []).some(function (k) { return k._hasTurn; });
    if (!parentEff || !(node.children || []).length) return;
    var eff = node._eff;
    var lateral = parentEff.indexOf('radial-') === 0 || parentEff.indexOf('hierarchy-') === 0;
    var incomingLeft = parentEff === 'radial-left' || parentEff === 'hierarchy-left' ||
      (parentEff === 'radial-bidirectional' && node.side === 'left');
    var backX = lateral && (incomingLeft
      ? eff === 'radial-right' || eff === 'hierarchy-right'
      : eff === 'radial-left' || eff === 'hierarchy-left');
    var backY = (parentEff === 'tree-up' && (eff === 'tree-down' || eff.indexOf('process-tree-') === 0)) ||
      (eff === 'tree-up' && (parentEff === 'tree-down' || parentEff.indexOf('process-tree-') === 0));
    if (!backX && !backY) return;
    // The parent positions just the anchor. Fitting the entire reversed
    // block between the parent and anchor would lengthen the incoming edge
    // and put the grandchildren directly in its path.
    node._hasTurn = true;
    node._turn = { horizontal: backX, nx: node._nx, ny: node._ny, w: node._bw };
    node._bw = node._w; node._bh = node._boxH;
    node._nx = node._w / 2; node._ny = node._h / 2;
  }
  // Share the editor's pure row-span algorithm, not the merged heights from
  // the initial view: closing a tall group must let the whole row shrink.
  var layoutTableBody = (${layoutTableBody.toString()});
  function measureTableBlock(title, kids) {
    var nodes = new Map();
    function item(n) {
      nodes.set(n.id, n);
      var size = n.pos && n.pos.cellSize;
      return { id: n.id, w: size ? size.w : n._w, h: size ? size.h : n._boxH,
        children: n._open && n.children ? n.children.map(item) : [] };
    }
    var body = layoutTableBody(kids.map(item));
    var top = title._boxH + 16;
    title._bw = Math.max(title._w, body.w);
    title._bh = top + body.h;
    body.cells.forEach(function (cell) {
      var n = nodes.get(cell.id);
      n._nx = cell.x; n._ny = top + cell.y;
      n._w = cell.w; n._h = n._boxH = cell.h;
    });
  }
  function measureBlock(node, depth, parentEff, subtree) {
    var override = depth > 0 && parentEff !== node._eff;
    var w = node._w, h = node._h, eff = node._eff;
    var kids = node.children || [];
    var outline = eff === 'tree-right' || eff === 'tree-left';
    var process = eff === 'process-tree-right' || eff === 'process-tree-left';
    var hierarchy = eff === 'hierarchy-right' || eff === 'hierarchy-left';
    var left = eff === 'tree-left' || eff === 'process-tree-left' ||
      eff === 'hierarchy-left' || eff === 'radial-left' ||
      (eff === 'radial-bidirectional' && depth > 0 && node.side === 'left');
    node._leftward = left;
    node._bw = w; node._bh = node._boxH;
    node._nx = w / 2; node._ny = h / 2;
    if (!node._open || !kids.length) {
      if (kids.length) {
        // Reserve the collapsed count chip on the outgoing side.
        if (outline || process || eff === 'tree-down' || eff === 'table') node._bh += 26;
        else if (eff === 'tree-up') { node._bh += 26; node._ny += 26; }
        else { node._bw += 28; if (left) node._nx += 28; }
      }
      return;
    }

    if (eff === 'table') {
      measureTableBlock(node, kids);
      return;
    }
    // Keep gaps in sync with the editor's Tree, Process, Hierarchy and Radial
    // strategies. Measure complete child blocks, not just their anchor boxes:
    // an override may extend in a different direction than its parent.
    if (process || eff === 'tree-down' || eff === 'tree-up') {
      node._gapX = process ? 28 : depth ? 24 : 38;
      node._gapY = process ? (depth ? 48 : 56) : subtree ? 56 : (depth ? 70 : 86);
      node._rowW = sum(kids, blockWidth) + (kids.length - 1) * node._gapX;
      node._bw = Math.max(w, node._rowW + (process ? PROC_INDENT : 0));
      if (eff === 'tree-up') {
        // Tags stay below the box even when the row is above its parent.
        node._rowBottom = maxOf(kids, function (k) { return k._ny + k._h / 2; });
        var overhang = maxOf(kids, function (k) { return k._bh - k._ny - k._h / 2; });
        node._bh += node._gapY + node._rowBottom + overhang;
        node._ny += node._bh - node._boxH;
      } else node._bh += node._gapY + maxOf(kids, blockHeight);
      node._nx = process ? (left ? node._bw - w / 2 : w / 2) : node._bw / 2;
      return;
    }
    if (outline) {
      node._gapY = !depth || override ? 18 : 8;
      node._top = override ? 26 : depth ? 8 : 28;
      node._bw = Math.max(w, OUT_INDENT + maxOf(kids, blockWidth));
      node._bh += node._top + columnHeight(kids, node._gapY);
      if (left) node._nx = node._bw - w / 2;
      return;
    }

    node._gapX = hierarchy ? 44 : depth ? 42 : 90;
    node._gapY = hierarchy ? 12 : !depth || override ? 16 : 10;
    var L = left ? kids : [], R = left ? [] : kids;
    if (eff === 'radial-bidirectional' && depth === 0) {
      L = []; R = [];
      for (var j = 0; j < kids.length; j++) (kids[j].side === 'left' ? L : R).push(kids[j]);
    }
    node._left = L; node._right = R;
    var leftPart = L.length ? maxOf(L, blockWidth) + node._gapX : 0;
    node._bw = leftPart + w + (R.length ? node._gapX + maxOf(R, blockWidth) : 0);
    node._nx = leftPart + w / 2;
    var colH = Math.max(columnHeight(L, node._gapY), columnHeight(R, node._gapY));
    if (hierarchy) {
      // Align first-child centerlines even if the parent is taller.
      node._ny = Math.max(h / 2, kids[0]._ny);
      node._bh = node._ny + Math.max(node._boxH - h / 2, colH - kids[0]._ny);
    } else {
      node._ny = Math.max(h / 2, colH / 2);
      node._bh = node._ny + Math.max(node._boxH - h / 2, colH / 2);
    }
  }
  function blockWidth(n) { return n._bw; }
  function blockHeight(n) { return n._bh; }
  function columnHeight(kids, gap) {
    return sum(kids, blockHeight) + Math.max(0, kids.length - 1) * gap;
  }

  // ---- arrange pass (top-down): block origin → absolute node centers --------
  function arrange(node, bx, by) {
    node._cx = bx + node._nx; node._cy = by + node._ny;
    if (node._turn) {
      // Restore the local block origin without moving the incoming anchor.
      bx = node._cx - node._turn.nx; by = node._cy - node._turn.ny;
    }
    var kids = node.children || [];
    if (!node._open || kids.length === 0) return;
    var eff = node._eff, left = node._leftward, cy, cx, j, k;
    if (eff === 'table') {
      // All columns are relative to the same title, even for deep descendants.
      for (j = 0; j < kids.length; j++) arrange(kids[j], bx, by);
    } else if (eff === 'tree-right' || eff === 'tree-left') {
      cy = by + (node._upward ? node._bh - node._boxH - node._top : node._boxH + node._top);
      for (j = 0; j < kids.length; j++) {
        k = kids[j];
        arrange(k, bx + (left ? node._bw - OUT_INDENT - k._bw : OUT_INDENT), node._upward ? cy - k._bh : cy);
        cy += (node._upward ? -1 : 1) * (k._bh + node._gapY);
      }
    } else if (eff === 'tree-down' || eff === 'tree-up' ||
               eff === 'process-tree-right' || eff === 'process-tree-left') {
      var centered = eff === 'tree-down' || eff === 'tree-up';
      var rowBlockW = node._turn ? node._turn.w : node._bw;
      cx = bx + (centered ? (rowBlockW - node._rowW) / 2 : left ? rowBlockW - PROC_INDENT : PROC_INDENT);
      for (j = 0; j < kids.length; j++) {
        k = kids[j];
        // Upward rows share their bottom edge. Process-left starts with the
        // first child on the right, without reversing saved sibling order.
        cy = by + (eff === 'tree-up' ? node._rowBottom - k._ny - k._h / 2 : node._boxH + node._gapY);
        if (node._upward) cy = by + node._bh - node._boxH - node._gapY - k._bh;
        arrange(k, left ? cx - k._bw : cx, cy);
        cx += (left ? -1 : 1) * (k._bw + node._gapX);
      }
    } else {
      var hierarchy = eff === 'hierarchy-right' || eff === 'hierarchy-left';
      for (var side = 0; side < 2; side++) {
        var col = side ? node._right : node._left;
        if (!col.length) continue;
        cy = node._cy - (hierarchy ? col[0]._ny : columnHeight(col, node._gapY) / 2);
        cx = node._cx + (side ? 1 : -1) * (node._w / 2 + node._gapX);
        for (j = 0; j < col.length; j++) {
          k = col[j];
          arrange(k, side ? cx : cx - k._bw, cy);
          cy += k._bh + node._gapY;
        }
      }
    }
  }

  // ---- edges (style follows the PARENT's effective layout, 08-layout §18) ----
  // '도형 없음' 노드 — 아래 변에 밑줄이 그어지므로 좌우로 잇는 선은 가운데가
  // 아니라 밑줄 높이에 닿는다 (markmap·ThinkWise 방식, 2026-10-23).
  // 에디터 edgePaths.sideLinkY 와 같은 규칙.
  function linkY(n) {
    // 그림만 담은 노드는 밑줄이 없다 — 가운데 (에디터 noShapeNode.hasUnderline, 2026-10-28)
    return (n.style || {}).shapeType === 'none' && !mediaOnly(n) ? n._cy + n._h / 2 : n._cy;
  }
  // 내용이 사진·Mermaid·HTML 뿐인 노드 (에디터 mediaContent.mediaKindsOf 와 같은 판정)
  function mediaOnly(n) {
    if (n.mf) return !n.mx; // 접혀서 글이 종류 이름이어도 그림 노드다 (mx = 글과 섞인 노드는 아님)
    if (n._mo !== undefined) return n._mo;
    var any = !!n.image || !!(n.images && n.images.length);
    var lines = String(n.text || '').split('\n'), i = 0, ok = true;
    while (i < lines.length) {
      if (isFenceLine(lines[i])) {
        var b = parseCodeAt(lines, i);
        if (!b || !renderKindOf(b.lang)) { ok = false; break; }
        any = true; i = b.end; continue;
      }
      if (/\S/.test(lines[i])) { ok = false; break; }
      i++;
    }
    n._mo = ok && any;
    return n._mo;
  }
  // Self-contained editor geometry, including the shape allowlist, width
  // clamp and hex-only colors. No eval or external script in the viewer.
  var branchGeometry = (${branchGeometry.toString()});
  var branchPolyline = (${branchPolyline.toString()});
  var branchPointAt = (${branchPointAt.toString()});
  function branchNode(n, depth) {
    return { x: n._cx, y: n._cy, w: n._w, h: n._h, depth: depth,
      side: n.side, layoutType: n._eff, style: n.style,
      _timelineRole: n._tlRole || undefined, _timelineDir: n.pos && n.pos.timelineDir };
  }
  function drawBranch(p, c, depth) {
    if (p._eff === 'table') return; // grid borders replace only internal edges
    // The axis segments themselves connect the timeline-center topics.
    if (p._eff === 'timeline-center' && c._tlRole === 'axis') return;
    var from = branchNode(p, depth), to = branchNode(c, depth + 1);
    var horizontal = p._eff.indexOf('radial-') === 0 || p._eff.indexOf('hierarchy-') === 0;
    if (horizontal) to.side = c._cx < p._cx ? 'left' : 'right';
    if (c._tlRole === 'stack') to.side = c._cy < p._cy ? 'up' : 'down';
    // Standalone tags are below the box. Keep the downward spine below
    // their row, without changing the node's actual underline anchor.
    if (p.tags && p.tags.length && !horizontal && p._eff !== 'tree-up' &&
        c._tlRole !== 'axis' && to.side !== 'up') from.h += 2 * (TAG_H + 7);
    // 가지에 닿는 연결선(fromBranch/toBranch)용 — 실제로 그린 중심선을 자식 id 로 기억
    BRANCHES[c.id] = drawResolvedBranch(from, to, linkY(p), linkY(c));
  }
  function drawResolvedBranch(from, to, fromSideY, toSideY) {
    var edge = branchGeometry(from, to, from.layoutType, SKIN.edge, fromSideY, toSideY);
    var width = edge.strokeWidth;
    if (from.depth === 0 && edge.stroke !== 'none' && !Number.isFinite((from.style || {}).branchWidth)) {
      width = 2.2; // historical viewer default (editor: 2.3)
    }
    el('path', { d: edge.d, fill: edge.fill, stroke: edge.stroke, 'stroke-width': width,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, world);
    return edge.centerline;
  }

  // ---- render ----------------------------------------------------------------
  function el(name, attrs, parent) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  // Content-marker glyphs, centered at (cx, cy) and scaled to size.
  // link/file are drawn as bold SVG (globe+gold chain / violet clip badge —
  // the editor's IndicatorGlyph.tsx design; emojis render faint on some OSes).
  // note/media keep their vivid emojis. Returns the clickable <g>.
  function drawMarkerGlyph(parent, kind, cx, cy, size) {
    var g2 = el('g', { cursor: 'pointer' }, parent);
    var s = size / 24;

    if (kind === 'link' || kind === 'file') {
      var inner = el('g', {
        transform: 'translate(' + cx + ',' + cy + ') scale(' + s + ') translate(-12,-12)'
      }, g2);
      if (kind === 'link') {
        el('circle', { cx: 10, cy: 9.5, r: 7.2, fill: '#3B82F6', stroke: '#1D4ED8', 'stroke-width': 1.6 }, inner);
        el('ellipse', { cx: 10, cy: 9.5, rx: 3.1, ry: 7.2, fill: 'none', stroke: '#DBEAFE', 'stroke-width': 1.2 }, inner);
        el('line', { x1: 2.8, y1: 9.5, x2: 17.2, y2: 9.5, stroke: '#DBEAFE', 'stroke-width': 1.2 }, inner);
        el('rect', { x: 10.2, y: 14.4, width: 6.6, height: 4.8, rx: 2.4, fill: '#F59E0B', stroke: '#92400E', 'stroke-width': 1.5 }, inner);
        el('rect', { x: 15.2, y: 14.4, width: 6.6, height: 4.8, rx: 2.4, fill: '#FBBF24', stroke: '#92400E', 'stroke-width': 1.5 }, inner);
      } else {
        // 첨부파일 — 에디터 IndicatorGlyph와 동일한 보라 배지 + 흰 클립
        // (맨클립 선만 그리면 다크 모드 노드 배경에서 안 보인다)
        el('rect', { x: 2, y: 2, width: 20, height: 20, rx: 5, fill: '#7C3AED' }, inner);
        var clipG = el('g', {
          transform: 'translate(12,12) scale(0.68) translate(-12,-11.5)'
        }, inner);
        el('path', {
          d: 'M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48',
          fill: 'none', stroke: '#FFFFFF', 'stroke-width': 2.7,
          'stroke-linecap': 'round', 'stroke-linejoin': 'round'
        }, clipG);
      }
      // transparent hit area so clicks land anywhere on the glyph
      el('rect', { x: cx - size / 2, y: cy - size / 2, width: size, height: size, fill: 'transparent' }, g2);
    } else if (NOTE_STYLE[kind]) {
      // 노트 종류별 배지 — 문단 T(회색) / 코드 C(주황) / 표 ⊞(파랑) /
      // 체크 ✓(초록). 에디터 NoteTypeGlyph와 동일한 모양.
      var innerN = el('g', {
        transform: 'translate(' + cx + ',' + cy + ') scale(' + s + ') translate(-12,-12)'
      }, g2);
      el('rect', { x: 2, y: 2, width: 20, height: 20, rx: 5, fill: NOTE_STYLE[kind].color }, innerN);
      if (kind === 'note-table') {
        el('rect', { x: 6, y: 6, width: 12, height: 12, rx: 1, fill: 'none',
          stroke: '#FFFFFF', 'stroke-width': 1.8 }, innerN);
        el('line', { x1: 6, y1: 12, x2: 18, y2: 12, stroke: '#FFFFFF', 'stroke-width': 1.8 }, innerN);
        el('line', { x1: 12, y1: 6, x2: 12, y2: 18, stroke: '#FFFFFF', 'stroke-width': 1.8 }, innerN);
      } else if (kind === 'note-check') {
        el('path', { d: 'M6.5 12.5l3.6 3.6 7.4-8', fill: 'none', stroke: '#FFFFFF',
          'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, innerN);
      } else {
        var lt2 = el('text', { x: 12, y: 17, 'text-anchor': 'middle', 'font-size': 14.5,
          'font-weight': 800, fill: '#FFFFFF', 'font-family': 'Arial, sans-serif' }, innerN);
        lt2.textContent = NOTE_STYLE[kind].letter;
      }
      el('rect', { x: cx - size / 2, y: cy - size / 2, width: size, height: size, fill: 'transparent' }, g2);
    } else {
      var t2 = el('text', { x: cx, y: cy + size * 0.32, 'font-size': size - 2, 'text-anchor': 'middle' }, g2);
      t2.textContent = '▶️';
    }
    return g2;
  }

  // 에디터 계산 좌표(pos)가 있으면 그대로 사용 — 에디터 화면과 동일한
  // 배치를 재현한다. (최초 표시 전용 — 접기를 한 번이라도 조작하면
  // reflowFixed()로 전환해 에디터처럼 간격을 재배치한다)
  function assignFixed(node, depth, inheritedEff, parentEff, parentRole) {
    node._tableCell = parentEff === 'table';
    var eff = effectiveLayout(node, inheritedEff);
    node._eff = eff;
    // 시간배치 역할 — measure() 와 같은 규칙 (2026-08-07)
    node._tlRole = null;
    if (parentEff === 'timeline' || parentEff === 'timeline-center') {
      node._tlRole = parentRole ? 'stack' : 'axis';
    }
    node._cx = node.pos.x; node._cy = node.pos.y;
    node._w = node.pos.w; node._h = node.pos.h;
    node._lines = node.pos.lines; node._lineH = node.pos.lh;
    node._manualStarts = node.pos.ms;
    node._checks = node.pos.ck; // 체크리스트 항목(래핑 줄 범위 — P2)
    node._fs = node.pos.fs;
    node._ff = node.pos.ff; // 맵 설정(레벨별 폰트)의 글꼴
    // 에디터 좌표 모드 — _lines가 Markdown 표를 제외한 텍스트만 담고
    // 있으므로 drawNode가 표를 직접 그린다.
    node._fixed = true;
    node._open = !node.collapsed;
    var kids = node.children || [];
    for (var i = 0; i < kids.length; i++) {
      if (kids[i].pos) assignFixed(kids[i], depth + 1, eff, eff, node._tlRole);
    }
  }

  // 접기 재배치(dynamic) 모드 — 접기/펴기를 한 번이라도 조작하면 켜져,
  // 이후에는 에디터 좌표의 "크기"만 유지한 채 위치를 다시 계산한다
  // (에디터처럼 접으면 간격이 줄고, 펴면 다시 늘어난다).
  var DYN = false;
  // ★ 재배치는 "접힘 상태가 **내보낼 때와 달라진 동안**"만 (2026-09-18, 사용자
  //   보고: 중심을 접었다 펴면 배치가 바뀌어 있다). 예전에는 한 번 접으면 DYN 이
  //   영영 켜져, 모두 다시 펼쳐도 에디터가 구운 좌표로 돌아오지 않고 뷰어 자체
  //   배치(간격 배율·오버라이드 밀기를 모르는)로 그렸다. 내보낼 때의 접힘 상태를
  //   기억해 두고, 그 상태로 돌아오면 구운 좌표(assignFixed)를 다시 쓴다.
  var C0_DONE = false;
  function rememberCollapsed0() {
    ROOTS().forEach(function walk(n) { n._c0 = !!n.collapsed; (n.children || []).forEach(walk); });
  }
  function collapsedChanged() {
    var changed = false;
    ROOTS().forEach(function walk(n) {
      if (changed) return;
      if ((n.children || []).length && !!n.collapsed !== !!n._c0) { changed = true; return; }
      if (n._mfold) { changed = true; return; } // 구운 좌표는 그림을 편 상태 기준이다
      (n.children || []).forEach(walk);
    });
    return changed;
  }

  // 에디터 좌표 모드에서의 재배치 — 노드 크기·글꼴·줄바꿈은 에디터가
  // 계산한 값(pos)을 그대로 쓰고, 위치만 layoutBlock+arrange로 다시 계산.
  function reflowFixed(rootEff, center, left) {
    var root = center || DATA.root;
    (function prep(n, inheritedEff, depth, parentEff, parentRole, subtree) {
      var eff = effectiveLayout(n, inheritedEff);
      subtree = subtree || (depth > 0 && eff !== parentEff);
      n._eff = eff;
      n._tlRole = null;
      if (parentEff === 'timeline' || parentEff === 'timeline-center') {
        n._tlRole = parentRole ? 'stack' : 'axis';
      }
      n._open = !n.collapsed;
      n._fixed = true;
      n._w = n.pos.w; n._h = n.pos.h;
      n._lines = n.pos.lines; n._lineH = n.pos.lh;
      n._manualStarts = n.pos.ms;
      n._checks = n.pos.ck;
      n._fs = n.pos.fs; n._ff = n.pos.ff;
      var tagsH = (n.tags && n.tags.length) ? tagRows(n.tags, n._w) * (TAG_H + 4) + 3 : 0;
      if (n.pos.tableOverhang != null) tagsH = n.pos.tableOverhang;
      n._boxH = n._h + tagsH;
      var kids = n.children || [];
      for (var i = 0; i < kids.length; i++) {
        // pos 가 없는 자식(접힌 채 내보낸 옛 파일의 숨은 노드)은 뷰어가
        // 스스로 잰다 — 건너뛰면 크기 없는 블록이 더해져 NaN 이 되고
        // 맵이 통째로 사라진다 (2026-09-04). 새 파일은 전부 pos 를 갖는다.
        if (kids[i].pos) prep(kids[i], eff, depth + 1, eff, n._tlRole, subtree);
        else measure(kids[i], depth + 1, eff, eff, n._tlRole, subtree);
      }
      layoutBlock(n, depth, parentEff, subtree); // 자식 블록 계산 후 자기 블록 (후위 순회)
    })(root, rootEff, 0);
    arrangeCenter(root, left == null ? 40 : left);
  }

  // Same perpendicular clearance as SubtreeStrategy.clearIncomingCorridor.
  // Visit finished blocks bottom-up: a nested turn can enlarge its parent's
  // footprint. Move descendants as a unit, never the incoming endpoints.
  function clearReturnLanes(root) {
    var gap = 16;
    function box(n) {
      return { l: n._cx - n._w / 2, r: n._cx + n._w / 2,
        t: n._cy - n._h / 2, b: n._cy - n._h / 2 + n._boxH };
    }
    function union(a, b) {
      if (!a) return b;
      return { l: Math.min(a.l, b.l), r: Math.max(a.r, b.r),
        t: Math.min(a.t, b.t), b: Math.max(a.b, b.b) };
    }
    function move(nodes, bounds, dx, dy) {
      if (!dx && !dy) return;
      nodes.forEach(function shift(n) {
        n._cx += dx; n._cy += dy;
        if (n._open) (n.children || []).forEach(shift);
      });
      bounds.l += dx; bounds.r += dx; bounds.t += dy; bounds.b += dy;
    }
    function visit(n, parent) {
      var own = box(n), kids = n._open ? n.children || [] : [];
      if (!kids.length) return own;
      var block = null, row = n._eff === 'tree-up' || n._eff === 'tree-down' || n._eff.indexOf('process-tree-') === 0;
      for (var j = 0; j < kids.length; j++) {
        var k = kids[j], child = visit(k, n);
        // A turn takes up extra space on the sibling axis. Keep later
        // siblings in document order, also in a right-to-left process row.
        if (n._hasTurn && block && child.l < block.r && block.l < child.r && child.t < block.b && block.t < child.b) {
          if (row) move([k], child, n._leftward ? block.l - gap - child.r : block.r + gap - child.l, 0);
          else move([k], child, 0, block.b + gap - child.t);
        }
        block = union(block, child);
      }
      if (n._turn) {
        var ends = union(own, box(parent));
        if (n._turn.horizontal) {
          move(kids, block, 0, n._cy < parent._cy ? Math.min(0, ends.t - gap - block.b) : Math.max(0, ends.b + gap - block.t));
        } else {
          move(kids, block, n._cx < parent._cx ? Math.min(0, ends.l - gap - block.r) : Math.max(0, ends.r + gap - block.l), 0);
        }
      }
      return union(own, block);
    }
    return visit(root, null);
  }

  // Fixed positions already include spacing. Scale only fresh reflows,
  // using the same aligned row edges as LayoutEngine.applySpacing.
  function arrangeCenter(root, left) {
    arrange(root, left, 40);
    var minX = root._hasTurn ? clearReturnLanes(root).l : left;
    var s = DATA.spacing;
    if (s && Number.isFinite(s.x) && Number.isFinite(s.y) &&
        (Math.abs(s.x - 1) >= 0.01 || Math.abs(s.y - 1) >= 0.01)) {
      var x = root._cx, y = root._cy;
      minX = Infinity;
      (function scale(n, parentEff) {
        var oldX = n._cx, oldY = n._cy;
        var top = parentEff === 'tree-down' || parentEff === 'process-tree-right' || parentEff === 'process-tree-left';
        var offset = top ? -n._h / 2 : parentEff === 'tree-up' ? n._h / 2 : 0;
        n._cx = x + (n._cx - x) * s.x;
        n._cy = y + (n._cy + offset - y) * s.y - offset;
        minX = Math.min(minX, n._cx - n._w / 2);
        if (n._eff === 'table') {
          // Spacing moves the title, never the seams between adjacent cells.
          var dx = n._cx - oldX, dy = n._cy - oldY;
          if (n._open) (n.children || []).forEach(function move(k) {
            k._cx += dx; k._cy += dy;
            if (k._open) (k.children || []).forEach(move);
          });
          return;
        }
        if (n._open) (n.children || []).forEach(function (k) { scale(k, n._eff); });
      })(root);
    }
    // Don't let a wide leftward subtree grow into the preceding center.
    if (root !== DATA.root && !root.keepCenterAnchor && minX < left) {
      (function shift(n) {
        n._cx += left - minX;
        if (n._open) (n.children || []).forEach(shift);
      })(root);
    }
    preserveCenterAnchor(root);
  }

  // 접힌 노드의 +N 칩을 담는 최상위 레이어 — 형제 노드가 나중에
  // 그려지며 칩 숫자를 덮던 문제 수정 (항상 노드들 위에 보인다)
  var chipLayer = null;

  // ── 여러 중심주제 (2026-09-16, 3단계) — DATA.root 가 첫 중심, DATA.centers 가
  //    둘째 이후. 뿌리를 훑는 곳은 전부 ROOTS() 로 돈다.
  function ROOTS() { return [DATA.root].concat(DATA.centers || []); }
  function countAllNodes() {
    var rs = ROOTS(), c = 0;
    for (var i = 0; i < rs.length; i++) c += 1 + countDescendants(rs[i]);
    return c;
  }
  function subtreeRight(n) {
    var r = (n._cx || 0) + (n._w || 0) / 2;
    var ks = n.children || [];
    if (n._open !== false) for (var i = 0; i < ks.length; i++) r = Math.max(r, subtreeRight(ks[i]));
    return r;
  }
  // 둘째 이후의 중심 배치 — 에디터가 구운 좌표(pos)가 있고 동적 재배치가 아니면
  // 그 자리에, 아니면(접기·펼치기 뒤) 앞 중심의 오른쪽 160px 에 새로 잰다
  function preserveCenterAnchor(c) {
    // Every node has baked pos; only explicit/manual centers and freeform
    // diagrams keep that anchor when collapse/expand recomputes spacing.
    if (!c.keepCenterAnchor || !c.pos) return;
    var dx = c.pos.x - c._cx, dy = c.pos.y - c._cy;
    (function move(n) { n._cx += dx; n._cy += dy; (n.children || []).forEach(move); })(c);
  }
  function placeCenters(dynamic) {
    var cs = DATA.centers || [];
    if (!cs.length) return;
    var x = subtreeRight(DATA.root) + 160;
    for (var i = 0; i < cs.length; i++) {
      var c = cs[i];
      var eff = normalize(c.layoutType) || normalize(DATA.mapLayout) || 'radial-bidirectional';
      c.layoutType = c.layoutType || eff;
      if (c.pos && !dynamic) assignFixed(c, 0, eff);
      else if (c.pos) reflowFixed(eff, c, x);
      else { measure(c, 0, eff); arrangeCenter(c, x); }
      x = subtreeRight(c) + 160;
    }
  }

  // ── 연결선 (2026-09-22) — 에디터 connectorGeometry.ts·ConnectorLayer.tsx 와
  // **같은 식**을 JS 로 옮겨 적었다 (한쪽을 고치면 다른 쪽도). 트리와 무관하게
  // 두 노드를 잇는 선 · 화살촉 · 라벨(글+도형). 접혀서 안 그려진 끝 노드(DRAWN 에
  // 없다)가 있으면 그 선은 감춘다. 선 층은 맨 뒤(첫 자식), 라벨 층은 맨 앞.
  var DRAWN = {};
  var BRANCHES = {}; // 자식 id → 들어오는 트리 가지의 중심선 (이번 render 에서 그린 것만)
  var CONN_DEF = { shape: 'rounded', width: 1.6, color: '#2563EB', dash: 'solid', arrows: 'end' };
  var CONN_LOOP_OUT = 40, CONN_CORNER_R = 12, CONN_STUB = 40, CONN_LABEL_GAP = 6;
  var CONN_FS = 13, CONN_PAD_X = 8, CONN_PAD_Y = 5, CONN_LINE_H = 17;
  // 고리 줄기 x — 두 노드 사이 높이의 다른 상자를 지나면 그 오른쪽 너머로 (connectorGeometry.loopTrunkX)
  function connTrunkX(a, b, obstacles) {
    var X0 = Math.max(a.x + a.w / 2, b.x + b.w / 2) + CONN_LOOP_OUT, X = X0;
    if (!obstacles || !obstacles.length) return X;
    var top = Math.min(a.y, b.y), bottom = Math.max(a.y, b.y), band = [], i;
    for (i = 0; i < obstacles.length; i++) {
      var o = obstacles[i];
      if (o !== a && o !== b && o.y + o.h / 2 > top && o.y - o.h / 2 < bottom) band.push(o);
    }
    for (var guard = 0; guard < 50; guard++) {
      var moved = false;
      for (i = 0; i < band.length; i++) {
        var oL = band[i].x - band[i].w / 2, oR = band[i].x + band[i].w / 2;
        if (oL - CONN_LOOP_OUT / 2 <= X && X <= oR + CONN_LOOP_OUT / 2) { X = oR + CONN_LOOP_OUT; moved = true; }
      }
      if (!moved) break;
    }
    return Math.abs(X - X0) > CONN_LOOP_OUT * 4 ? X0 : X; // 한도 (connectorGeometry.MAX_TRUNK_PUSH)
  }
  // 면을 정한 길 (2026-09-23) — connectorGeometry.routeBySides 와 같은 식
  function connTrunk(a, b, side, obstacles) {
    var horiz = side === 'right' || side === 'left', sign = (side === 'right' || side === 'bottom') ? 1 : -1;
    var edge = function (o) { return horiz ? o.x + sign * o.w / 2 : o.y + sign * o.h / 2; };
    var T0 = (sign > 0 ? Math.max(edge(a), edge(b)) : Math.min(edge(a), edge(b))) + sign * CONN_LOOP_OUT, T = T0;
    if (!obstacles || !obstacles.length) return T;
    var lo = horiz ? Math.min(a.y, b.y) : Math.min(a.x, b.x), hi = horiz ? Math.max(a.y, b.y) : Math.max(a.x, b.x), band = [], i;
    for (i = 0; i < obstacles.length; i++) {
      var o = obstacles[i];
      if (o === a || o === b) continue;
      if (horiz ? (o.y + o.h / 2 > lo && o.y - o.h / 2 < hi) : (o.x + o.w / 2 > lo && o.x - o.w / 2 < hi)) band.push(o);
    }
    for (var guard = 0; guard < 50; guard++) {
      var moved = false;
      for (i = 0; i < band.length; i++) {
        var near = horiz ? band[i].x - band[i].w / 2 : band[i].y - band[i].h / 2;
        var far = horiz ? band[i].x + band[i].w / 2 : band[i].y + band[i].h / 2;
        if (near - CONN_LOOP_OUT / 2 <= T && T <= far + CONN_LOOP_OUT / 2) { T = (sign > 0 ? far : near) + sign * CONN_LOOP_OUT; moved = true; }
      }
      if (!moved) break;
    }
    return Math.abs(T - T0) > CONN_LOOP_OUT * 4 ? T0 : T; // 한도 (connectorGeometry.MAX_TRUNK_PUSH)
  }
  function connResolveSide(box, other, side) {
    if (side && side !== 'auto') return side;
    var dx = other.x - box.x, dy = other.y - box.y;
    if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'right' : 'left';
    return dy >= 0 ? 'bottom' : 'top';
  }
  function connAnchor(box, side) {
    if (side === 'right') return { x: box.x + box.w / 2, y: box.y };
    if (side === 'left') return { x: box.x - box.w / 2, y: box.y };
    if (side === 'bottom') return { x: box.x, y: box.y + box.h / 2 };
    return { x: box.x, y: box.y - box.h / 2 };
  }
  function connNormal(side) { return side === 'right' ? { x: 1, y: 0 } : side === 'left' ? { x: -1, y: 0 } : side === 'bottom' ? { x: 0, y: 1 } : { x: 0, y: -1 }; }
  function connHoriz(side) { return side === 'right' || side === 'left'; }
  function connBetweenY(a, b) {
    var aT = a.y - a.h / 2, aB = a.y + a.h / 2, bT = b.y - b.h / 2, bB = b.y + b.h / 2;
    if (aB <= bT) return (aB + bT) / 2;
    if (bB <= aT) return (bB + aT) / 2;
    return Math.max(aB, bB) + CONN_LOOP_OUT;
  }
  function connBetweenX(a, b) {
    var aL = a.x - a.w / 2, aR = a.x + a.w / 2, bL = b.x - b.w / 2, bR = b.x + b.w / 2;
    if (aR <= bL) return (aR + bL) / 2;
    if (bR <= aL) return (bR + aL) / 2;
    return Math.max(aR, bR) + CONN_LOOP_OUT;
  }
  function connRouteBySides(a, sA, b, sB, obstacles) {
    var S = 24, pA = connAnchor(a, sA), pB = connAnchor(b, sB), nA = connNormal(sA), nB = connNormal(sB);
    var p1 = { x: pA.x + nA.x * S, y: pA.y + nA.y * S }, p4 = { x: pB.x + nB.x * S, y: pB.y + nB.y * S };
    if (sA === sB) {
      var T = connTrunk(a, b, sA, obstacles);
      return connHoriz(sA) ? [pA, { x: T, y: pA.y }, { x: T, y: pB.y }, pB] : [pA, { x: pA.x, y: T }, { x: pB.x, y: T }, pB];
    }
    if (connHoriz(sA) && connHoriz(sB)) {
      if ((pB.x - pA.x) * nA.x >= S * 2) { var mx = (pA.x + pB.x) / 2; return [pA, { x: mx, y: pA.y }, { x: mx, y: pB.y }, pB]; }
      var my = connBetweenY(a, b);
      return [pA, p1, { x: p1.x, y: my }, { x: p4.x, y: my }, p4, pB];
    }
    if (!connHoriz(sA) && !connHoriz(sB)) {
      if ((pB.y - pA.y) * nA.y >= S * 2) { var my2 = (pA.y + pB.y) / 2; return [pA, { x: pA.x, y: my2 }, { x: pB.x, y: my2 }, pB]; }
      var mx2 = connBetweenX(a, b);
      return [pA, p1, { x: mx2, y: p1.y }, { x: mx2, y: p4.y }, p4, pB];
    }
    var corner = connHoriz(sA) ? { x: pB.x, y: pA.y } : { x: pA.x, y: pB.y };
    var frontA = (corner.x - pA.x) * nA.x + (corner.y - pA.y) * nA.y;
    var frontB = (corner.x - pB.x) * nB.x + (corner.y - pB.y) * nB.y;
    if (frontA >= S && frontB >= S) return [pA, corner, pB];
    return connHoriz(sA) ? [pA, p1, { x: p1.x, y: p4.y }, p4, pB] : [pA, p1, { x: p4.x, y: p1.y }, p4, pB];
  }
  function connDedupe(pts) {
    var out = [];
    for (var i = 0; i < pts.length; i++) {
      var l = out[out.length - 1];
      if (!l || Math.abs(l.x - pts[i].x) > 0.01 || Math.abs(l.y - pts[i].y) > 0.01) out.push(pts[i]);
    }
    return out;
  }
  // 줄기 옮기기 (connectorGeometry.shiftTrunk, 2026-09-29) — 4점 이상 길의 가운데 변만
  function connShiftTrunk(pts, offset) {
    if (!offset || !isFinite(offset) || pts.length < 4) return pts;
    var i = Math.floor((pts.length - 2) / 2), vert = Math.abs(pts[i].x - pts[i + 1].x) < 0.01;
    return pts.map(function (p, k) {
      if (k !== i && k !== i + 1) return p;
      return vert ? { x: p.x + offset, y: p.y } : { x: p.x, y: p.y + offset };
    });
  }
  function connPoints(a, b, obstacles, fromSide, toSide, offset) {
    return connShiftTrunk(connPointsRaw(a, b, obstacles, fromSide, toSide), Number(offset) || 0);
  }
  function connPointsRaw(a, b, obstacles, fromSide, toSide) {
    if ((fromSide && fromSide !== 'auto') || (toSide && toSide !== 'auto')) {
      return connDedupe(connRouteBySides(a, connResolveSide(a, b, fromSide), b, connResolveSide(b, a, toSide), obstacles));
    }
    var aL = a.x - a.w / 2, aR = a.x + a.w / 2, bL = b.x - b.w / 2, bR = b.x + b.w / 2;
    var same = Math.abs(a.y - b.y) < 1, midX;
    if (aL < bR && bL < aR) {
      var X = connTrunkX(a, b, obstacles);
      if (same) return [{ x: aR, y: a.y }, { x: X, y: a.y }, { x: X, y: b.y + 1 }, { x: bR, y: b.y + 1 }];
      return [{ x: aR, y: a.y }, { x: X, y: a.y }, { x: X, y: b.y }, { x: bR, y: b.y }];
    }
    if (aR <= bL) {
      midX = (aR + bL) / 2;
      if (same) return [{ x: aR, y: a.y }, { x: bL, y: b.y }];
      return [{ x: aR, y: a.y }, { x: midX, y: a.y }, { x: midX, y: b.y }, { x: bL, y: b.y }];
    }
    midX = (bR + aL) / 2;
    if (same) return [{ x: aL, y: a.y }, { x: bR, y: b.y }];
    return [{ x: aL, y: a.y }, { x: midX, y: a.y }, { x: midX, y: b.y }, { x: bR, y: b.y }];
  }
  function connF(n) { return String(Math.round(n * 10) / 10); }
  function connDist(a, b) { return Math.hypot(b.x - a.x, b.y - a.y); }
  function connLerp(a, b, t) { return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; }
  // 선 건너뛰기 (2026-10-23) — connectorGeometry.jumpRadius·connectorJumps·jumpRun 과 같은 식
  function connJumpR(w) { return Math.max(4, Math.min(9, 3 + w * 1.5)); }
  function connJumps(lines) {
    var verts = [], out = [], i, j, s;
    for (i = 0; i < lines.length; i++) {
      var v = [], P = lines[i].pts;
      for (s = 0; s < P.length - 1; s++) {
        if (Math.abs(P[s].x - P[s + 1].x) < 0.5 && Math.abs(P[s].y - P[s + 1].y) >= 1) v.push({ x: P[s].x, y1: Math.min(P[s].y, P[s + 1].y), y2: Math.max(P[s].y, P[s + 1].y) });
      }
      verts.push(v);
    }
    for (i = 0; i < lines.length; i++) {
      var m = {}, L = lines[i], margin = L.r + 2 + CONN_CORNER_R;
      for (s = 0; s < L.pts.length - 1; s++) {
        var p = L.pts[s], q = L.pts[s + 1];
        if (Math.abs(p.y - q.y) >= 0.5 || Math.abs(q.x - p.x) < 1) continue;
        var lo = Math.min(p.x, q.x) + margin, hi = Math.max(p.x, q.x) - margin, y = p.y, xs = [];
        if (hi <= lo) continue;
        for (j = 0; j < verts.length; j++) {
          if (j === i) continue;
          for (var k = 0; k < verts[j].length; k++) {
            var vv = verts[j][k];
            if (vv.x > lo && vv.x < hi && y > vv.y1 + 1 && y < vv.y2 - 1) { var rx = Math.round(vv.x * 10) / 10; if (xs.indexOf(rx) < 0) xs.push(rx); }
          }
        }
        if (xs.length) { xs.sort(function (a, b) { return a - b; }); m[s] = xs; }
      }
      out.push(m);
    }
    return out;
  }
  function connJumpRun(from, to, xs, r) {
    if (!xs || !xs.length || Math.abs(from.y - to.y) >= 0.5) return '';
    var dir = to.x >= from.x ? 1 : -1, ord = xs.slice().sort(function (a, b) { return dir * (a - b); }), groups = [], i, d = '';
    for (i = 0; i < ord.length; i++) {
      var g = groups[groups.length - 1];
      if (g && Math.abs(ord[i] - g.b) <= r * 2 + 1) g.b = ord[i] + dir * r;
      else groups.push({ a: ord[i] - dir * r, b: ord[i] + dir * r });
    }
    for (i = 0; i < groups.length; i++) {
      d += ' L ' + connF(groups[i].a) + ' ' + connF(from.y) + ' A ' + connF(Math.abs(groups[i].b - groups[i].a) / 2) + ' ' + connF(r)
        + ' 0 0 ' + (dir === 1 ? 1 : 0) + ' ' + connF(groups[i].b) + ' ' + connF(from.y);
    }
    return d;
  }
  function connPath(pts, shape, jx, jr) {
    if (pts.length < 2) return '';
    var i, d;
    var run = function (s) { return jx ? connJumpRun(pts[s], pts[s + 1], jx[s], jr) : ''; };
    if (shape === 'elbow' || pts.length === 2) {
      d = 'M ' + connF(pts[0].x) + ' ' + connF(pts[0].y);
      for (i = 0; i < pts.length - 1; i++) d += run(i) + ' L ' + connF(pts[i + 1].x) + ' ' + connF(pts[i + 1].y);
      return d;
    }
    d = 'M ' + connF(pts[0].x) + ' ' + connF(pts[0].y);
    for (i = 1; i < pts.length - 1; i++) {
      var p0 = pts[i - 1], p1 = pts[i], p2 = pts[i + 1];
      var l1 = connDist(p0, p1), l2 = connDist(p1, p2);
      var rr = Math.min(CONN_CORNER_R, l1 / 2, l2 / 2);
      d += run(i - 1);
      if (rr < 0.5) { d += ' L ' + connF(p1.x) + ' ' + connF(p1.y); continue; }
      var inP = connLerp(p1, p0, rr / l1), outP = connLerp(p1, p2, rr / l2);
      d += ' L ' + connF(inP.x) + ' ' + connF(inP.y) + ' Q ' + connF(p1.x) + ' ' + connF(p1.y) + ' ' + connF(outP.x) + ' ' + connF(outP.y);
    }
    var last = pts[pts.length - 1];
    return d + run(pts.length - 2) + ' L ' + connF(last.x) + ' ' + connF(last.y);
  }
  function connMid(pts) {
    var total = 0, i, acc = 0;
    for (i = 1; i < pts.length; i++) total += connDist(pts[i - 1], pts[i]);
    for (i = 1; i < pts.length; i++) {
      var l = connDist(pts[i - 1], pts[i]);
      if (acc + l >= total / 2 || i === pts.length - 1) {
        var t = l === 0 ? 0 : (total / 2 - acc) / l;
        var p = connLerp(pts[i - 1], pts[i], Math.max(0, Math.min(1, t)));
        var dir = Math.abs(pts[i].x - pts[i - 1].x) >= Math.abs(pts[i].y - pts[i - 1].y) ? 'h' : 'v';
        return { x: p.x, y: p.y, dir: dir };
      }
      acc += l;
    }
    return { x: pts[0].x, y: pts[0].y, dir: 'h' };
  }
  function connArrow(tip, from, size) {
    var dx = tip.x - from.x, dy = tip.y - from.y, l = Math.hypot(dx, dy) || 1;
    var ux = dx / l, uy = dy / l, bx = tip.x - ux * size, by = tip.y - uy * size;
    var wx = -uy * size * 0.5, wy = ux * size * 0.5;
    return 'M ' + connF(tip.x) + ' ' + connF(tip.y) + ' L ' + connF(bx + wx) + ' ' + connF(by + wy) + ' L ' + connF(bx - wx) + ' ' + connF(by - wy) + ' Z';
  }
  function connLabelBox(mid, w, h, place) {
    if (place === 'center') return { x: mid.x, y: mid.y, w: w, h: h };
    if (place === 'branch') {
      if (mid.dir === 'v') return { x: mid.x + CONN_STUB + w / 2, y: mid.y, w: w, h: h, stub: { x1: mid.x, y1: mid.y, x2: mid.x + CONN_STUB, y2: mid.y } };
      return { x: mid.x, y: mid.y + CONN_STUB + h / 2, w: w, h: h, stub: { x1: mid.x, y1: mid.y, x2: mid.x, y2: mid.y + CONN_STUB } };
    }
    var sign = place === 'above' ? -1 : 1;
    if (mid.dir === 'h') return { x: mid.x, y: mid.y + sign * (h / 2 + CONN_LABEL_GAP), w: w, h: h };
    return { x: mid.x + sign * (w / 2 + CONN_LABEL_GAP), y: mid.y, w: w, h: h };
  }
  function connDash(dash, w) {
    var r = function (n) { return Math.round(n * 100) / 100; };
    if (dash === 'dashed') return r(w * 4) + ' ' + r(w * 3);
    if (dash === 'dotted') return r(Math.max(0.1, w * 0.1)) + ' ' + r(w * 2.4);
    return null;
  }
  // 다른 연결선이 닿는 자리 (ConnectorLayer.connectorTargetBox 와 같은 식)
  function connTargetBox(c, pts) {
    var mid = connMid(pts);
    var text = c.label && c.label.text ? String(c.label.text) : '';
    if (!text.trim()) return { x: mid.x, y: mid.y, w: 2, h: 2 };
    var lshape = (c.label && c.label.shape) || 'rounded';
    var ls = text.split('\n'), lw = 12, j;
    for (j = 0; j < ls.length; j++) lw = Math.max(lw, measureReal(ls[j], CONN_FS, 500));
    var w = lw + CONN_PAD_X * 2, h = ls.length * CONN_LINE_H + CONN_PAD_Y * 2;
    if (lshape === 'ellipse') { w = w * 1.25 + 4; h = h * 1.3; }
    var b = connLabelBox(mid, w, h, (c.label && c.label.place) || 'center');
    return { x: b.x, y: b.y, w: b.w, h: b.h };
  }
  function drawConnectors() {
    var list = DATA.connectors || [];
    if (!list.length) return;
    var lines = el('g', { 'class': 'mm-conn-lines' });
    world.insertBefore(lines, world.firstChild);
    var labels = el('g', { 'class': 'mm-conn-labels' }, world);
    var surface = SKIN.fam.l2.fill, textColor = SKIN.fam.l2.text;
    var boxes = {}, obstacles = [], k;
    for (k in DRAWN) { boxes[k] = { x: DRAWN[k]._cx, y: DRAWN[k]._cy, w: DRAWN[k]._w, h: DRAWN[k]._h }; obstacles.push(boxes[k]); }
    // 먼저 모든 길을 구해야 서로의 교차(선 건너뛰기)를 알 수 있다.
    // 끝은 노드 또는 다른 연결선의 라벨(없으면 선 한가운데) — ConnectorLayer.resolveAll 과 같은 순서로 푼다
    var done = {}, pending = list.slice(), guard = list.length + 1;
    // 가지 위의 끝(비율 0..1)은 크기 0 인 합류점 — 가지를 안 그렸으면 노드로 대신하지 않고 감춘다
    var endBox = function (id, ratio) {
      if (ratio === undefined || ratio === null) return boxes[id];
      var pt = BRANCHES[id] ? branchPointAt(branchPolyline(BRANCHES[id]), ratio) : null;
      return pt ? { x: pt.x, y: pt.y, w: 0, h: 0 } : null;
    };
    while (pending.length && guard-- > 0) {
      var nextP = [];
      for (var ri = 0; ri < pending.length; ri++) {
        var rc = pending[ri], ra = endBox(rc.from, rc.fromBranch), rb = endBox(rc.to, rc.toBranch);
        if (!ra || !rb) { nextP.push(rc); continue; }
        if (ra === rb) continue;
        var rw = Number(rc.width) > 0 ? Math.min(8, Number(rc.width)) : CONN_DEF.width;
        var rp = connPoints(ra, rb, obstacles, rc.fromSide, rc.toSide, rc.offset);
        done[rc.id] = { c: rc, pts: rp, r: connJumpR(rw) };
        if (!boxes[rc.id]) boxes[rc.id] = connTargetBox(rc, rp);
      }
      if (nextP.length === pending.length) break;
      pending = nextP;
    }
    var routes = [];
    for (var rj = 0; rj < list.length; rj++) if (done[list[rj].id]) routes.push(done[list[rj].id]);
    var jumpsAll = connJumps(routes);
    for (var i = 0; i < routes.length; i++) {
      var c = routes[i].c;
      var pts = routes[i].pts;
      var shape = c.shape || CONN_DEF.shape;
      var width = Number(c.width) > 0 ? Math.min(8, Number(c.width)) : CONN_DEF.width;
      var color = c.color || CONN_DEF.color;
      var dash = c.dash || CONN_DEF.dash;
      var arrows = c.arrows || CONN_DEF.arrows;
      var d = connPath(pts, shape, jumpsAll[i], routes[i].r);
      var g = el('g', { 'class': 'mm-conn', 'data-connector-id': c.id }, lines);
      var pa = { d: d, fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
      var da = connDash(dash, width);
      if (da) pa['stroke-dasharray'] = da;
      el('path', pa, g);
      var size = 7 + width * 2.2;
      if (arrows === 'end' || arrows === 'both') el('path', { d: connArrow(pts[pts.length - 1], pts[pts.length - 2], size), fill: color }, g);
      if (arrows === 'start' || arrows === 'both') el('path', { d: connArrow(pts[0], pts[1], size), fill: color }, g);
      var text = c.label && c.label.text ? String(c.label.text) : '';
      if (!text.trim()) continue;
      var place = (c.label && c.label.place) || 'center';
      var lshape = (c.label && c.label.shape) || 'rounded';
      var ls = text.split('\n'), lw = 12, j;
      for (j = 0; j < ls.length; j++) lw = Math.max(lw, measureReal(ls[j], CONN_FS, 500));
      var w = lw + CONN_PAD_X * 2, h = ls.length * CONN_LINE_H + CONN_PAD_Y * 2;
      if (lshape === 'ellipse') { w = w * 1.25 + 4; h = h * 1.3; }
      var box = connLabelBox(connMid(pts), w, h, place);
      var lg = el('g', { 'class': 'mm-conn-label', 'data-connector-label': c.id }, labels);
      if (box.stub) {
        var sa = { x1: box.stub.x1, y1: box.stub.y1, x2: box.stub.x2, y2: box.stub.y2, stroke: color, 'stroke-width': width, 'stroke-linecap': 'round' };
        if (da) sa['stroke-dasharray'] = da;
        el('line', sa, lg);
      }
      if (lshape === 'ellipse') {
        el('ellipse', { cx: box.x, cy: box.y, rx: box.w / 2, ry: box.h / 2, fill: surface, stroke: color, 'stroke-width': 1.2 }, lg);
      } else if (lshape !== 'none') {
        el('rect', { x: box.x - box.w / 2, y: box.y - box.h / 2, width: box.w, height: box.h,
          rx: lshape === 'pill' ? box.h / 2 : (lshape === 'rectangle' ? 2 : 8), fill: surface, stroke: color, 'stroke-width': 1.2 }, lg);
      }
      var ta = { x: box.x, 'text-anchor': 'middle', 'font-size': CONN_FS, 'font-weight': 500, fill: textColor };
      if (lshape === 'none') { ta.stroke = surface; ta['stroke-width'] = 4; ta['stroke-linejoin'] = 'round'; ta['paint-order'] = 'stroke'; }
      var tEl = el('text', ta, lg);
      var firstBase = box.y - ((ls.length - 1) * CONN_LINE_H) / 2;
      for (j = 0; j < ls.length; j++) {
        var sp = el('tspan', { x: box.x, y: firstBase + j * CONN_LINE_H + CONN_FS * 0.35 }, tEl);
        sp.textContent = ls[j] || ' ';
      }
    }
  }

  function render() {
    while (world.firstChild) world.removeChild(world.firstChild);
    DRAWN = {};
    BRANCHES = {};
    chipLayer = el('g', { 'class': 'mm-chip-layer' });
    if (!C0_DONE) {
      rememberCollapsed0(); C0_DONE = true;
      // 앱에서 접어 둔 그림 노드는 접힌 채로 연다 (2026-10-28)
      eachNode(function (n) { if (n.cf) setMediaFold(n, true); });
    }
    DYN = collapsedChanged();
    // 첫 중심의 배치는 **에디터의 맵 레이아웃**(mapLayout)이다 — 엔진이 첫 중심을
    // 그것으로 놓았고 pos 도 그 좌표다. root.layoutType 은 옛 값이 남을 수 있어
    // (2026-09-18 사용자 파일: root=tree-right · 편집기=진행트리) 뒤로 미룬다.
    var rootEff = normalize(DATA.mapLayout) || normalize(DATA.root.layoutType) || 'radial-bidirectional';
    DATA.root.layoutType = rootEff;
    if (DATA.root.pos && !DYN) {
      assignFixed(DATA.root, 0, rootEff);
    } else if (DATA.root.pos) {
      reflowFixed(rootEff);
    } else {
      measure(DATA.root, 0, rootEff);
      arrangeCenter(DATA.root, 40);
    }
    placeCenters(DYN);
    // Focus 모드(에디터 Alt+F 파리티) — 배치는 전체 기준 그대로 두고,
    // 선택 노드의 서브트리만 그린다 (fit이 곧 서브트리 맞춤이 된다)
    var start = DATA.root, sd = 0, scol = null;
    var roots = ROOTS();
    if (FOCUS && FOCUS !== DATA.root.id) {
      for (var ri = 0; ri < roots.length && start === DATA.root; ri++) (function walk(n, depth, color) {
        var c2 = depth === 0 ? null
          : (depth === 1 ? famOf(n.colorKey).border : (color || SKIN.fam.l2.border));
        if (n.id === FOCUS) { start = n; sd = depth; scol = color; return true; }
        var kids = n.children || [];
        for (var i = 0; i < kids.length; i++) {
          if (walk(kids[i], depth + 1, c2)) return true;
        }
        return false;
      })(roots[ri], 0, null);
      if (start._cx == null) { start = DATA.root; sd = 0; scol = null; }
    }
    if (start === DATA.root) {
      for (var di = 0; di < roots.length; di++) drawNode(roots[di], 0, null);
    } else {
      drawNode(start, sd, scol);
    }
    drawConnectors(); // 연결선 — 노드가 다 놓인 뒤 (접힌 끝은 건너뛴다)
    world.appendChild(chipLayer); // 접힘 칩을 마지막에 올려 항상 위에
    updateCount();
    syncOutline(); // 아웃라인 페인이 보이면 함께 갱신 (function 선언 호이스팅)
    syncGanttSel(); // 간트 칸이 열려 있으면 선택 줄 강조도 함께 (2026-11-27)
    if (typeof mmBox !== 'undefined' && mmBox) syncMinimap(); // 미니맵 — 접기·펼치기·포커스 뒤 다시
  }

  // 사용자 지정 채움색 위 글자색 — 에디터 readableTextOn과 동일 규칙.
  // 커스텀 색 노드는 라이트/다크 전환에도 글자색이 바뀌지 않는다 (고정색).
  function readableOn(fill) {
    var hex = String(fill || '').replace(/^#/, '');
    if (/^[0-9a-fA-F]{3}$/.test(hex)) {
      hex = hex.charAt(0) + hex.charAt(0) + hex.charAt(1) + hex.charAt(1) + hex.charAt(2) + hex.charAt(2);
    }
    if (!/^[0-9a-fA-F]{6}$/.test(hex)) return '#1F1B16';
    var v = parseInt(hex, 16);
    var lum = 0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255);
    return lum > 140 ? '#1F1B16' : '#F8F5EF';
  }

  // 인라인 글자색(<span style="color:#…">) 대비 보정 — 에디터 adaptColorOn 과 같은 규칙 (2026-12-28).
  // 바탕에 묻히는 색(대비 3 미만)만 같은 색상으로 밝기를 옮겨 4.5 이상으로. HEX 아니면 그대로.
  function hexRgb(c) {
    var h = String(c || '');
    if (h.charAt(0) !== '#') return null;
    h = h.slice(1);
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    if (h.length !== 6) return null;
    var v = parseInt(h, 16);
    if (isNaN(v) || v.toString(16).length > 6) return null;
    for (var q = 0; q < 6; q++) { if ('0123456789abcdefABCDEF'.indexOf(h.charAt(q)) < 0) return null; }
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }
  function lumOf(rgb) {
    var o = [];
    for (var q = 0; q < 3; q++) { var c = rgb[q] / 255; o.push(c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)); }
    return 0.2126 * o[0] + 0.7152 * o[1] + 0.0722 * o[2];
  }
  function contrastOf(a, b) {
    var la = lumOf(a), lb = lumOf(b);
    var hi = la >= lb ? la : lb, lo = la >= lb ? lb : la;
    return (hi + 0.05) / (lo + 0.05);
  }
  function adaptColorOn(color, bg) {
    var c = hexRgb(color), b = hexRgb(bg);
    if (!c || !b) return color;
    if (Math.round(contrastOf(c, b) * 10) / 10 >= 3) return color;
    var goLight = lumOf(b) < 0.4;
    var r = c[0] / 255, g = c[1] / 255, bl = c[2] / 255;
    var mx = Math.max(r, g, bl), mn = Math.min(r, g, bl), d = mx - mn, hue = 0;
    if (d) hue = mx === r ? ((g - bl) / d) % 6 : mx === g ? (bl - r) / d + 2 : (r - g) / d + 4;
    hue = (hue * 60 + 360) % 360;
    var l0 = (mx + mn) / 2;
    var sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l0 - 1));
    function hexAt(l) {
      var a = sat * Math.min(l, 1 - l);
      function ch(n) { var k = (n + hue / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1))); }
      var rgb = [ch(0), ch(8), ch(4)], out = '#';
      for (var q = 0; q < 3; q++) { var x = Math.round(rgb[q] * 255).toString(16); out += (x.length < 2 ? '0' : '') + x; }
      return out.toUpperCase();
    }
    for (var i = 1; i <= 40; i++) {
      var l = goLight ? Math.min(0.97, l0 + i * 0.02) : Math.max(0.03, l0 - i * 0.02);
      var cand = hexAt(l);
      if (Math.round(contrastOf(hexRgb(cand), b) * 10) / 10 >= 4.5) return cand;
    }
    return contrastOf([255, 255, 255], b) >= contrastOf([31, 27, 22], b) ? '#FFFFFF' : '#1F1B16';
  }

  // Editor parity: roots have a visible border too; explicit zero remains intentional.
  function nodeBorderAttributes(st, isRoot, selected, searchHit) {
    var width = searchHit ? 2.6 :
      (typeof st.borderWidth === 'number' && isFinite(st.borderWidth) && st.borderWidth >= 0
        ? st.borderWidth : (isRoot ? 2 : selected ? 1.5 : 1));
    var attrs = { 'stroke-width': width };
    if (st.borderStyle === 'dashed') attrs['stroke-dasharray'] = Math.max(4, width * 3) + ' ' + Math.max(3, width * 2);
    if (st.borderStyle === 'dotted') attrs['stroke-dasharray'] = Math.max(1, width) + ' ' + Math.max(3, width * 2);
    return attrs;
  }

  // All shapes, including double-border inset shapes, share the same SVG attributes.
  var CLIP_SHAPES = ['ellipse', 'diamond', 'hexagon', 'parallelogram', 'arrow-left', 'arrow-right', 'offpage', 'document', 'pentagon', 'house', 'card', 'stored-data', 'tape', 'star'];
  function drawNodeShape(g, sh, x0, y0, W, H, isRoot, com) {
      var put = function (tag, extra) {
        var at = {}, k;
        for (k in extra) at[k] = extra[k];
        for (k in com) at[k] = com[k];
        return el(tag, at, g);
      };
      var x1s = x0 + W, y1s = y0 + H;
      var cxs = x0 + W / 2, cys = y0 + H / 2;
      if (sh === 'ellipse') {
        put('ellipse', { cx: cxs, cy: cys, rx: W / 2, ry: H / 2 });
      } else if (sh === 'diamond') {
        put('polygon', { points: cxs + ',' + y0 + ' ' + x1s + ',' + cys
          + ' ' + cxs + ',' + y1s + ' ' + x0 + ',' + cys });
      } else if (sh === 'hexagon') {
        // 가로로 긴 육각형, 45° 꼭짓점 (NodeRenderer 와 같은 식)
        var hi = Math.min(H / 2, W * 0.25);
        put('polygon', { points: (x0 + hi) + ',' + y0 + ' ' + (x1s - hi) + ',' + y0
          + ' ' + x1s + ',' + cys + ' ' + (x1s - hi) + ',' + y1s
          + ' ' + (x0 + hi) + ',' + y1s + ' ' + x0 + ',' + cys });
      } else if (sh === 'parallelogram') {
        var ps = Math.min(20, W * 0.16);
        put('polygon', { points: (x0 + ps) + ',' + y0 + ' ' + x1s + ',' + y0
          + ' ' + (x1s - ps) + ',' + y1s + ' ' + x0 + ',' + y1s });
      } else if (sh === 'arrow-left') {
        // ◀ 촉이 왼쪽 중앙, 몸통은 오른쪽
        var al = Math.min(26, W * 0.24);
        put('polygon', { points: x0 + ',' + cys + ' ' + (x0 + al) + ',' + y0
          + ' ' + x1s + ',' + y0 + ' ' + x1s + ',' + y1s + ' ' + (x0 + al) + ',' + y1s });
      } else if (sh === 'arrow-right') {
        // ▶ 촉이 오른쪽 중앙
        var ar = Math.min(26, W * 0.24);
        put('polygon', { points: x1s + ',' + cys + ' ' + (x1s - ar) + ',' + y1s
          + ' ' + x0 + ',' + y1s + ' ' + x0 + ',' + y0 + ' ' + (x1s - ar) + ',' + y0 });
      } else if (sh === 'cylinder') {
        // ⛁ 위 뚜껑 타원 + 몸통 + 아래 볼록 바닥
        var cry = Math.min(9, H * 0.18);
        put('path', { d: 'M ' + x0 + ' ' + (y0 + cry) + ' V ' + (y1s - cry)
          + ' A ' + (W / 2) + ' ' + cry + ' 0 0 0 ' + x1s + ' ' + (y1s - cry)
          + ' V ' + (y0 + cry) });
        put('ellipse', { cx: cxs, cy: y0 + cry, rx: W / 2, ry: cry });
      } else if (sh === 'offpage') {
        // ⬟ 페이지 연결자 (NodeRenderer 와 같은 식)
        var od = Math.min(H * 0.35, W * 0.5);
        put('polygon', { points: x0 + ',' + y0 + ' ' + x1s + ',' + y0 + ' ' + x1s + ',' + (y1s - od)
          + ' ' + cxs + ',' + y1s + ' ' + x0 + ',' + (y1s - od) });
      } else if (sh === 'document') {
        // 문서 — 아래 변이 물결
        var da2 = Math.min(8, H * 0.14);
        put('path', { d: 'M ' + x0 + ' ' + y0 + ' H ' + x1s + ' V ' + (y1s - 1.6 * da2)
          + ' C ' + (x1s - W * 0.3) + ' ' + (y1s - 3.4 * da2) + ' ' + (x0 + W * 0.45) + ' ' + (y1s + 1.6 * da2)
          + ' ' + x0 + ' ' + (y1s - 0.2 * da2) + ' Z' });
      } else if (sh === 'pentagon') {
        // ⬠ 상자에 맞춘 정오각형
        put('polygon', { points: (x0 + W * 0.5) + ',' + y0 + ' ' + x1s + ',' + (y0 + H * 0.382)
          + ' ' + (x0 + W * 0.809) + ',' + y1s + ' ' + (x0 + W * 0.191) + ',' + y1s + ' ' + x0 + ',' + (y0 + H * 0.382) });
      } else if (sh === 'house') {
        var hd = Math.min(H * 0.35, W * 0.5);
        put('polygon', { points: cxs + ',' + y0 + ' ' + x1s + ',' + (y0 + hd) + ' ' + x1s + ',' + y1s + ' ' + x0 + ',' + y1s + ' ' + x0 + ',' + (y0 + hd) });
      } else if (sh === 'card') {
        var ck = Math.min(H * 0.35, 16);
        put('polygon', { points: (x0 + ck) + ',' + y0 + ' ' + x1s + ',' + y0 + ' ' + x1s + ',' + y1s + ' ' + x0 + ',' + y1s + ' ' + x0 + ',' + (y0 + ck) });
      } else if (sh === 'stored-data') {
        var sk = Math.min(14, W * 0.15);
        put('path', { d: 'M ' + (x0 + sk) + ' ' + y0 + ' L ' + x1s + ' ' + y0 + ' Q ' + (x1s - sk) + ' ' + cys + ' ' + x1s + ' ' + y1s
          + ' L ' + (x0 + sk) + ' ' + y1s + ' Q ' + (x0 - sk) + ' ' + cys + ' ' + (x0 + sk) + ' ' + y0 + ' Z' });
      } else if (sh === 'tape') {
        var ta = Math.min(7, H * 0.15);
        put('path', { d: 'M ' + x0 + ' ' + (y0 + ta) + ' C ' + (x0 + W / 3) + ' ' + (y0 - ta) + ' ' + (x0 + 2 * W / 3) + ' ' + (y0 + 3 * ta) + ' ' + x1s + ' ' + (y0 + ta)
          + ' L ' + x1s + ' ' + (y1s - ta) + ' C ' + (x0 + 2 * W / 3) + ' ' + (y1s + ta) + ' ' + (x0 + W / 3) + ' ' + (y1s - 3 * ta) + ' ' + x0 + ' ' + (y1s - ta) + ' Z' });
      } else if (sh === 'drum') {
        var drx = Math.min(10, W * 0.12), dry = H / 2;
        put('path', { d: 'M ' + (x0 + drx) + ' ' + y0 + ' H ' + (x1s - drx) + ' A ' + drx + ' ' + dry + ' 0 0 1 ' + (x1s - drx) + ' ' + y1s
          + ' H ' + (x0 + drx) + ' A ' + drx + ' ' + dry + ' 0 0 1 ' + (x0 + drx) + ' ' + y0 + ' Z' });
        put('ellipse', { cx: x1s - drx, cy: cys, rx: drx, ry: dry });
      } else if (sh === 'star') {
        // ★ 박스에 맞춰 늘린 5각 별 (글자는 중앙)
        var pts = [];
        for (var sti = 0; sti < 10; sti++) {
          var ang = -Math.PI / 2 + (sti * Math.PI) / 5;
          var kk = sti % 2 === 0 ? 1 : 0.45;
          pts.push((cxs + Math.cos(ang) * (W / 2) * kk) + ','
            + (cys + Math.sin(ang) * (H / 2) * kk));
        }
        put('polygon', { points: pts.join(' ') });
      } else {
        // 사각형 계열 — 뷰어의 기존 모서리 반경을 유지 (루트 13 / 그 외 9)
        put('rect', { x: x0, y: y0, width: W, height: H,
          rx: sh === 'rectangle' ? 2 : sh === 'pill' ? H / 2 : (isRoot ? 13 : 9) });
      }
  }

  // 태그 줄 수 (아래 그리기와 같은 규칙) — 레이아웃이 태그 아래 자리를 줄 수만큼 비운다
  function tagRows(tags, w) {
    if (!tags || !tags.length) return 0;
    var x = 6, rows = 1;
    for (var i = 0; i < tags.length; i++) {
      var bw = measureText(tags[i], 9.5) + 14;
      if (x > 6 && x + bw > w - 4) { rows++; x = 6; }
      x += bw + 4;
    }
    return rows;
  }
  function nodeFamily(node, depth) {
    return depth === 0 ? SKIN.fam.root : (depth === 1 ? famOf(node.colorKey) : SKIN.fam.l2);
  }
  function tableCellStyle(st) {
    return Object.assign({}, st, { shapeType: 'rectangle', borderWidth: Math.max(1, st.borderWidth || 0) });
  }
  function drawTableCellBox(g, box) {
    var dash = box['stroke-dasharray'];
    if (!dash) return el('rect', box, g);
    // Match TableCellBorder: draw both sides in the same direction and phase,
    // so neighboring cells (including merged rows) cannot fill the dash gaps.
    var x = box.x, y = box.y, w = box.width, h = box.height;
    var stroke = { 'class': 'mm-table-border', fill: 'none', stroke: box.stroke,
      'stroke-width': box['stroke-width'], 'stroke-dasharray': dash, 'pointer-events': 'none' };
    el('rect', Object.assign({}, box, { stroke: 'none', 'stroke-dasharray': null }), g);
    el('path', Object.assign({ d: 'M' + x + ' ' + y + 'h' + w + ' M' + x + ' ' + (y + h) + 'h' + w,
      'stroke-dashoffset': x }, stroke), g);
    el('path', Object.assign({ d: 'M' + x + ' ' + y + 'v' + h + ' M' + (x + w) + ' ' + y + 'v' + h,
      'stroke-dashoffset': y }, stroke), g);
  }
  function drawDoubleBorder(g, shape, x, y, w, h, isRoot, com, cell) {
    var innerW = Math.max(10, w - 9), innerH = Math.max(8, h - 9);
    var inner = { 'class': 'mm-box mm-box-inner', fill: 'none', stroke: com.stroke,
      'stroke-width': Math.max(1, com['stroke-width'] * 0.85) };
    if (cell) inner.rx = 0;
    drawNodeShape(g, shape, x + (w - innerW) / 2, y + (h - innerH) / 2, innerW, innerH, isRoot, inner);
  }
  // Derive blank slots from final positions, after spacing, centering and folds.
  // Blanks never enter the topic tree, search results or interaction layers.
  var collectTableFrames = (${collectTableFrames.toString()});
  function drawTableFrame(title, depth) {
    var cells = [], topics = new Map();
    function walk(parent, column) {
      if (!parent._open) return;
      (parent.children || []).forEach(function (n) {
        topics.set(n.id, { node: n, depth: depth + column + 1 });
        cells.push({ id: n.id, parent: parent.id, x: n._cx, y: n._cy, w: n._w, h: n._h,
          _tableCell: { tableRootId: title.id, column: column } });
        walk(n, column + 1);
      });
    }
    walk(title, 0);
    var frame = collectTableFrames(cells)[0];
    if (!frame) return;
    // One downward branch to the body as a whole, behind title tags and cells.
    var from = branchNode(title, depth);
    from.layoutType = 'tree-down';
    var to = { x: frame.x + frame.w / 2, y: frame.y + frame.h / 2, w: frame.w, h: frame.h,
      depth: depth + 1, side: 'down', layoutType: 'tree-down' };
    drawResolvedBranch(from, to, from.y, to.y);
    // No frame stroke or backdrop: leave dashed edges and transparent fills intact.
    var layer = el('g', { 'class': 'mm-table-frame', 'data-table-root': title.id, 'pointer-events': 'none' }, world);
    frame.blanks.forEach(function (b) {
      var leaf = topics.get(b.leafId), fam = nodeFamily(leaf.node, leaf.depth);
      var st = tableCellStyle(leaf.node.style || {});
      var com = nodeBorderAttributes(st, false, false, false);
      drawTableCellBox(layer, Object.assign(com, { 'class': 'mm-table-empty', x: b.x, y: b.y, width: b.w, height: b.h,
        rx: 0, fill: st.fillColor || fam.fill, stroke: st.borderColor || fam.border }));
      if (st.borderStyle === 'double') drawDoubleBorder(layer, st.shapeType, b.x, b.y, b.w, b.h, false, com, true);
    });
  }
  function drawNode(node, depth, parentColor) {
    // 액센트(접기 칩·태그·표 격자) = 브랜치 테두리 색 (에디터와 동일 계열)
    var color = depth === 0 ? SKIN.fam.root.border
      : (depth === 1 ? famOf(node.colorKey).border : (parentColor || SKIN.fam.l2.border));
    // 노드 채움·테두리·글자 = 에디터 패밀리 팔레트, 노드별 지정 색 우선
    var fam0 = nodeFamily(node, depth);
    var stPre = node.style || {};
    var cell = node._tableCell;
    if (cell) stPre = tableCellStyle(stPre);
    else if (node._eff === 'table' && node._open) drawTableFrame(node, depth);
    var nodeFill2 = stPre.fillColor || fam0.fill;
    var nodeStroke2 = stPre.borderColor || fam0.border;
    // 검색 결과 — 어떤 스타일보다 우선해 또렷하게 (에디터와 동일).
    // 글자도 항상 진한 색 — 다크 모드에서 밝은 글자가 노란 배경에
    // 묻혀 안 보이던 문제 (라이트/다크 공통 고정색)
    // 도형 없음 (2026-08-08) — 테두리·채움 없이 글자만. 글자가 캔버스
    // 배경 위에 놓이므로 채움색에서 유도한 색이나 패밀리 색을 쓰면
    // 다크 모드에서 묻힌다. 본문 글자색(l2.text)이 두 모드 모두 안전하다.
    var noShape = !cell && (stPre.shapeType === 'none' || stPre.fillColor === 'transparent');
    var nodeText2 = stPre.textColor ||
      (noShape || stPre.fillColor === 'transparent' ? SKIN.fam.l2.text
        : (stPre.fillColor ? readableOn(stPre.fillColor) : fam0.text));
    if (SEARCHHIT === node.id) {
      // 검색 강조는 도형 없음이어도 박스를 그려 보여 준다 (에디터와 동일)
      noShape = false;
      nodeFill2 = '#FFE066'; nodeStroke2 = '#DC2626'; nodeText2 = '#1F1B16';
    }
    var kids = node.children || [];

    // 축 화살표는 **축 시작점마다** 그린다 (2026-08-07) — 예전에는
    // depth === 0 이라 맵 전체 시간배치에서만 나왔고, 서브트리에 걸면
    // 축도 화살촉도 없었다. 시작점 = 자식 레이아웃이 시간배치인데
    // 자기 자신은 축 위 노드가 아닌 노드.
    if (node._tlRole !== 'axis' && node._tlRole !== 'stack'
        && (node._eff === 'timeline' || node._eff === 'timeline-center')) {
      // 수평 시간축 화살표 — 에디터 Canvas 와 같은 규칙.
      //  · timeline        : 루트 오른쪽 변 → 마지막 주제 너머 **한 줄**
      //  · timeline-center : 중심 주제·2레벨 주제가 모두 축 위에 얹히므로
      //                      **노드 사이 빈 칸에만** 토막으로 긋는다
      //                      (한 줄로 그으면 선이 노드 글자를 가로지른다)
      var maxX = node._cx + node._w / 2;
      (function scan(n2) {
        maxX = Math.max(maxX, n2._cx + n2._w / 2);
        var ks = n2._open ? (n2.children || []) : [];
        for (var q = 0; q < ks.length; q++) if (ks[q]._cx != null) scan(ks[q]);
      })(node);
      var endX = maxX + 46;
      var onAxis = [node];
      if (node._eff === 'timeline-center') {
        var kids0 = node._open ? (node.children || []) : [];
        for (var q2 = 0; q2 < kids0.length; q2++) {
          // 축 위에 얹힌 노드만 — 그 하위(스택)는 축을 가리지 않는다
          if (kids0[q2]._cx != null && kids0[q2]._tlRole === 'axis') {
            onAxis.push(kids0[q2]);
          }
        }
        onAxis.sort(function (a, b) { return a._cx - b._cx; });
      }
      for (var q3 = 0; q3 < onAxis.length; q3++) {
        var segFrom = onAxis[q3]._cx + onAxis[q3]._w / 2;
        var segTo = q3 + 1 < onAxis.length
          ? onAxis[q3 + 1]._cx - onAxis[q3 + 1]._w / 2 : endX;
        el('line', { x1: segFrom, y1: node._cy, x2: segTo, y2: node._cy,
          stroke: '#C9BBA4', 'stroke-width': 2.2, 'stroke-linecap': 'round' }, world);
      }
      el('polygon', { points: (endX + 12) + ',' + node._cy + ' ' + (endX - 2) + ',' +
        (node._cy - 6) + ' ' + (endX - 2) + ',' + (node._cy + 6), fill: '#C9BBA4' }, world);
    }

    if (node._open) {
      for (var i = 0; i < kids.length; i++) {
        drawBranch(node, kids[i], depth);
        drawNode(kids[i], depth + 1, color);
      }
    }

    var g = el('g', { 'class': 'mm-node' + (SEL === node.id ? ' mm-selected' : '') }, world);
    DRAWN[node.id] = node; // 연결선 끝점 찾기 (drawConnectors)
    if (SEL === node.id && !cell) {
      // 에디터와 동일: 노드 테두리 "밖" 별도 점선 사각형으로 선택 표시
      // (도형 테두리 스타일을 바꾸면 원래 점선 테두리로 오해된다)
      el('rect', {
        x: node._cx - node._w / 2 - 5, y: node._cy - node._h / 2 - 5,
        width: node._w + 10, height: node._h + 10, rx: 12,
        fill: 'none', stroke: '#D97706', 'stroke-width': 1.8,
        'stroke-dasharray': '4 3'
      }, g);
    }
    g.addEventListener('click', function (ev) {
      ev.stopPropagation();
      if (panMoved) { panMoved = false; return; } // 끌어서 화면을 옮긴 직후는 선택이 아니다
      // 바로 열기 (2027-01-02) — 두 번째 누름(더블클릭)과 Ctrl·Shift·Alt 누름은 선택만
      if (node.go && /^https?:\/\//i.test(node.go) && !(ev.detail > 1) && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey && !ev.altKey) {
        window.open(node.go, '_blank', 'noopener,noreferrer');
      }
      SEL = node.id;
      // 맵에서 직접 조작하면 검색 강조 해제 (에디터 selectOne과 동일 —
      // 강조된 노드 자체를 클릭한 경우는 유지)
      if (SEARCHHIT && SEARCHHIT !== node.id) SEARCHHIT = null;
      render();
    });
    var isRoot = depth === 0;
    var x0 = node._cx - node._w / 2, y0 = node._cy - node._h / 2;
    var clipRef = null; // 그림을 도형 안으로 오리는 clipPath 주소 (특수 도형일 때만)
    // 원통: 글자는 뚜껑 아래부터 (에디터 sizeNodeForText.CYLINDER_CAP = 18 과 같은 값)
    var capY = stPre.shapeType === 'cylinder' ? 18 : 0;
    var reserve = cell && node.pos ? node.pos.tableOverhang || 0 : 0;
    if (!noShape) {
      var com = nodeBorderAttributes(stPre, isRoot, SEL === node.id, SEARCHHIT === node.id);
      com['class'] = 'mm-box';
      com.fill = nodeFill2;
      com.stroke = nodeStroke2;
      if (cell) {
        drawTableCellBox(g, Object.assign(com, { x: x0, y: y0, width: node._w, height: node._h,
          rx: 0, 'data-table-cell': node.id }));
        // An outside selection halo would be painted over by adjacent cells.
        if (SEL === node.id) el('rect', { x: x0 + 2, y: y0 + 2,
          width: node._w - 4, height: node._h - 4, fill: 'none', stroke: '#D97706',
          'stroke-width': 1.8, 'stroke-dasharray': '4 3', 'pointer-events': 'none' }, g);
      } else drawNodeShape(g, stPre.shapeType, x0, y0, node._w, node._h, isRoot, com);
      // 별·다이아몬드 같은 도형 안의 그림은 도형 모양으로 오린다 (에디터 NodeRenderer CLIP_SHAPES 와 같음, 2026-11-01)
      if (CLIP_SHAPES.indexOf(stPre.shapeType) >= 0) {
        clipRef = 'mmclip-' + String(node.id).replace(/[^A-Za-z0-9_-]/g, '_');
        var cpEl = el('clipPath', { id: clipRef }, g);
        drawNodeShape(cpEl, stPre.shapeType, x0, y0, node._w, node._h, isRoot, {});
        clipRef = 'url(#' + clipRef + ')';
      }
      // Match the editor's second, slightly inset outline for the double style.
      if (stPre.borderStyle === 'double') {
        drawDoubleBorder(g, stPre.shapeType, x0, y0, node._w, node._h, isRoot, com, cell);
      }
    }
    // 도형 없음 — 노드 아래 밑줄 (에디터 NodeRenderer node-underline 과 같은 규칙).
    // 색·굵기 = 들어오는 연결선과 같음, 테두리색을 고른 노드는 그 색
    if (noShape && !mediaOnly(node)) {
      el('line', { 'class': 'mm-underline', x1: x0, y1: y0 + node._h, x2: x0 + node._w, y2: y0 + node._h,
        stroke: stPre.borderColor || SKIN.edge, 'stroke-width': depth <= 1 ? 2.2 : 1.6,
        'stroke-linecap': 'butt', 'pointer-events': 'none' }, g);
    }

    var textColor = nodeText2;
    // 도형 없음 — 에디터가 박스를 글자에 딱 맞춰 보낸다(sizeNodeForText NO_SHAPE_PAD_X/Y = 0/3).
    // 같은 여백으로 그려야 글자가 밑줄을 넘거나 밑줄에 걸치지 않는다
    var tightBox = stPre.shapeType === 'none';
    var padXv = tightBox ? 0 : padXOf(node), padYv = tightBox ? 3 : padYOf(node);
    var tx = x0 + padXv;
    var iconW2 = node.icon ? (cell ? 24 : node._fs + 6) : 0;
    if (node.icon) {
      var iconY = cell ? node._cy - reserve / 2 + node._fs * 0.34 : y0 + capY + padYv + node._fs * 0.85;
      var ic = el('text', { x: tx, y: iconY, 'font-size': node._fs + 1 }, g);
      ic.textContent = node.icon;
      tx += iconW2;
    }
    // 텍스트 강조(취소선·하이라이트)·정렬·글꼴 + Markdown 표 — 에디터와 동일
    var st = node.style || {};
    var align = node.textAlign || (cell ? 'left' : 'center');
    // 표·코드 블록 전부 — 원문 순서 (에디터 nodeBlocks · sizeNodeForText 와 같은
    // 규칙, 2026-09-22): 각 블록은 자기 앞 글의 누적 줄 수(bAts)로 자리를 잡고,
    // 위·아래 여백(bGapA/bGapB, 에디터 blockGaps 동일)을 더한 블록 높이만큼 뒤
    // 줄과 다음 블록이 내려간다.
    var blocks = node._fixed ? splitNodeBlocks(node.text) : [];
    var hasBlocks = blocks.length > 0;
    var mdt = null, mdc = null; // 그리기 루프에서 블록마다 다시 묶는다
    // 표 — 행마다 높이가 다르다 (셀 '<br>' 줄바꿈, 2026-10-15). 한 줄짜리
    // 행은 예전 rowH2(=cellFs+10) 과 같은 값이 된다 (lineH*1 + 6).
    var cellFs = Math.max(10, node._fs - 2), cellLineH = cellFs + 4, tblH = 0;
    // 코드 패널 크기 — 에디터 mdCode.ts와 동일 (codeFs=fs-2, lineH=codeFs+6)
    var cFs = cellFs, cLineH = cFs + 6, cH = 0, cW = 0, CPX = 8, CPY = 6;
    var cHeadFs = Math.max(9, cFs - 2), cHeadH = cHeadFs + 10;
    var ms4 = (node._manualStarts && node._manualStarts.length) ? node._manualStarts : [0];
    var bAts = [], bHs = [], bGapA = [], bGapB = [], bBlockHs = [], blocksH = 0, bI, bK;
    for (bI = 0; bI < blocks.length; bI++) {
      bK = blocks[bI];
      bAts.push(bK.beforeLines < ms4.length ? ms4[bK.beforeLines] : node._lines.length);
      if (bK.k === 't') {
        bK.rowHs = [rowHOf2(bK.headers, cellLineH)];
        bK.tblH = bK.rowHs[0];
        for (var rhi = 0; rhi < bK.rows.length; rhi++) {
          bK.rowHs.push(rowHOf2(bK.rows[rhi], cellLineH));
          bK.tblH += bK.rowHs[bK.rowHs.length - 1];
        }
        bHs.push(13 + bK.tblH); // 13 = 복사(⧉) 스트립 — 표 바깥 위 (에디터 MD_TABLE_COPY_STRIP 동일)
      } else if ((bK.rr = codeRenderFor(bK))) {
        // 손으로 폭을 정한 노드 — 그림을 노드 폭에 맞춘다 (에디터 layoutParsedCode fitW 와 같음)
        if (node.pos && node.pos.mw) {
          var fw = node._w - padXOf(node) * 2 - CPX * 2;
          if (fw >= 40) bK.rr = { kind: bK.rr.kind, nw: bK.rr.nw, nh: bK.rr.nh, src: bK.rr.src, doc: bK.rr.doc, w: Math.round(fw), h: Math.max(1, Math.min(3000, Math.round(bK.rr.nh * fw / Math.max(1, bK.rr.nw)))) };
        }
        // 그린 Mermaid·HTML — 에디터 mdCode.layoutParsedCode 와 같은 식
        bK.cH = cHeadH + bK.rr.h + CPY * 2;
        bK.cW = Math.ceil(Math.max(bK.rr.w, cellsOf(bK.lang || 'code') * cHeadFs * CELL_RATIO + cHeadFs * 7 + 16)) + CPX * 2;
        bHs.push(bK.cH);
      } else {
        bK.cH = cHeadH + bK.code.length * cLineH + CPY * 2;
        var cw0 = 0;
        for (var cwi = 0; cwi < bK.code.length; cwi++) {
          // 격자 폭 — 에디터 mdCode.monoMeasure 와 같은 계산
          cw0 = Math.max(cw0, cellsOf(bK.code[cwi]) * cFs * CELL_RATIO);
        }
        cw0 = Math.max(cw0, cellsOf(bK.lang || 'code') * cHeadFs * CELL_RATIO + cHeadFs * 7 + 16);
        bK.cW = Math.ceil(cw0) + CPX * 2;
        bHs.push(bK.cH);
      }
    }
    for (bI = 0; bI < blocks.length; bI++) {
      var bNextAt = bI + 1 < blocks.length ? bAts[bI + 1] : -1;
      bGapA.push(bAts[bI] > 0 || bI > 0 ? 6 : 0);
      bGapB.push(node._lines.length > bAts[bI] && (bNextAt < 0 || bNextAt > bAts[bI]) ? 6 : 0);
      bBlockHs.push(bHs[bI] + bGapA[bI] + bGapB[bI]);
      blocksH += bBlockHs[bI];
    }
    // li 번째 줄이 그 위 블록들 때문에 아래로 밀리는 양
    function bShiftAt(li) {
      var sh = 0;
      for (var k = 0; k < bAts.length; k++) if (li >= bAts[k]) sh += bBlockHs[k];
      return sh;
    }
    // 텍스트 중간 인라인 사진(기사 붙여넣기) — 에디터 layoutInlineImages와
    // 동일 규칙: afterLine(논리 줄)을 _manualStarts로 래핑 줄 자리로 바꿔
    // 각 줄(flowTops)·사진(flowBands)의 세로 위치를 구한다.
    var inImgs = node.images && node.images.length ? node.images : null;
    var inScaled = null, flowTops = null, flowBands = null;
    var flowH = node._lines.length * node._lineH;
    if (inImgs) {
      var innerW2 = Math.max(40, node._w - padXOf(node) * 2);
      inScaled = inImgs.map(function (im) {
        var s2 = Math.min(1, innerW2 / Math.max(1, im.w));
        return { w: Math.round(im.w * s2), h: Math.round(im.h * s2) };
      });
      var ws2 = (node._manualStarts && node._manualStarts.length) ? node._manualStarts : [0];
      var insAt2 = inImgs.map(function (im) {
        var a2 = Math.max(0, Math.round(im.afterLine || 0));
        return a2 < ws2.length ? ws2[a2] : node._lines.length;
      });
      flowTops = []; flowBands = [];
      var yy = 0, IPAD = 3;
      for (var fi = 0; fi <= node._lines.length; fi++) {
        for (var fk = 0; fk < inImgs.length; fk++) {
          if (insAt2[fk] !== fi) continue;
          flowBands.push({ idx: fk, top: yy + IPAD });
          yy += inScaled[fk].h + IPAD * 2;
        }
        if (fi < node._lines.length) { flowTops.push(yy); yy += node._lineH; }
      }
      flowH = yy;
    }
    // 노드 안 사진(레거시 단일 — 텍스트 아래) — 인라인 사진이 있으면 생략
    var img = null;
    if (!inImgs && node.image && node.image.src) {
      var innerW = Math.max(40, node._w - padXOf(node) * 2);
      var isc = Math.min(1, innerW / Math.max(1, node.image.w));
      img = { w: Math.round(node.image.w * isc), h: Math.round(node.image.h * isc) };
    }
    var imgGap = img && (node._lines.length || hasBlocks) ? 6 : 0;
    // 표·코드·사진이 있으면 세로 스택. 도형 없음도 에디터처럼 박스 세로 가운데에 둔다
    var stacked = !!(cell || hasBlocks || img || inImgs || tightBox);
    var contentH = flowH + blocksH + (img ? img.h + imgGap : 0);
    var topY = node._cy + (capY - reserve - contentH) / 2;
    var anchor = align === 'center' ? 'middle' : (align === 'right' ? 'end' : 'start');
    // 체크리스트 항목(- [x] …) — 에디터가 실어 보낸 래핑 줄 범위(_checks).
    // 항목의 모든 줄은 글리프 폭만큼 들여쓰고 첫 줄에 체크박스를 그린다
    // (읽기 전용 — 리치 노드 P2)
    var cks = node._checks || null;
    var CKW = Math.round(node._fs * 0.95) + 7;
    // 인라인 마커 상태를 자동 줄바꿈 사이로 이월 (수동 \n 시작 줄에서 리셋)
    var markCarry;
    for (var li = 0; li < node._lines.length; li++) {
      // 인라인 강조(부분 텍스트) — 에디터 inlineMarks.ts와 동일 규칙:
      // **굵게** *기울임* ~~취소선~~ __밑줄__ ==하이라이트== (마커는 숨김)
      if (!node._manualStarts || node._manualStarts.indexOf(li) >= 0) markCarry = undefined;
      var restTxt = '';
      if (node._manualStarts) {
        for (var lj = li + 1; lj < node._lines.length && node._manualStarts.indexOf(lj) < 0; lj++) restTxt += node._lines[lj];
      }
      var segParse = parseInlineSegsState(node._lines[li], markCarry, restTxt);
      markCarry = segParse.end;
      var segs = segParse.segs;
      var segWs = [], lw2 = 0, si;
      var baseW2 = isRoot ? 700 : (depth === 1 ? 600 : 500);
      for (si = 0; si < segs.length; si++) {
        segWs.push(measureReal(segs[si].t, node._fs,
          segs[si].b ? 700 : baseW2, segs[si].i,
          segs[si].c ? CODE_FONT : node._ff));
        lw2 += segWs[si];
      }
      // 이 줄이 체크 항목에 속하면 글리프 폭을 줄 폭에 더한다 (들여쓰기)
      var ck0 = null;
      if (cks) {
        for (var cki = 0; cki < cks.length; cki++) {
          if (li >= cks[cki].a && li < cks[cki].e) { ck0 = cks[cki]; break; }
        }
      }
      var ckw2 = ck0 ? CKW : 0;
      lw2 += ckw2;
      // ★ 줄이 칸보다 넓으면 그 줄만 눌러 맞춘다 (2026-11-27 사용자 보고: 노드 아이콘이 글과 겹치고
      //   긴 글이 박스 밖으로 넘친다). 줄바꿈은 앱이 Pretendard 로 잰 것인데, 이 PC 에 그 글꼴이
      //   없거나(오프라인·암호 HTML 은 웹 글꼴 차단) 대체 글꼴이 더 넓으면 줄이 아이콘 밑·박스 밖으로
      //   밀린다. 칸 = 박스 폭 − 좌우 여백 − 아이콘 − 오른쪽 표시(마커) 자리.
      var availW = node._w - padXv * 2 - iconW2 -
        (node._marksW != null ? node._marksW : (markerCount(node) ? markerCount(node) * (node._fs + 1 + 3) + 5 : 0));
      var squeeze = 0;
      if (availW > 8 && lw2 > availW + 0.5 && lw2 - ckw2 > 0) {
        squeeze = Math.max(0.5, (availW - ckw2) / (lw2 - ckw2));
        for (si = 0; si < segWs.length; si++) segWs[si] *= squeeze;
        lw2 = ckw2 + (lw2 - ckw2) * squeeze;
      }
      // 표(tAt)·코드 패널(cAt) 뒤 줄은 그 높이만큼 아래로 (원문 순서 보존)
      var baseY = stacked
        ? topY + (flowTops ? flowTops[li] : li * node._lineH) +
          bShiftAt(li) +
          node._lineH / 2 + node._fs * 0.34
        : y0 + capY + padYv + node._fs * 0.85 + li * node._lineH;
      // 중앙 정렬은 아이콘(왼쪽)·마커(오른쪽) 영역을 뺀 띠의 중앙 —
      // 박스 중앙 기준이면 긴 줄이 아이콘/마커와 겹친다 (에디터와 동일 보정)
      var mW2 = node._marksW != null ? node._marksW
        : (markerCount(node) ? markerCount(node) * (node._fs + 1 + 3) + 5 : 0);
      var sx = align === 'center'
        ? x0 + node._w / 2 + (iconW2 - mW2) / 2 - lw2 / 2
        : (align === 'right' ? x0 + node._w - padXv - mW2 - lw2 : tx);
      if (ck0 && li === ck0.a) {
        // 체크박스 글리프 — 항목 첫 줄 왼쪽 (에디터와 동일 좌표 규칙).
        // **누를 수 있다** (2026-08-09 요청) — 예전에는 읽기 전용이라
        // 뷰어에서 할 일을 표시할 수 없었다. 토글은 이 브라우저에
        // 저장되어(localStorage) 다시 열어도 남는다 — 원본 맵 파일은
        // 바뀌지 않으므로, 맵에 남기려면 에디터에서 체크해야 한다.
        var bs = Math.round(node._fs * 0.95);
        var bx3 = sx, by3 = (baseY - node._fs * 0.34) - bs / 2;
        var ckOn = checkState(node.id, ck0.s, ck0.c);
        var ckG = el('g', { 'class': 'mm-check', style: 'cursor:pointer' }, g);
        var ttl = el('title', {}, ckG);
        ttl.textContent = ckOn ? MML.checkToUndone : MML.checkToDone;
        el('rect', { x: bx3, y: by3, width: bs, height: bs, rx: 3,
          fill: ckOn ? '#22A06B' : 'none',
          stroke: ckOn ? '#22A06B' : '#8B94A3', 'stroke-width': 1.5,
          'data-viewer-check': ckOn ? '1' : '0' }, ckG);
        if (ckOn) {
          el('path', { d: 'M ' + (bx3 + bs * 0.24) + ' ' + (by3 + bs * 0.54) +
            ' L ' + (bx3 + bs * 0.44) + ' ' + (by3 + bs * 0.72) +
            ' L ' + (bx3 + bs * 0.78) + ' ' + (by3 + bs * 0.3),
            fill: 'none', stroke: '#fff', 'stroke-width': 1.8,
            'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, ckG);
        }
        // 누르기 쉬우라고 **글리프보다 넓은 투명 판**을 덮는다 —
        // 13px 사각형만 판정하면 조금만 빗나가도 노드가 선택된다
        var pad = 6;
        var hitR = el('rect', { x: bx3 - pad, y: by3 - pad,
          width: bs + pad * 2, height: bs + pad * 2,
          fill: 'transparent' }, ckG);
        (function (nid, seq2) {
          hitR.addEventListener('click', function (ev) {
            ev.stopPropagation();
            toggleCheck(nid, seq2);
          });
        })(node.id, ck0.s);
      }
      var segX = [], accX = sx + ckw2;
      for (si = 0; si < segs.length; si++) { segX.push(accX); accX += segWs[si]; }
      for (si = 0; si < segs.length; si++) {
        if ((st.highlight || segs[si].h) && segs[si].t.replace(/\s/g, '')) {
          el('rect', { x: segX[si] - 2, y: baseY - node._fs * 1.06,
            width: segWs[si] + 4, height: node._fs * 1.44, rx: 2,
            fill: SKIN.hl }, g);
        } else if (segs[si].c && segs[si].t.replace(/\s/g, '')) {
          // 인라인 코드 — 회색 배경 띠 (에디터와 동일 고정색)
          el('rect', { x: segX[si] - 2, y: baseY - node._fs * 1.06,
            width: segWs[si] + 4, height: node._fs * 1.44, rx: 3,
            fill: CODE_BG }, g);
        }
      }
      var tEl = el('text', { y: baseY, 'font-size': node._fs, fill: textColor }, g);
      if (node._ff) tEl.setAttribute('font-family', node._ff);
      for (si = 0; si < segs.length; si++) {
        var sp = el('tspan', {
          x: segX[si],
          'font-weight': segs[si].b ? 700 : (isRoot ? 700 : (depth === 1 ? 600 : 500)),
          'font-style': segs[si].i ? 'italic' : 'normal'
        }, tEl);
        // 형광펜(노란 띠) 위 글자는 진한 고정색 — 다크 모드에서 밝은
        // 글자가 노란 배경에 묻히던 문제. 단 지정 글자색이 있으면 그
        // 색이 우선 (에디터와 동일 규칙)
        if (st.highlight || segs[si].h) sp.setAttribute('fill', st.textColor || '#1F1B16');
        else if (segs[si].c) {
          sp.setAttribute('fill', CODE_TEXT);
          sp.setAttribute('font-family', CODE_FONT);
        } else if (segs[si].col) sp.setAttribute('fill', adaptColorOn(segs[si].col, noShape ? (SKIN === SKIN_DARK ? '#14171D' : '#FFFFFF') : nodeFill2));
        var deco = [];
        if (st.strike || segs[si].s) deco.push('line-through');
        if (st.underline || segs[si].u) deco.push('underline');
        if (deco.length) sp.setAttribute('text-decoration', deco.join(' '));
        sp.textContent = segs[si].t;
        if (squeeze && segs[si].t) {
          sp.setAttribute('textLength', String(Math.max(0.1, segWs[si])));
          sp.setAttribute('lengthAdjust', 'spacingAndGlyphs');
        }
      }
    }
    var bAcc = 0; // 앞선 블록들의 높이 누적
    for (bI = 0; bI < blocks.length; bI++) {
      // 블록 상단: 텍스트 중간이면 그 줄 경계, 끝이면 모든 텍스트 아래 (에디터 파리티)
      var bBase = bAts[bI] >= node._lines.length
        ? flowH
        : (bAts[bI] > 0
            ? (flowTops ? flowTops[bAts[bI] - 1] : (bAts[bI] - 1) * node._lineH) + node._lineH
            : 0);
      var bTop = topY + bBase + bAcc + bGapA[bI];
      bAcc += bBlockHs[bI];
      if (blocks[bI].k === 't') {
      // Markdown 표 그리기 — 헤더 행 배경 + 격자선 + 셀 텍스트
      mdt = blocks[bI]; tblH = mdt.tblH;
      var gridC = color || textColor;
      var tblX = x0 + padXOf(node);
      // 블록 맨 위 13px = 복사(⧉) 스트립, 격자는 그 아래
      var tStripY = bTop;
      var tblY = tStripY + 13;
      var colWs = [], ci, ri, mmax;
      for (ci = 0; ci < mdt.headers.length; ci++) {
        mmax = cellWidestW(mdt.headers[ci], cellFs);
        for (ri = 0; ri < mdt.rows.length; ri++) {
          mmax = Math.max(mmax, cellWidestW(mdt.rows[ri][ci] || '', cellFs));
        }
        colWs.push(Math.max(26, Math.ceil(mmax) + 12));
      }
      var tblW = 0;
      for (ci = 0; ci < colWs.length; ci++) tblW += colWs[ci];
      el('rect', { x: tblX, y: tblY, width: tblW, height: mdt.rowHs[0],
        fill: gridC, opacity: 0.16 }, g);
      el('rect', { x: tblX, y: tblY, width: tblW, height: tblH, fill: 'none',
        stroke: gridC, 'stroke-width': 1, opacity: 0.75 }, g);
      var allRows = [mdt.headers].concat(mdt.rows);
      for (ri = 1; ri < allRows.length; ri++) {
        el('line', { x1: tblX, y1: tblY + rowTop2(mdt.rowHs, ri),
          x2: tblX + tblW, y2: tblY + rowTop2(mdt.rowHs, ri),
          stroke: gridC, 'stroke-width': 0.7, opacity: 0.55 }, g);
      }
      var vlx = tblX;
      for (ci = 1; ci < colWs.length; ci++) {
        vlx += colWs[ci - 1];
        el('line', { x1: vlx, y1: tblY, x2: vlx, y2: tblY + tblH,
          stroke: gridC, 'stroke-width': 0.7, opacity: 0.55 }, g);
      }
      for (ri = 0; ri < allRows.length; ri++) {
        var cellX = tblX;
        for (ci = 0; ci < allRows[ri].length; ci++) {
          // 셀 안 '<br>' = 줄바꿈 (2026-10-15) — 줄마다 <text> 하나,
          // 행 안에서 세로 가운데로 모은다 (에디터 cellLineY 와 같은 식)
          var cLns = cellLines2(allRows[ri][ci] || '');
          for (var lk = 0; lk < cLns.length; lk++) {
          var cellT = el('text', {
            y: tblY + rowTop2(mdt.rowHs, ri)
              + cellLineY2(cellLineH, cellFs, mdt.rowHs[ri], cLns.length, lk),
            'font-size': cellFs, fill: textColor
          }, g);
          if (node._ff) cellT.setAttribute('font-family', node._ff);
          // 셀 안 인라인 마커(굵게·코드·기울임 표시) — **마커 문자는
          // 숨기고 서식만 입힌다** (에디터 NodeRenderer 의 셀 렌더와 같다).
          // 예전에는 원문을 그대로 넣어 백틱·별표가 글자로 보였다.
          var cSegs = parseInlineSegs(cLns[lk]);
          // GFM 열 정렬 — 구간 폭을 먼저 재고 시작 x 를 정한다 (에디터와 동일)
          var segWs2 = [], textW2 = 0, sk0;
          for (sk0 = 0; sk0 < cSegs.length; sk0++) {
            var w0 = measureReal(cSegs[sk0].t, cellFs, (ri === 0 || cSegs[sk0].b) ? 700 : 400, cSegs[sk0].i, node._ff);
            segWs2.push(w0); textW2 += w0;
          }
          var al2 = (mdt.aligns && mdt.aligns[ci]) || 'left';
          var cx2 = al2 === 'center' ? cellX + colWs[ci] / 2 - textW2 / 2
            : al2 === 'right' ? cellX + colWs[ci] - 6 - textW2
            : cellX + 6;
          for (var sk = 0; sk < cSegs.length; sk++) {
            var sg2 = cSegs[sk];
            var bold2 = (ri === 0 || sg2.b) ? 700 : 400;
            var csp = el('tspan', {
              x: cx2, 'font-weight': bold2,
              'font-style': sg2.i ? 'italic' : 'normal'
            }, cellT);
            // ★ 코드 구간이라고 **고정폭 글꼴로 바꾸지 않는다.** 에디터의
            // 셀 렌더도 굵기·기울임·밑줄만 입힌다(NodeRenderer). 글꼴을
            // 바꾸면 글자가 넓어져 열 폭(근사 측정)을 넘어선다 — 실측으로
            // 잡았다(넘침 +22~+82px → 에디터와 같은 -10~+2px).
            var deco2 = [];
            if (sg2.s) deco2.push('line-through');
            if (sg2.u) deco2.push('underline');
            if (deco2.length) csp.setAttribute('text-decoration', deco2.join(' '));
            if (sg2.col) csp.setAttribute('fill', adaptColorOn(sg2.col, noShape ? (SKIN === SKIN_DARK ? '#14171D' : '#FFFFFF') : nodeFill2));
            csp.textContent = sg2.t;
            cx2 += segWs2[sk];
          }
          }
          cellX += colWs[ci];
        }
      }
      // 표 복사(⧉) — 표 바깥 오른쪽 위 스트립 (머리글과 겹치지 않음,
      // 에디터 파리티: 엑셀·웹 에디터 붙여넣기)
      var tCopyHit = el('rect', { x: tblX + tblW - cellFs * 2.2, y: tStripY,
        width: cellFs * 2.2, height: 13, fill: 'transparent' }, g);
      var tCopyT = el('text', { x: tblX + tblW, y: tStripY + 6.5 + cellFs * 0.34,
        'text-anchor': 'end', 'font-size': Math.max(8, cellFs - 1),
        'font-weight': 700, fill: '#475569' }, g);
      tCopyT.textContent = '⧉';
      tCopyT.setAttribute('title', MML.copyTable);
      tCopyT.style.cursor = 'pointer';
      tCopyHit.style.cursor = 'pointer';
      (function (hdrs, rws, btnEl, hitEl) {
        var run = function (ev) {
          ev.stopPropagation();
          copyTableData(hdrs, rws, btnEl);
        };
        btnEl.addEventListener('click', run);
        hitEl.addEventListener('click', run);
      })(mdt.headers, mdt.rows, tCopyT, tCopyHit);
      } else {
      // 노드 속 코드 블록 — 헤더(언어 라벨 + ⧉ 복사) + 모노 줄 (에디터 파리티)
      mdc = blocks[bI]; cH = mdc.cH; cW = mdc.cW;
      var codeY = bTop;
      var codeX = node._cx - cW / 2;
      el('rect', { x: codeX, y: codeY, width: cW, height: cH, rx: 5,
        fill: CODE_BG, stroke: '#D8DDE4', 'stroke-width': 1 }, g);
      el('line', { x1: codeX, x2: codeX + cW, y1: codeY + cHeadH, y2: codeY + cHeadH,
        stroke: '#D8DDE4', 'stroke-width': 1 }, g);
      var headBase = codeY + cHeadH / 2 + cHeadFs * 0.34;
      var langT = el('text', { x: codeX + CPX, y: headBase, 'text-anchor': 'start',
        'font-size': cHeadFs, fill: '#64748B', 'font-family': CODE_FONT }, g);
      langT.textContent = mdc.lang || 'code';
      var copyT = el('text', { x: codeX + cW - CPX, y: headBase, 'text-anchor': 'end',
        'font-size': cHeadFs, fill: '#475569' }, g);
      copyT.textContent = '⧉';
      copyT.setAttribute('title', MML.copyCode);
      copyT.style.cursor = 'pointer';
      (function (codeJoined, btnEl) {
        btnEl.addEventListener('click', function (ev) {
          ev.stopPropagation();
          copyText(codeJoined, btnEl);
        });
      })(mdc.code.join('\n'), copyT);
      if (mdc.rr) {
        var rr = mdc.rr, rX = codeX + (cW - rr.w) / 2, rY = codeY + cHeadH + CPY;
        if (rr.kind === 'mermaid') {
          var rIm = el('image', { x: rX, y: rY, width: rr.w, height: rr.h, preserveAspectRatio: 'xMidYMid meet' }, g);
          rIm.setAttribute('href', rr.src);
          rIm.style.pointerEvents = 'none';
        } else {
          // HTML — 스크립트가 돌지 않는 샌드박스 칸 (sandbox="" + 문서 안 CSP)
          var rFo = el('foreignObject', { x: rX, y: rY, width: rr.w, height: rr.h }, g);
          rFo.style.pointerEvents = 'none';
          var rIf = document.createElement('iframe');
          rIf.setAttribute('sandbox', '');
          rIf.setAttribute('title', 'html');
          rIf.tabIndex = -1;
          rIf.width = String(rr.nw); rIf.height = String(rr.nh);
          rIf.style.cssText = 'border:0;display:block;background:#fff;pointer-events:none;transform-origin:0 0' +
            (rr.w !== rr.nw ? ';transform:scale(' + (rr.w / rr.nw) + ')' : '');
          rIf.srcdoc = rr.doc || '';
          rFo.appendChild(rIf);
        }
      }
      for (var cli = 0; !mdc.rr && cli < mdc.code.length; cli++) {
        var cLine = mdc.code[cli].replace(/ /g, '\u00A0');
        var cT = el('text', {
          x: gridXAttr(cLine, cFs, codeX + CPX),
          y: codeY + cHeadH + CPY + cli * cLineH + cLineH / 2 + cFs * 0.34,
          'text-anchor': 'start', 'font-size': cFs, fill: CODE_TEXT,
          'font-family': CODE_FONT
        }, g);
        cT.setAttribute('xml:space', 'preserve');
        cT.textContent = cLine;
      }
      }
    }
    if (flowBands) {
      // 텍스트 중간 인라인 사진 — 원문 위치(afterLine) 밴드에 그린다
      for (var bi = 0; bi < flowBands.length; bi++) {
        var bd = flowBands[bi];
        el('image', {
          'clip-path': clipRef || undefined,
          href: inImgs[bd.idx].src,
          x: node._cx - inScaled[bd.idx].w / 2, y: topY + bd.top,
          width: inScaled[bd.idx].w, height: inScaled[bd.idx].h,
          preserveAspectRatio: 'xMidYMid meet'
        }, g);
      }
    }
    if (img) {
      // 노드 안 사진 — 텍스트(·표) 아래 가운데 정렬
      var imgY = topY + contentH - img.h;
      el('image', {
        'clip-path': clipRef || undefined,
        href: node.image.src,
        x: node._cx - img.w / 2, y: imgY,
        width: img.w, height: img.h,
        preserveAspectRatio: 'xMidYMid meet'
      }, g);
    }

    // 그림 노드 내용 접기 칩 (에디터 ContentFoldControl 과 같은 뜻, 2026-10-28) — 들어오는 쪽 가장자리.
    // 접힘: "1" 칩을 누르면 편다. 펼침: 그 자리에 마우스를 올리면 (−) 가 보이고 누르면 접는다.
    if (node.mf && depth > 0 && chipLayer) {
      (function (n) {
        var cx = cell ? x0 + 9 : n.side === 'left' ? x0 + n._w + 11 : x0 - 11, cy = n._cy;
        var cg = el('g', { 'class': n._mfold ? 'mm-mf' : 'mm-mf mm-mf-open', transform: 'translate(' + cx + ',' + cy + ')' }, chipLayer);
        cg.style.cursor = 'pointer';
        var tt = document.createElementNS('http://www.w3.org/2000/svg', 'title');
        tt.textContent = n._mfold ? (MML.mediaUnfold || '1') : (MML.mediaFold || '-');
        cg.appendChild(tt);
        el('circle', { r: 13, fill: 'transparent' }, cg);
        if (n._mfold) {
          el('circle', { r: 8.5, fill: color, stroke: color, 'stroke-width': 1.4 }, cg);
          var ct = el('text', { y: 3.4, 'text-anchor': 'middle', 'font-size': 9.5, 'font-weight': 700, fill: '#fff' }, cg);
          ct.textContent = '1';
        } else {
          el('circle', { 'class': 'mm-mf-ic', r: 8.5, fill: '#fff', stroke: color, 'stroke-width': 1.4 }, cg);
          el('line', { 'class': 'mm-mf-ic', x1: -4, y1: 0, x2: 4, y2: 0, stroke: color, 'stroke-width': 1.6, 'stroke-linecap': 'round' }, cg);
        }
        cg.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
        cg.addEventListener('click', function (ev) { ev.stopPropagation(); setMediaFold(n, !n._mfold); render(); });
      })(node);
    }

    if (node.tags && node.tags.length) {
      // 노드 오른쪽 경계를 넘으면 다음 줄로 (에디터 layoutTagRows 와 같은 규칙, 2026-10-23)
      // 태그는 **내용의 왼쪽 끝**에서 (에디터와 같음, 2026-11-01) — 도형 없음은 박스 = 내용
      var tagIn = Math.max(0, padXv), bx2 = x0 + tagIn, tRow = 0;
      for (var ti = 0; ti < node.tags.length; ti++) {
        var label = node.tags[ti];
        var bw2 = measureText(label, 9.5) + 14;
        if (bx2 > x0 + tagIn && bx2 + bw2 > x0 + node._w - 4) { tRow++; bx2 = x0 + tagIn; }
        var tY = node._cy + node._h / 2 - reserve + (tightBox ? 1 : 4) + tRow * (TAG_H + 4);
        // 배경을 불투명하게(흰 바탕 + 파스텔 칩) — 반투명이면 뒤로 지나가는
        // 연결선이 비쳐 태그와 겹쳐 보인다.
        el('rect', { x: bx2, y: tY, width: bw2, height: TAG_H,
          rx: 3, fill: SKIN.tagBase }, g);
        el('rect', { x: bx2, y: tY, width: bw2, height: TAG_H,
          rx: 3, fill: color + '1A', stroke: color + '55', 'stroke-width': 0.8 }, g);
        var bt = el('text', { x: bx2 + 7, y: tY + TAG_H - 4,
          'font-size': 9.5, 'font-weight': 600, fill: color }, g);
        bt.textContent = label;
        bx2 += bw2 + 4;
      }
    }

    // Content markers — one per kind, sized like the node's leading icon
    // (에디터 인디케이터와 동일: 🔗 링크, 📝 노트, 📎 파일, ▶️ 멀티미디어).
    // 툴팁·클릭 동작 모두 에디터 파리티(nodeContent.ts): 호버 = 복수면
    // "종류 N개", 단수면 이름/URL. 클릭 = 단수는 바로 열고, 복수는 마커
    // 옆 선택 팝업(openChooser). 노트만 상세 패널(에디터 노트 뷰어 팝업도
    // 우상단이라 파리티가 맞다).
    var files = [], media = [], ai;
    if (node.attachments) {
      for (ai = 0; ai < node.attachments.length; ai++) {
        (node.attachments[ai].kind === 'audio' || node.attachments[ai].kind === 'video'
          ? media : files).push(node.attachments[ai]);
      }
    }
    var markers = [];
    function attachmentRows(arr, icon) {
      var rows = [];
      for (var i2 = 0; i2 < arr.length; i2++) {
        rows.push({
          icon: icon,
          label: arr[i2].name + (arr[i2].href ? (arr[i2].external ? ' ↗' : '') : ' ' + (arr[i2].localOnly ? MML.localOnly : MML.fileMissing)),
          title: arr[i2].name,
          act: openAttachmentHref(arr[i2])
        });
      }
      return rows;
    }
    if (node.links && node.links.length) {
      (function (links) {
        markers.push({ kind: 'link', n: links.length,
          tip: links.length > 1 ? mmFmt(MML.linksN, { n: links.length })
            : (links[0].label || links[0].url),
          act: (links.length === 1
          ? function () { window.open(links[0].url, '_blank'); }
          : function (mk) {
              var rows = [];
              for (var li = 0; li < links.length; li++) {
                (function (l) {
                  rows.push({ icon: '🔗', label: l.label || l.url, title: l.url,
                    act: function () { window.open(l.url, '_blank'); } });
                })(links[li]);
              }
              openChooser(mk, rows);
            }) });
      })(node.links);
    }
    if (node.notes && node.notes.length) {
      // 노트 종류별 개별 마커 — 클릭하면 그 종류의 노트만 상세 패널에 표시
      for (var nk = 0; nk < NOTE_KIND_ORDER.length; nk++) {
        (function (kind) {
          var def = NOTE_STYLE[kind];
          var blocks = notesOf(node, def.type);
          if (!blocks.length) return;
          markers.push({
            kind: kind, n: blocks.length,
            tip: blocks.length > 1 ? mmFmt(MML.kindN, { label: def.label, n: blocks.length }) : def.label,
            act: function () { showDetail(node, kind); }
          });
        })(NOTE_KIND_ORDER[nk]);
      }
    }
    if (files.length) {
      markers.push({ kind: 'file', n: files.length,
        tip: files.length > 1 ? mmFmt(MML.filesN, { n: files.length }) : files[0].name,
        act: (files.length === 1 && files[0].href
        ? function () { window.open(files[0].href, '_blank'); }
        : function (mk) { openChooser(mk, attachmentRows(files, '📎')); }) });
    }
    if (media.length) {
      markers.push({ kind: 'media', n: media.length,
        tip: media.length > 1 ? mmFmt(MML.mediaN, { n: media.length }) : media[0].name,
        act: (media.length === 1 && media[0].href
        ? function () { window.open(media[0].href, '_blank'); }
        : function (mk) { openChooser(mk, attachmentRows(media, '▶️')); }) });
    }
    if (node.go) {
      // Site 표식 — 노드 오른쪽 위 모서리 (에디터 OpenBadge 와 같은 자리·크기). 노드 크기에는 넣지 않는다
      var ob = el('g', { 'data-open-badge': 'site' }, g);
      el('title', {}, ob).textContent = mmFmt(MML.directOpen, { url: node.go });
      el('rect', { x: x0 + node._w - 26, y: y0 - 8, width: 30, height: 15, rx: 7.5, fill: '#1D4ED8', stroke: '#FFFFFF', 'stroke-width': 1 }, ob);
      el('text', { x: x0 + node._w - 11, y: y0 + 3, 'text-anchor': 'middle', 'font-size': 9.5, 'font-weight': 700, fill: '#FFFFFF' }, ob).textContent = 'Site';
    }
    if (markers.length) {
      var mfs = node._fs + 1; // same size as the node's leading icon
      // INSIDE the box, right of the text (leading-icon style) — the measure
      // pass reserved node._marksW so every marker fits within the border.
      var mx0 = x0 + node._w - padXOf(node) - markers.length * (mfs + 3) + 3;
      for (var mi = 0; mi < markers.length; mi++) {
        var mk = drawMarkerGlyph(g, markers[mi].kind, mx0 + mfs / 2, node._cy - reserve / 2, mfs + 2);
        if (markers[mi].tip) {
          var tt = el('title', {}, mk); // SVG 네이티브 툴팁 — 호버 시 URL/이름 표시
          tt.textContent = markers[mi].tip;
        }
        // 개수 배지 — 2개 이상이면 글리프 오른쪽 위에 작은 숫자.
        // 에디터 NodeRenderer 와 같은 규칙·같은 자리(icSize/2+2, -icSize/2+3).
        // 없으면 "몇 개가 들어 있는지" 열어 보기 전에는 알 수 없다.
        if (markers[mi].n > 1) {
          var icS = mfs + 2;
          var cnt = el('text', {
            x: mx0 + mfs / 2 + icS / 2 + 2, y: node._cy - reserve / 2 - icS / 2 + 3,
            'font-size': 8, 'font-weight': 700, fill: SKIN.accent,
            'text-anchor': 'middle', 'data-marker-count': markers[mi].kind
          }, mk);
          cnt.textContent = String(markers[mi].n);
        }
        (function (act, mkEl) {
          mkEl.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
          // act는 마커 엘리먼트를 받는다 — 선택 팝업을 마커 옆에 띄운다.
          mkEl.addEventListener('click', function (ev) { ev.stopPropagation(); act(mkEl); });
        })(markers[mi].act, mk);
        mx0 += mfs + 3;
      }
    }

    if (kids.length) {
      // 접기 토글 위치 — 레이아웃 종류로 "결정론적으로" 정한다. 예전의
      // 자식 좌표 평균 방향 방식은 같은 레이아웃에서도 자식 수·높이에
      // 따라 노드마다 하단/오른쪽이 뒤섞이는 문제가 있었다 (2026-07:
      // 트리·오른쪽에서 자식이 적은 노드만 토글이 오른쪽에 붙던 현상).
      // 방사형·양쪽/타임라인처럼 방향이 데이터에 달린 레이아웃만 자식
      // 좌표 평균으로 판단한다. (에디터 CollapseControl과 동일 규칙)
      var effT = node._eff || '';
      var sd = node.side;
      if (node._open) {
        var adx = 0, ady = 0, acnt = 0;
        for (var kg = 0; kg < kids.length; kg++) {
          if (kids[kg]._cx == null) continue;
          adx += kids[kg]._cx - node._cx;
          ady += kids[kg]._cy - node._cy;
          acnt++;
        }
        if (acnt) {
          sd = Math.abs(ady) > Math.abs(adx)
            ? (ady > 0 ? 'down' : 'up')
            : (adx > 0 ? 'right' : 'left');
        }
      }
      // **연결선이 노드를 떠나는 지점**에 아이콘을 놓는다 (2026-08-05).
      // 트리·진행트리는 변 한가운데가 아니라 왼쪽 스파인에서 선이
      // 시작한다 — drawEdge 의 경로 시작점과 한 쌍이다.
      // (에디터 collapseAnchor.ts 와 같은 규칙)
      var cnt0 = node._open ? '' : String(countDescendants(node));
      var cr0 = node._open ? 8.5 : (cnt0.length >= 3 ? 13 : cnt0.length === 2 ? 10.5 : 8.5);
      var OUT = cr0 + 1, OUTLINE_INSET = 12, PROCESS_INSET = 14;
      var bx0 = x0, bx1 = x0 + node._w;
      var byTop = node._cy - node._h / 2, byBot = node._cy + node._h / 2;
      // 좌우로 나가는 선의 높이 — 도형 없음이면 밑줄(아래 변) (linkY 와 같은 규칙)
      var bySide = linkY(node);
      var ccx, ccy;
      if (effT === 'table') {
        ccx = cell ? bx1 : bx0 + 12;
        ccy = cell ? node._cy : byBot + (node.pos && node.pos.tableOverhang || 0) + 8;
      } else if (effT.indexOf('process-tree') === 0) {
        ccx = effT === 'process-tree-left' ? bx1 - PROCESS_INSET : bx0 + PROCESS_INSET;
        ccy = node.pos && node.pos.mirroredUp && effT === 'process-tree-left' ? byTop - OUT : byBot + OUT;
      } else if (effT === 'tree' || effT === 'tree-right' || effT === 'tree-left') {
        ccx = effT === 'tree-left' ? bx1 - OUTLINE_INSET : bx0 + OUTLINE_INSET;
        ccy = node.pos && node.pos.mirroredUp && effT === 'tree-left' ? byTop - OUT : byBot + OUT;
      } else if (effT === 'tree-up') {
        ccx = node._cx; ccy = byTop - OUT;
      } else if (effT === 'tree-down') {
        ccx = node._cx; ccy = byBot + OUT;
      } else if (effT === 'timeline' || effT === 'timeline-center') {
        if (depth === 0) { ccx = bx1 + OUT; ccy = node._cy; }
        else if (node.side === 'up') { ccx = bx0 + OUTLINE_INSET; ccy = byTop - OUT; }
        else { ccx = bx0 + OUTLINE_INSET; ccy = byBot + OUT; }
      } else if (effT === 'hierarchy-right' || effT === 'radial-right' ||
                 effT === 'freeform' || effT === 'free') {
        ccx = bx1 + OUT; ccy = bySide;
      } else if (effT === 'hierarchy-left' || effT === 'radial-left') {
        ccx = bx0 - OUT; ccy = bySide;
      } else if (effT === 'radial' || effT === 'both-radial' ||
                 effT === 'radial-bidirectional') {
        if (node.side === 'left') { ccx = bx0 - OUT; ccy = bySide; }
        else { ccx = bx1 + OUT; ccy = bySide; }
      } else if (sd === 'down') { ccx = node._cx; ccy = byBot + OUT; }
      else if (sd === 'up') { ccx = node._cx; ccy = byTop - OUT; }
      else if (sd === 'left') { ccx = bx0 - OUT; ccy = bySide; }
      else { ccx = bx1 + OUT; ccy = bySide; }
      // 펼쳐진 노드의 접기(−) 토글은 항상 보이지 않고 노드에 마우스를
      // 올렸을 때만 나타난다 (에디터와 동일). 접힌 노드의 +N 배지는 숨은
      // 서브트리를 알려야 하므로 항상 표시.
      // 펼침 '−' 칩은 호버 표시용으로 노드 그룹에, 접힘 +N 칩은 숫자가
      // 가려지지 않게 최상위 chipLayer에 그린다
      var chip = el('g', { cursor: 'pointer',
        'class': node._open ? 'mm-toggle mm-toggle-open' : 'mm-toggle' },
        node._open ? g : chipLayer);
      var cnt = cnt0;
      // 숫자 자릿수에 맞춰 칩 크기 확대 (두 자리 10.5, 세 자리+ 13)
      var cr = cr0;
      // 손가락 화면: 보이지 않는 넓은 원(지름 36)을 깔아 칩을 누르기 쉽게
      if (COARSE) el('circle', { cx: ccx, cy: ccy, r: Math.max(cr, 18), fill: 'transparent' }, chip);
      el('circle', { cx: ccx, cy: ccy, r: cr, fill: node._open ? SKIN.fam.l2.fill : color,
        stroke: color, 'stroke-width': 1.3 }, chip);
      var chTitle = el('title', {}, chip);
      chTitle.textContent = node._open ? MML.collapse : mmFmt(MML.expandHidden, { n: cnt });
      var ct = el('text', { x: ccx, y: ccy + 3.4, 'text-anchor': 'middle',
        'font-size': 9.5, 'font-weight': 700, fill: node._open ? color : '#FFFFFF' }, chip);
      ct.textContent = node._open ? '−' : cnt;
      (function (n) {
        chip.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
        chip.addEventListener('click', function (ev) {
          ev.stopPropagation();
          n.collapsed = !n.collapsed;
          render(); // 내보낼 때와 접힘이 다르면 render 가 재배치로, 같으면 구운 좌표로
        });
      })(node);
    }
  }

  function countDescendants(node) {
    var c = 0, kids = node.children || [];
    for (var i = 0; i < kids.length; i++) c += 1 + countDescendants(kids[i]);
    return c;
  }

  // Detail panel: everything attached to a node — tags, hyperlinks, notes,
  // and attachments (packaged files link to ./files/…, external ones to the
  // original URL with an ↗ mark).
  function section(title) {
    var h = document.createElement('div');
    h.className = 'mm-sec';
    h.textContent = title;
    noteBody.appendChild(h);
  }
  // 표 복사 — 엑셀(TSV)·웹 에디터(HTML 표) 두 형식 동시 (에디터 파리티)
  function copyTableData(headers, rows, btn) {
    function done() {
      var prev = btn.textContent;
      btn.textContent = MML.copied;
      setTimeout(function () { btn.textContent = prev; }, 1200);
    }
    function escH(s) {
      return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
    // 인라인 테두리 스타일 — 웹 에디터가 style 블록은 버려도 인라인
    // 속성은 유지한다 (에디터 copyTable과 동일 규칙)
    var CELL_ST = 'border:1px solid #999;padding:4px 8px;';
    var TH_ST = CELL_ST + 'background:#F1F3F5;font-weight:700;text-align:left;';
    var all = [headers].concat(rows);
    // 셀 안 줄바꿈('<br>', 2026-10-15): HTML 은 <br> 그대로, TSV 는 공백으로
    // (셀 안에 줄바꿈을 넣으면 엑셀이 **다음 행**으로 읽는다)
    function cellH2(c) {
      var lns = cellLines2(c), i, out = [];
      for (i = 0; i < lns.length; i++) out.push(escH(lns[i]));
      return out.join('<br>');
    }
    function cellT2(c) { return cellLines2(c).join(' ').replace(/\t/g, ' '); }
    var html = '<table style="border-collapse:collapse;border:1px solid #999;"><thead><tr>' +
      headers.map(function (c) { return '<th style="' + TH_ST + '">' + cellH2(c) + '</th>'; }).join('') +
      '</tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr>' + r.map(function (c) { return '<td style="' + CELL_ST + '">' + cellH2(c) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table>';
    var tsv = all.map(function (r) {
      return r.map(cellT2).join('\t');
    }).join('\n');
    if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
      navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([tsv], { type: 'text/plain' })
      })]).then(done, function () { fallbackCopy(tsv); done(); });
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(tsv).then(done, function () { fallbackCopy(tsv); done(); });
    } else { fallbackCopy(tsv); done(); }
  }

  function copyText(text, btn) {
    function done() {
      var prev = btn.textContent;
      btn.textContent = MML.copied;
      setTimeout(function () { btn.textContent = prev; }, 1200);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
    } else { fallbackCopy(text); done(); }
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    ta.remove();
  }

  function renderNoteBlock(note) {
    // 폐기된 옛 타입(warning/tip)은 문단으로 렌더링 (하위호환)
    var type = note.type === 'warning' || note.type === 'tip' ? 'paragraph' : note.type;

    // 리치 문단(웹 기사 붙여넣기) — 에디터에서 sanitize된 HTML을 그대로 표시
    if (type === 'paragraph' && note.html) {
      var rich = document.createElement('div');
      rich.className = 'mm-note-block mm-note-rich';
      rich.innerHTML = note.html;
      return rich;
    }

    if (type === 'table') {
      // 줄 = 행, '|' = 열. 첫 행은 헤더. 우상단 ⧉ 복사 (엑셀·웹 에디터)
      var tblWrap = document.createElement('div');
      tblWrap.style.position = 'relative';
      // 표 바깥 위 복사(⧉) 스트립 예약 — 머리글과 겹치지 않음 (2026-07-31)
      tblWrap.style.paddingTop = '18px';
      var tbl = document.createElement('table');
      tbl.className = 'mm-table';
      var rows = String(note.text || '').split('\n');
      var tblData = [];
      for (var r = 0; r < rows.length; r++) {
        if (!rows[r].trim()) continue;
        if (/^(?=[^-]*-)[\s|:\-]+$/.test(rows[r])) continue; // 구분선 행 제외
        var tr = document.createElement('tr');
        var cells = splitPipeCells(rows[r]); // GFM '\|' 이스케이프 존중
        var rowCells = [];
        for (var cIdx = 0; cIdx < cells.length; cIdx++) {
          var cell = document.createElement(tblData.length === 0 ? 'th' : 'td');
          appendCellLines(cell, cells[cIdx], false); // 셀 안 '<br>' = 줄바꿈
          rowCells.push(cells[cIdx]);
          tr.appendChild(cell);
        }
        tblData.push(rowCells);
        tbl.appendChild(tr);
      }
      var tBtn = document.createElement('button');
      tBtn.className = 'mm-copy';
      tBtn.textContent = '⧉';
      tBtn.setAttribute('title', MML.copyTable);
      tBtn.style.position = 'absolute';
      tBtn.style.top = '0';
      tBtn.style.right = '0';
      (function (data, b) {
        b.addEventListener('click', function () {
          if (data.length > 1) copyTableData(data[0], data.slice(1), b);
        });
      })(tblData, tBtn);
      tblWrap.appendChild(tBtn);
      tblWrap.appendChild(tbl);
      return tblWrap;
    }

    if (type === 'code_block') {
      var wrap = document.createElement('div');
      wrap.className = 'mm-code';
      var head = document.createElement('div');
      head.className = 'mm-code-head';
      var langEl = document.createElement('span');
      langEl.textContent = note.lang || 'code';
      var btn = document.createElement('button');
      btn.className = 'mm-copy';
      btn.textContent = '⧉';
      btn.setAttribute('title', MML.copyCode);
      (function (text, b) {
        b.addEventListener('click', function () { copyText(text, b); });
      })(note.text, btn);
      head.appendChild(langEl);
      head.appendChild(btn);
      var pre = document.createElement('pre');
      pre.textContent = note.text;
      wrap.appendChild(head);
      wrap.appendChild(pre);
      return wrap;
    }

    var pEl = document.createElement('div');
    pEl.className = 'mm-note-block mm-note-' + type;
    if (type === 'checklist') {
      // 체크 글리프를 **누를 수 있다** — 맵 노드의 체크와 같은 규칙으로
      // 이 브라우저(localStorage)에 저장된다. 원본 맵 파일은 그대로다.
      var on = noteCheckState(note);
      var gl = document.createElement('span');
      gl.className = 'mm-note-check';
      gl.setAttribute('data-viewer-note-check', on ? '1' : '0');
      gl.textContent = on ? '☑' : '☐';
      gl.setAttribute('title', on ? MML.checkToUndone : MML.checkToDone);
      var txt = document.createElement('span');
      txt.textContent = ' ' + note.text;
      // 완료해도 **취소선을 긋지 않는다** (2026-08-09 사용자 결정) —
      // 맵 노드 안의 체크는 안 긋는데 여기만 그어 규칙이 갈렸다.
      if (note.id) {
        gl.style.cursor = 'pointer';
        (function (nt, span) {
          span.addEventListener('click', function (ev) {
            ev.stopPropagation();
            var next = !noteCheckState(nt);
            setNoteCheck(nt, next);
            span.textContent = next ? '☑' : '☐';
            span.setAttribute('data-viewer-note-check', next ? '1' : '0');
            span.setAttribute('title', next ? MML.checkToUndone : MML.checkToDone);
          });
        })(note, gl);
      }
      pEl.appendChild(gl);
      pEl.appendChild(txt);
      return pEl;
    }
    pEl.textContent = note.text;
    return pEl;
  }

  function attachmentRow(att, icon) {
    var row = document.createElement('div');
    row.className = 'mm-note-block';
    if (att.href) {
      var a = document.createElement('a');
      a.href = att.href;
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = icon + ' ' + att.name + (att.external ? ' ↗' : '');
      if (!att.external) a.setAttribute('download', att.name);
      row.appendChild(a);
    } else {
      row.textContent = icon + ' ' + att.name + ' ' + (att.localOnly ? MML.localOnly : MML.fileMissing);
    }
    return row;
  }

  // kind: 'links' | 'notes' | 'files' | 'media' — 클릭한 마커의 정보만 표시.
  function showDetail(node, kind) {
    // 제목은 **원문 그대로가 아니라** 블록 마커를 접어 보여 준다 —
    // 체크 노드는 '- [x] 할링\n- [ ] 할리2' 가 그대로 찍혀 엉망이었다
    // (2026-08-09 보고). 아웃라인·검색 결과와 같은 flattenText 규칙.
    noteTitle.textContent = flattenText(node.text);
    noteBody.textContent = '';
    var i, a, row;

    if (kind === 'links' && node.links) {
      section(MML.sectionLinks);
      for (i = 0; i < node.links.length; i++) {
        row = document.createElement('div');
        row.className = 'mm-note-block';
        a = document.createElement('a');
        a.href = node.links[i].url;
        a.target = '_blank';
        a.rel = 'noopener';
        a.textContent = '🔗 ' + (node.links[i].label || node.links[i].url);
        row.appendChild(a);
        noteBody.appendChild(row);
      }
    }

    if (kind === 'notes' && node.notes) {
      section(MML.sectionMemo);
      for (i = 0; i < node.notes.length; i++) {
        noteBody.appendChild(renderNoteBlock(node.notes[i]));
      }
    }

    // 노트 종류별 상세 — 클릭한 마커의 종류(문단/코드/표/체크)만 표시
    if (NOTE_STYLE[kind]) {
      var noteDef = NOTE_STYLE[kind];
      section(noteDef.label);
      var typed = notesOf(node, noteDef.type);
      for (i = 0; i < typed.length; i++) {
        noteBody.appendChild(renderNoteBlock(typed[i]));
      }
    }

    if ((kind === 'files' || kind === 'media') && node.attachments) {
      var wantMedia = kind === 'media';
      section(wantMedia ? MML.sectionMedia : MML.sectionFiles);
      for (i = 0; i < node.attachments.length; i++) {
        var att = node.attachments[i];
        var isMedia = att.kind === 'audio' || att.kind === 'video';
        if (isMedia !== wantMedia) continue;
        noteBody.appendChild(attachmentRow(att, wantMedia ? '▶️' : '📎'));
      }
    }

    notePanel.style.display = 'block';
    // 휴대폰: 화면 아래 폭 전체 시트 (CSS) — 손으로 잡은 크기·위치는 지운다
    if (isCompact()) {
      notePanel.style.width = ''; notePanel.style.height = ''; notePanel.style.maxHeight = '';
      notePanel.style.left = ''; notePanel.style.top = ''; notePanel.style.right = '';
      notePanel.scrollTop = 0;
      return;
    }
    // 자동 크기 — 에디터 노트 뷰어 팝업과 동일: 내용의 자연 크기에 맞추되
    // 최소 220×120 ~ 최대 "화면 4분할 시 우측 상단"(화면의 1/2 × 1/2).
    // 먼저 최대 폭으로 그려 내용 폭(max-content)을 재고 즉시 줄인다.
    var maxW2 = Math.floor(window.innerWidth / 2);
    var maxH2 = Math.floor(window.innerHeight / 2);
    notePanel.style.width = maxW2 + 'px';
    notePanel.style.height = 'auto';
    notePanel.style.maxHeight = maxH2 + 'px';
    var prevW3 = noteBody.style.width;
    noteBody.style.width = 'max-content';
    var natW3 = noteBody.offsetWidth;
    noteBody.style.width = prevW3;
    var w3 = Math.min(maxW2, Math.max(220, natW3 + 34));
    notePanel.style.width = w3 + 'px';
    var h3 = Math.min(maxH2, Math.max(120, notePanel.scrollHeight + 4));
    notePanel.style.height = h3 + 'px';
  }
  document.getElementById('mm-note-close').addEventListener('click', function () {
    notePanel.style.display = 'none';
  });

  // 상세 패널 이동 — 제목줄을 드래그하면 창이 움직인다 (크기 조절은
  // 우하단 모서리 드래그: CSS resize). 에디터 노트 뷰어 팝업과 동일 조작.
  (function () {
    var drag = null;
    noteTitle.addEventListener('pointerdown', function (e) {
      if (isCompact()) return; // 휴대폰은 화면 아래 고정 시트 — 끌어 옮기지 않는다
      var r = notePanel.getBoundingClientRect();
      drag = { id: e.pointerId, px: e.clientX, py: e.clientY, left: r.left, top: r.top };
      noteTitle.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    noteTitle.addEventListener('pointermove', function (e) {
      if (!drag || drag.id !== e.pointerId) return;
      notePanel.style.right = 'auto';
      notePanel.style.left = Math.max(0, drag.left + e.clientX - drag.px) + 'px';
      notePanel.style.top = Math.max(0, drag.top + e.clientY - drag.py) + 'px';
    });
    noteTitle.addEventListener('pointerup', function (e) {
      if (drag && drag.id === e.pointerId) drag = null;
    });
  })();

  // ---- viewport: wheel zoom (cursor-anchored) + drag pan + fit ---------------
  var view = { x: 0, y: 0, k: 1 };
  var SEL = null; // 클릭으로 선택한 노드 id (⌖ 보기 대상)
  var SEARCHHIT = null; // 검색 결과로 강조할 노드 id (노란 채움 + 붉은 테두리)
  var FOCUS = null; // ⌖ Focus 모드 — 이 노드의 서브트리만 표시 (null=전체)
  function applyView() {
    world.setAttribute('transform',
      'translate(' + view.x + ',' + view.y + ') scale(' + view.k + ')');
    var pct = document.getElementById('mm-zoom-pct');
    if (pct) pct.textContent = Math.round(view.k * 100) + '%';
    syncMinimapView();
  }
  // 화면 중앙 기준 줌 (에디터 축소/확대 버튼과 동일: 10% 단위)
  function zoomTo(kNext) {
    var rect = svg.getBoundingClientRect();
    var cx = rect.width / 2, cy = rect.height / 2;
    var k2 = Math.min(4, Math.max(0.02, kNext));
    view.x = cx - ((cx - view.x) / view.k) * k2;
    view.y = cy - ((cy - view.y) / view.k) * k2;
    view.k = k2;
    applyView();
  }

  // 휠 — 앱과 같다 (2026-11-27): 휠 = 위아래 · Shift+휠 = 좌우 · Ctrl/Cmd+휠(트랙패드 핀치) = 확대/축소.
  //   계산은 앱 canvasWheel.ts / minimapWheel.ts 와 같다 (줄·쪽 단위, Shift 는 큰 축 하나만).
  function wheelDelta(e, w, h) {
    var x = isFinite(e.deltaX) ? e.deltaX : 0, y = isFinite(e.deltaY) ? e.deltaY : 0;
    var ux = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? w : 1;
    var uy = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? h : 1;
    var hz = Math.abs(x) >= Math.abs(y) ? x : y;
    return e.shiftKey ? { dx: hz * ux, dy: 0 } : { dx: x * ux, dy: y * uy };
  }
  function wheelZoomFactor(e) {
    var y = isFinite(e.deltaY) ? e.deltaY : 0;
    var unit = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 800 : 1;
    return Math.exp(Math.max(-0.2, Math.min(0.2, -y * unit * 0.01)));
  }
  // atCenter = 미니맵 위 휠 — 확대 기준점을 미니맵 뒤가 아닌 화면 가운데로 (앱과 같다)
  function canvasWheel(e, atCenter) {
    var rect = svg.getBoundingClientRect();
    if (!e.ctrlKey && !e.metaKey) {
      var d = wheelDelta(e, rect.width, rect.height);
      if (!d.dx && !d.dy) return;
      view.x -= d.dx; view.y -= d.dy;
      applyView();
      return;
    }
    var px = atCenter ? rect.width / 2 : e.clientX - rect.left;
    var py = atCenter ? rect.height / 2 : e.clientY - rect.top;
    var pctNext = Math.min(400, Math.max(2, Math.round(view.k * 100 * wheelZoomFactor(e))));
    if (pctNext === Math.round(view.k * 100)) return;
    var k2 = pctNext / 100;
    view.x = px - ((px - view.x) / view.k) * k2;
    view.y = py - ((py - view.y) / view.k) * k2;
    view.k = k2;
    applyView();
  }
  svg.addEventListener('wheel', function (e) {
    e.preventDefault();
    closeChooser && closeChooser();
    canvasWheel(e, false);
  }, { passive: false });

  // Pan은 에디터와 동일 규칙: 기본은 꺼짐 — Pan 모드(✋ 토글)일 때의 왼쪽
  // 드래그, 또는 마우스 오른쪽/미들 버튼 드래그(임시 Pan, 떼면 해제)만.
  var panMode = false;
  var drag = null;
  svg.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  var panMoved = false; // Pan 드래그 직후의 click은 "클릭"으로 치지 않는다
  svg.addEventListener('click', function () {
    if (panMoved) { panMoved = false; return; }
    // 빈 캔버스 클릭 — 선택·검색 강조 해제 (노드 클릭은 stopPropagation)
    if (SEL || SEARCHHIT) {
      SEL = null;
      SEARCHHIT = null;
      render();
    }
  });
  // ── 손가락 (2026-10-05, 휴대폰) — Pan 모드와 상관없이 한 손가락 끌기 = 화면 이동,
  //    두 손가락 = 가운데를 기준으로 확대·축소 + 함께 끌면 이동 (휠 줌과 같은 셈: 손가락 사이
  //    가운데 아래의 맵 자리가 손가락을 따라간다). 가볍게 톡 = 클릭 그대로(노드 선택·칩 접기).
  //    포인터를 잡지(setPointerCapture) 않는다 — 잡으면 click 이 svg 로 가서 노드 탭이 사라진다.
  var touches = {}; // pointerId → { x, y }
  var tGest = null; // 한 손가락: { mode:'pan', x, y, vx, vy } · 두 손가락: { mode:'pinch', mx, my, d, vx, vy, k }
  function touchList() {
    var out = [];
    for (var id in touches) if (Object.prototype.hasOwnProperty.call(touches, id)) out.push(touches[id]);
    return out;
  }
  function touchStart() {
    var ts = touchList();
    if (ts.length >= 2) {
      var a = ts[0], b = ts[1];
      tGest = { mode: 'pinch', mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2,
        d: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)), vx: view.x, vy: view.y, k: view.k };
    } else if (ts.length === 1) {
      tGest = { mode: 'pan', x: ts[0].x, y: ts[0].y, vx: view.x, vy: view.y, moved: false };
    } else {
      tGest = null;
    }
  }
  svg.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'touch') {
      panMoved = false;
      touches[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (touchList().length >= 2) panMoved = true; // 두 손가락 = 클릭이 아니다
      touchStart();
      return;
    }
    var temp = e.button === 1 || e.button === 2;
    if (!panMode && !temp) return;
    drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
    svg.setPointerCapture(e.pointerId);
    svg.style.cursor = 'grabbing';
  });
  svg.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch') {
      if (!touches[e.pointerId] || !tGest) return;
      touches[e.pointerId] = { x: e.clientX, y: e.clientY };
      var ts = touchList();
      if (tGest.mode === 'pinch' && ts.length >= 2) {
        var a = ts[0], b = ts[1];
        var rect = svg.getBoundingClientRect();
        var d = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
        var k2 = Math.min(4, Math.max(0.02, tGest.k * d / tGest.d)); // 휠과 같은 범위 (2%~400%)
        var px0 = tGest.mx - rect.left, py0 = tGest.my - rect.top;   // 처음 가운데
        var px1 = (a.x + b.x) / 2 - rect.left, py1 = (a.y + b.y) / 2 - rect.top; // 지금 가운데
        view.x = px1 - ((px0 - tGest.vx) / tGest.k) * k2;
        view.y = py1 - ((py0 - tGest.vy) / tGest.k) * k2;
        view.k = k2;
        applyView();
      } else if (tGest.mode === 'pan' && ts.length === 1) {
        var dx = e.clientX - tGest.x, dy = e.clientY - tGest.y;
        // 손가락은 톡 칠 때도 조금 흔들린다 — 8px 를 넘어야 끌기로 본다 (그 전에는 탭)
        if (!tGest.moved && Math.abs(dx) + Math.abs(dy) <= 8) return;
        tGest.moved = true;
        panMoved = true;
        view.x = tGest.vx + dx;
        view.y = tGest.vy + dy;
        applyView();
      }
      return;
    }
    if (!drag) return;
    if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 3) panMoved = true;
    view.x = drag.vx + (e.clientX - drag.x);
    view.y = drag.vy + (e.clientY - drag.y);
    applyView();
  });
  function touchEnd(e) {
    if (!touches[e.pointerId]) return;
    delete touches[e.pointerId];
    // 두 손가락 → 한 손가락: 남은 손가락으로 이어서 끈다 (튀지 않게 지금 자리에서 다시 잡는다)
    touchStart();
    if (tGest && tGest.mode === 'pan' && panMoved) tGest.moved = true;
  }
  svg.addEventListener('pointerup', function (e) {
    if (e.pointerType === 'touch') { touchEnd(e); return; }
    drag = null;
    svg.style.cursor = panMode ? 'grab' : 'default';
  });
  svg.addEventListener('pointercancel', function (e) {
    if (e.pointerType === 'touch') touchEnd(e);
  });

  function fit() {
    var bb = world.getBBox();
    var rect = svg.getBoundingClientRect();
    if (!bb.width || !bb.height) return;
    // 휴대폰은 화면이 작아 여백을 줄인다 (사방 12px) — 데스크톱은 예전 그대로 40px
    var pad = isCompact() ? 24 : 80;
    var k = Math.min((rect.width - pad) / bb.width, (rect.height - pad) / bb.height, isCompact() ? 1 : 1.6);
    view.k = k;
    view.x = (rect.width - bb.width * k) / 2 - bb.x * k;
    view.y = (rect.height - bb.height * k) / 2 - bb.y * k;
    applyView();
  }

  // 첫 화면 — 에디터와 같은 규칙 (10-canvas "첫 화면", 2026-09-30 사용자 지적:
  // "HTML 로 내보내도 원래 레이아웃이 아니다" — 뷰어는 2% 전체 맞추기로 열려 12개 열이
  // 실처럼 보였다). 100% 에서 트리·진행트리는 중심 주제 위 변을 화면 위 72px(왼쪽 40px)에,
  // 나머지는 중심 주제를 화면 가운데에. 전체 맞추기는 ⛶ 단추로.
  var HOME_TOP = { 'tree-right': 1, 'tree-left': 1, 'tree-down': 1, 'tree-up': 1,
    'process-tree-right': 1, 'process-tree-left': 1, table: 1 };
  function home() {
    // 휴대폰 첫 화면 = 맵 전체 맞추기 (2026-10-05) — 100% 로 열면 작은 화면에는 중심 주제
    // 둘레만 보여 맵이 어떻게 생겼는지 알 수 없다. 데스크톱은 아래 규칙 그대로.
    if (isCompact()) { fit(); return; }
    var r = DATA.root;
    if (r._cx == null || r._cy == null) { fit(); return; }
    var rect = svg.getBoundingClientRect();
    var eff = normalize(DATA.mapLayout) || normalize(r.layoutType) || 'radial-bidirectional';
    view.k = 1;
    if (HOME_TOP[eff]) {
      var bb = world.getBBox();
      var right = eff === 'tree-left' || eff === 'process-tree-left';
      view.x = right ? rect.width - 40 - bb.x - bb.width : 40 - bb.x;
      view.y = eff === 'tree-up' ? rect.height - 72 - (r._cy + (r._h || 0) / 2)
        : 72 - (r._cy - (r._h || 0) / 2);
    } else {
      view.x = rect.width / 2 - r._cx;
      view.y = rect.height / 2 - r._cy;
    }
    applyView();
  }

  // ---- 미니맵 (2026-09-30 사용자 요청: "HTML 파일에서도 미니맵") ---------------
  // 에디터의 미니맵과 같은 자리·같은 뜻: 맵 전체를 작은 상자에, 지금 보는 영역을
  // 사각형으로. 상자 클릭 = 그 자리가 화면 가운데로, 사각형 끌기 = 화면 이동.
  // 2026-11-27: 앱 Minimap 과 같은 창 — 마우스를 올리면 나오는 회색 타이틀바(끌어서 이동·방향키),
  //   핀(사용자 위치 → 우측 하단 → 좌측 하단), ? 도움말, × 닫기, 우하단 모서리 크기 조절,
  //   휠은 메인 화면과 같다(휠 위아래 · Shift 좌우 · Ctrl 확대). 위치·크기는 이 브라우저에만 저장.
  var MM_W = 220, MM_H = 150, MM_PAD = 6;
  var mmBox = document.getElementById('mm-minimap');
  var mmSvg = document.getElementById('mm-minimap-svg');
  var mmNodes = document.getElementById('mm-minimap-nodes');
  var mmView = document.getElementById('mm-minimap-view');
  var mmMain = document.getElementById('mm-main');
  var mmGeom = null; // { x, y, s }: mini = (world - x) * s + MM_PAD
  var MM_KEY = 'emm.viewer.minimap';
  var MMW_KEY = 'easymindmap.minimap.window.v1'; // 앱과 같은 열쇠·형식 (minimapWindow.ts)
  function minimapOn() { return document.body.classList.contains('mm-minimap-on'); }
  function eachDrawn(n, depth, cb) {
    cb(n, depth);
    if (n.collapsed) return;
    var kids = n.children || [];
    for (var i = 0; i < kids.length; i++) eachDrawn(kids[i], depth + 1, cb);
  }
  // ── 창 상태 (앱 minimapWindow.ts 와 같은 규칙) ──
  function mmParse(raw) {
    try {
      var o = JSON.parse(raw || 'null');
      if (!o || ['user', 'right', 'left'].indexOf(o.pin) < 0) return { pin: 'user', point: null };
      var p = o.point;
      var r = { pin: o.pin, point: p && isFinite(p.x) && isFinite(p.y)
        ? { x: Math.max(0, Math.min(1e7, p.x)), y: Math.max(0, Math.min(1e7, p.y)) } : null };
      if (o.size && isFinite(o.size.w) && isFinite(o.size.h) && o.size.w > 0 && o.size.h > 0) {
        r.size = { w: Math.round(Math.max(132, Math.min(640, o.size.w))), h: Math.round(Math.max(96, Math.min(480, o.size.h))) };
      }
      return r;
    } catch (e) { return { pin: 'user', point: null }; }
  }
  var mmWin = (function () { try { return mmParse(localStorage.getItem(MMW_KEY)); } catch (e) { return { pin: 'user', point: null }; } })();
  function mmSave() { try { localStorage.setItem(MMW_KEY, JSON.stringify(mmWin)); } catch (e) {} }
  function mmCopy(s) { var c = { pin: s.pin, point: s.point ? { x: s.point.x, y: s.point.y } : null }; if (s.size) c.size = { w: s.size.w, h: s.size.h }; return c; }
  function mmMargin() { return isCompact() ? 8 : 14; }
  // 캔버스 영역 (분할 보기면 아웃라인 오른쪽) — #mm-main 안의 좌표
  function mmArea() {
    var mr = mmMain.getBoundingClientRect(), sr = svg.getBoundingClientRect();
    return { ox: sr.left - mr.left, oy: sr.top - mr.top, W: sr.width, H: sr.height };
  }
  function mmFallback(W, H) {
    return isCompact()
      ? { w: Math.round(Math.min(160, W * 0.42)), h: Math.round(Math.min(120, H * 0.2)) }
      : { w: Math.round(Math.min(360, Math.max(200, W * 0.24))), h: Math.round(Math.min(320, Math.max(150, H * 0.36))) };
  }
  function mmSizeOf(s, W, H, m) {
    var want = s.size || mmFallback(W, H);
    var maxW = Math.max(1, Math.min(640, W - 2 * m - 10)), maxH = Math.max(1, Math.min(480, H - 2 * m - 10));
    return { w: Math.min(maxW, Math.max(s.size ? Math.min(132, maxW) : 1, want.w)),
      h: Math.min(maxH, Math.max(s.size ? Math.min(96, maxH) : 1, want.h)) };
  }
  function mmPosOf(s, W, H, width, height, m) {
    var maxX = Math.max(0, W - width - m), maxY = Math.max(0, H - height - m);
    var minX = Math.min(m, maxX), minY = Math.min(m, maxY);
    var x = s.pin === 'left' ? minX : s.pin === 'right' ? maxX : (s.point ? s.point.x : maxX);
    var y = s.pin === 'user' ? (s.point ? s.point.y : maxY) : maxY;
    return { x: Math.max(minX, Math.min(maxX, x)), y: Math.max(minY, Math.min(maxY, y)) };
  }
  var mmPos = { x: 0, y: 0 };
  var mmPinBtn = document.getElementById('mm-mm-pin');
  var mmBar = document.getElementById('mm-mm-bar');
  function mmLayout() {
    if (!mmBox || !minimapOn()) return;
    var A = mmArea(), m = mmMargin();
    var sz = mmSizeOf(mmWin, A.W, A.H, m);
    MM_W = Math.max(1, Math.floor(sz.w)); MM_H = Math.max(1, Math.floor(sz.h));
    mmPos = mmPosOf(mmWin, A.W, A.H, MM_W + 10, MM_H + 10, m);
    mmBox.style.left = (A.ox + mmPos.x) + 'px';
    mmBox.style.top = (A.oy + mmPos.y) + 'px';
    mmBox.style.width = MM_W + 'px';
    mmSvg.setAttribute('width', MM_W); mmSvg.setAttribute('height', MM_H);
    mmSvg.setAttribute('viewBox', '0 0 ' + MM_W + ' ' + MM_H);
    mmSvg.style.width = MM_W + 'px'; mmSvg.style.height = MM_H + 'px';
    mmBox.setAttribute('data-pin', mmWin.pin);
    var pinTip = MML['mm.pin.' + mmWin.pin] || '';
    mmPinBtn.setAttribute('aria-pressed', mmWin.pin !== 'user' ? 'true' : 'false');
    mmPinBtn.setAttribute('title', pinTip); mmPinBtn.setAttribute('aria-label', pinTip);
    mmBar.setAttribute('title', mmWin.pin === 'user' ? (MML['mm.move'] || '') : (MML['mm.pinned'] || ''));
  }
  function mmMoveTo(x, y) {
    if (mmWin.pin !== 'user' || !isFinite(x) || !isFinite(y)) return;
    var A = mmArea(), m = mmMargin();
    mmWin = mmCopy(mmWin);
    mmWin.point = mmPosOf({ pin: 'user', point: { x: x, y: y } }, A.W, A.H, MM_W + 10, MM_H + 10, m);
    mmLayout();
  }
  function syncMinimap() {
    if (!mmBox || !minimapOn()) return;
    mmLayout();
    var bb = world.getBBox();
    if (!bb.width || !bb.height) return;
    var innerW = MM_W - MM_PAD * 2, innerH = MM_H - MM_PAD * 2;
    var s = Math.min(innerW / bb.width, innerH / bb.height);
    mmGeom = { x: bb.x - (innerW / s - bb.width) / 2, y: bb.y - (innerH / s - bb.height) / 2, s: s };
    while (mmNodes.firstChild) mmNodes.removeChild(mmNodes.firstChild);
    var roots = FOCUS ? [findNodeById(FOCUS)] : ROOTS();
    for (var ri = 0; ri < roots.length; ri++) {
      if (!roots[ri]) continue;
      eachDrawn(roots[ri], 0, function (n, depth) {
        if (n._cx == null) return;
        var rc = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        var w = Math.max(1.5, (n._w || 0) * s), h = Math.max(1.2, (n._h || 0) * s);
        rc.setAttribute('x', (n._cx - (n._w || 0) / 2 - mmGeom.x) * s + MM_PAD);
        rc.setAttribute('y', (n._cy - (n._h || 0) / 2 - mmGeom.y) * s + MM_PAD);
        rc.setAttribute('width', w);
        rc.setAttribute('height', h);
        if (depth === 0) rc.setAttribute('class', 'root');
        mmNodes.appendChild(rc);
      });
    }
    syncMinimapView();
  }
  function syncMinimapView() {
    if (!mmGeom || !mmView || !minimapOn()) return;
    var rect = svg.getBoundingClientRect();
    var vx = -view.x / view.k, vy = -view.y / view.k;
    var vw = rect.width / view.k, vh = rect.height / view.k;
    mmView.setAttribute('x', (vx - mmGeom.x) * mmGeom.s + MM_PAD);
    mmView.setAttribute('y', (vy - mmGeom.y) * mmGeom.s + MM_PAD);
    mmView.setAttribute('width', Math.max(2, vw * mmGeom.s));
    mmView.setAttribute('height', Math.max(2, vh * mmGeom.s));
  }
  function findNodeById(id) {
    var found = null;
    var roots = ROOTS();
    for (var ri = 0; ri < roots.length && !found; ri++) (function walk(n) {
      if (found) return;
      if (n.id === id) { found = n; return; }
      var kids = n.children || [];
      for (var i = 0; i < kids.length; i++) walk(kids[i]);
    })(roots[ri]);
    return found;
  }
  function minimapCenterAt(mx, my) {
    if (!mmGeom) return;
    var wx = (mx - MM_PAD) / mmGeom.s + mmGeom.x;
    var wy = (my - MM_PAD) / mmGeom.s + mmGeom.y;
    var rect = svg.getBoundingClientRect();
    // 맵 바깥 빈 공간으로는 가지 않는다 — 화면 사각형이 맵 경계 안에 머문다 (에디터와 같은 규칙)
    var bb = world.getBBox();
    if (bb.width && bb.height) {
      var vw = rect.width / view.k, vh = rect.height / view.k;
      wx = bb.width > vw ? Math.min(Math.max(wx, bb.x + vw / 2), bb.x + bb.width - vw / 2) : Math.min(Math.max(wx, bb.x), bb.x + bb.width);
      wy = bb.height > vh ? Math.min(Math.max(wy, bb.y + vh / 2), bb.y + bb.height - vh / 2) : Math.min(Math.max(wy, bb.y), bb.y + bb.height);
    }
    view.x = rect.width / 2 - wx * view.k;
    view.y = rect.height / 2 - wy * view.k;
    applyView();
  }
  function setMinimap(on) {
    document.body.classList.toggle('mm-minimap-on', on);
    var b = document.getElementById('mm-minimap-btn');
    if (b) { b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
    try { localStorage.setItem(MM_KEY, on ? '1' : '0'); } catch (e) {}
    if (on) syncMinimap();
    else if (mmHelpOpen()) mmHelpClose();
  }
  // ── 도움말 (앱 MinimapHelp 과 같은 내용) ──
  var mmHelpDlg = document.getElementById('mm-mm-helpdlg');
  var mmHelpPrev = null;
  function mmHelpOpen() { return !!mmHelpDlg && !mmHelpDlg.hidden; }
  function mmHelpShow() {
    if (!mmHelpDlg) return;
    mmHelpPrev = document.activeElement;
    mmHelpDlg.hidden = false;
    document.body.classList.add('mm-mm-help-open');
    var x = mmHelpDlg.querySelector('.mm-dlg-close'); if (x) x.focus();
  }
  function mmHelpClose() {
    if (!mmHelpDlg || mmHelpDlg.hidden) return;
    mmHelpDlg.hidden = true;
    document.body.classList.remove('mm-mm-help-open');
    if (mmHelpPrev && mmHelpPrev.focus && document.contains(mmHelpPrev)) mmHelpPrev.focus();
  }
  if (mmHelpDlg) {
    mmHelpDlg.addEventListener('click', function (e) {
      if (e.target === mmHelpDlg || (e.target.closest && e.target.closest('[data-close]'))) mmHelpClose();
    });
    window.addEventListener('keydown', function (e) {
      if (!mmHelpOpen()) return;
      e.stopImmediatePropagation();
      if (e.key === 'Escape') { e.preventDefault(); mmHelpClose(); return; }
      if (e.key !== 'Tab') return;
      var ctl = Array.prototype.slice.call(mmHelpDlg.querySelectorAll('button'));
      var first = ctl[0], last = ctl[ctl.length - 1];
      if (ctl.indexOf(document.activeElement) < 0 || (e.shiftKey ? document.activeElement === first : document.activeElement === last)) {
        e.preventDefault(); (e.shiftKey ? last : first).focus();
      }
    }, true);
  }
  if (mmSvg && mmBox) {
    // 패널 안의 누름·휠은 맵으로 새지 않는다
    ['pointerdown', 'click', 'dblclick'].forEach(function (t) { mmBox.addEventListener(t, function (e) { e.stopPropagation(); }); });
    // 휠 = 메인 화면과 같다 (2026-11-26 앱 수정과 같은 동작) — 확대 기준점은 화면 가운데
    mmBox.addEventListener('wheel', function (e) {
      e.preventDefault(); e.stopPropagation();
      if (mmPanel.drag || mmPanel.resize) return;
      canvasWheel(e, true);
    }, { passive: false });
    var mmDrag = null; // { id, dx, dy } — 사각형 안에서 시작하면 그 간격을 유지하며 끈다
    var mmPoint = function (e) {
      var r = mmSvg.getBoundingClientRect();
      return { x: (e.clientX - r.left) * (MM_W / Math.max(1, r.width)), y: (e.clientY - r.top) * (MM_H / Math.max(1, r.height)) };
    };
    mmSvg.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || !mmGeom || mmPanel.drag || mmPanel.resize) return;
      e.preventDefault(); e.stopPropagation();
      var m = mmPoint(e);
      var vx = parseFloat(mmView.getAttribute('x')), vy = parseFloat(mmView.getAttribute('y'));
      var vw = parseFloat(mmView.getAttribute('width')), vh = parseFloat(mmView.getAttribute('height'));
      var inside = m.x >= vx && m.x <= vx + vw && m.y >= vy && m.y <= vy + vh;
      mmDrag = { id: e.pointerId, dx: inside ? m.x - (vx + vw / 2) : 0, dy: inside ? m.y - (vy + vh / 2) : 0 };
      if (!inside) minimapCenterAt(m.x, m.y);
      mmSvg.setPointerCapture(e.pointerId);
      mmBox.classList.add('mm-mm-dragging');
    });
    mmSvg.addEventListener('pointermove', function (e) {
      if (!mmDrag || mmDrag.id !== e.pointerId) return;
      var m = mmPoint(e);
      minimapCenterAt(m.x - mmDrag.dx, m.y - mmDrag.dy);
    });
    var mmDragEnd = function (e) { if (mmDrag && mmDrag.id === e.pointerId) { mmDrag = null; mmBox.classList.remove('mm-mm-dragging'); } };
    mmSvg.addEventListener('pointerup', mmDragEnd);
    mmSvg.addEventListener('pointercancel', mmDragEnd);
    // ── 타이틀바 끌기 · 방향키 (사용자 위치 모드에서만) ──
    var mmPanel = { drag: null, resize: null };
    mmBar.addEventListener('pointerdown', function (e) {
      e.stopPropagation();
      if (e.button !== 0 || mmPanel.resize || mmWin.pin !== 'user' || (e.target.closest && e.target.closest('button'))) return;
      e.preventDefault();
      mmPanel.drag = { id: e.pointerId, cx: e.clientX, cy: e.clientY, x: mmPos.x, y: mmPos.y, before: mmCopy(mmWin) };
      mmBar.focus(); mmBar.setPointerCapture(e.pointerId);
      mmBox.classList.add('mm-mm-moving');
    });
    mmBar.addEventListener('pointermove', function (e) {
      var d = mmPanel.drag; if (!d || d.id !== e.pointerId) return;
      e.stopPropagation();
      mmMoveTo(d.x + e.clientX - d.cx, d.y + e.clientY - d.cy);
    });
    var mmBarEnd = function (e) {
      var d = mmPanel.drag; if (!d || d.id !== e.pointerId) return;
      mmPanel.drag = null; mmBox.classList.remove('mm-mm-moving');
      if (e.type === 'pointercancel') { mmWin = d.before; mmLayout(); } else mmSave();
      if (mmBar.hasPointerCapture && mmBar.hasPointerCapture(e.pointerId)) mmBar.releasePointerCapture(e.pointerId);
    };
    mmBar.addEventListener('pointerup', mmBarEnd);
    mmBar.addEventListener('pointercancel', mmBarEnd);
    mmBar.addEventListener('keydown', function (e) {
      if (e.target !== mmBar) return;
      var dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!dir) return;
      e.preventDefault(); e.stopPropagation();
      var step = e.shiftKey ? 50 : 10;
      mmMoveTo(mmPos.x + dir[0] * step, mmPos.y + dir[1] * step); mmSave();
    });
    mmPinBtn.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    mmPinBtn.addEventListener('click', function () {
      mmWin = mmCopy(mmWin);
      mmWin.pin = mmWin.pin === 'user' ? 'right' : mmWin.pin === 'right' ? 'left' : 'user';
      mmSave(); syncMinimap();
    });
    var helpBtn = document.getElementById('mm-mm-help');
    helpBtn.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    helpBtn.addEventListener('click', mmHelpShow);
    var closeBtn = document.getElementById('mm-mm-close');
    closeBtn.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    closeBtn.addEventListener('click', function () { setMinimap(false); });
    // ── 우하단 모서리 크기 조절 (Esc·취소 = 조절 전으로) ──
    var mmRz = document.getElementById('mm-mm-resize');
    var mmResizeTo = function (base, w, h, anchor) {
      if (!isFinite(w) || !isFinite(h)) return;
      var A = mmArea(), m = mmMargin();
      var next = mmCopy(base);
      var sz = mmSizeOf({ pin: base.pin, point: base.point, size: { w: w, h: h } }, A.W, A.H, m);
      next.size = { w: Math.floor(sz.w), h: Math.floor(sz.h) };
      if (base.pin === 'user') next.point = mmPosOf({ pin: 'user', point: anchor }, A.W, A.H, next.size.w + 10, next.size.h + 10, m);
      mmWin = next; syncMinimap();
    };
    mmRz.addEventListener('pointerdown', function (e) {
      e.preventDefault(); e.stopPropagation();
      if (e.button !== 0 || mmPanel.resize || mmPanel.drag || mmDrag) return;
      mmPanel.resize = { id: e.pointerId, cx: e.clientX, cy: e.clientY, w: MM_W, h: MM_H, anchor: { x: mmPos.x, y: mmPos.y }, before: mmCopy(mmWin) };
      mmRz.focus(); mmRz.setPointerCapture(e.pointerId);
      mmBox.classList.add('mm-mm-resizing');
    });
    mmRz.addEventListener('pointermove', function (e) {
      var d = mmPanel.resize; if (!d || d.id !== e.pointerId) return;
      e.stopPropagation();
      mmResizeTo(d.before, d.w + e.clientX - d.cx, d.h + e.clientY - d.cy, d.anchor);
    });
    var mmRzEnd = function (commit, id) {
      var d = mmPanel.resize; if (!d || (id != null && d.id !== id)) return;
      mmPanel.resize = null; mmBox.classList.remove('mm-mm-resizing');
      if (commit) mmSave(); else { mmWin = d.before; syncMinimap(); }
      if (mmRz.hasPointerCapture && mmRz.hasPointerCapture(d.id)) mmRz.releasePointerCapture(d.id);
    };
    mmRz.addEventListener('pointerup', function (e) { mmRzEnd(true, e.pointerId); });
    mmRz.addEventListener('pointercancel', function (e) { mmRzEnd(false, e.pointerId); });
    mmRz.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && mmPanel.resize) { e.preventDefault(); e.stopPropagation(); mmRzEnd(false); return; }
      var dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!dir) return;
      e.preventDefault(); e.stopPropagation();
      var step = e.shiftKey ? 50 : 10;
      mmResizeTo(mmWin, MM_W + dir[0] * step, MM_H + dir[1] * step, { x: mmPos.x, y: mmPos.y }); mmSave();
    });
    var mmBtn = document.getElementById('mm-minimap-btn');
    if (mmBtn) mmBtn.addEventListener('click', function () { setMinimap(!minimapOn()); });
    window.addEventListener('resize', function () { if (minimapOn()) syncMinimap(); });
    // 분할 보기·전체화면처럼 캔버스 크기만 바뀔 때도 창 자리·크기를 다시 맞춘다
    if (window.ResizeObserver) new ResizeObserver(function () { if (minimapOn()) syncMinimap(); }).observe(svg);
  }

  function setAll(node, collapsed) {
    var kids = node.children || [];
    if (kids.length) node.collapsed = collapsed;
    setMediaFold(node, collapsed); // 그림 노드의 내용도 같이 (앱과 같은 동작, 2026-10-28)
    for (var i = 0; i < kids.length; i++) setAll(kids[i], collapsed);
  }

  function updateCount() {
    var layoutLabels = {
      'radial-bidirectional': MML.layoutRadialBi, 'radial-right': MML.layoutRadialRight,
      'radial-left': MML.layoutRadialLeft, 'tree-right': MML.layoutTreeRight,
      'tree-left': MML.layoutTreeLeft, 'tree-up': MML.layoutTreeUp,
      'tree-down': MML.layoutTreeDown, 'hierarchy-right': MML.layoutHierarchyRight,
      'hierarchy-left': MML.layoutHierarchyLeft, 'process-tree-left': MML.layoutProcessTreeLeft,
      'process-tree-right': MML.layoutProcessTreeRight, 'timeline': MML.layoutTimeline,
      'timeline-center': MML.layoutTimelineCenter
    };
    var eff = normalize(DATA.mapLayout) || normalize(DATA.root.layoutType) || 'radial-bidirectional';
    // 상태줄 글은 내보낼 때 앱 하단 상태바와 같은 문구로 구워 둔다 (2026-11-27) — 여기서는 덮지 않는다
    var cnt = document.getElementById('mm-count');
    if (cnt && !cnt.textContent) cnt.textContent = mmFmt(MML.nodeCount, { n: countAllNodes(), layout: layoutLabels[eff] || eff });
  }

  document.getElementById('mm-fit').addEventListener('click', fit);

  // ── 검색 — 에디터 검색 패널과 동일한 인터페이스: 입력하면 결과
  //    목록("결과 N건" + 제목·경로·일치 위치)이 드롭다운으로 나오고,
  //    결과를 클릭하면 노란 채움 + 붉은 테두리로 강조하고 접힌 조상을
  //    펼친 뒤 화면 중앙으로 이동한다. Enter = 첫(다음) 결과로 이동.
  var searchInput = document.getElementById('mm-search');
  var searchResults = document.getElementById('mm-search-results');
  var searchHits = [], searchSel = -1;
  function escapeHtml2(x) {
    return String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function collectHits(q) {
    var out = [];
    var __walkF = function walk(n, path) {
      var text = (n.text || '');
      var inText = text.toLowerCase().indexOf(q) >= 0;
      var inTags = (n.tags || []).some(function (tg) {
        return String(tg).toLowerCase().indexOf(q) >= 0;
      });
      var inNotes = (n.notes || []).some(function (b) {
        return String(b.text || '').toLowerCase().indexOf(q) >= 0;
      });
      var inLinks = (n.links || []).some(function (l) {
        return String(l.label || '').toLowerCase().indexOf(q) >= 0 ||
          String(l.url || '').toLowerCase().indexOf(q) >= 0;
      });
      if (inText || inTags || inNotes || inLinks) {
        var kinds = [];
        if (inText) kinds.push('node');
        if (inTags) kinds.push('tag');
        if (inNotes) kinds.push('note');
        if (inLinks) kinds.push('link');
        // 제목의 블록 마커는 접어 표시 (⧉코드·☑/☐·⊞표 — P4)
        out.push({ id: n.id, title: flattenText(text), path: path.join(' › '), kinds: kinds });
      }
      var kids = n.children || [];
      for (var i = 0; i < kids.length; i++) walk(kids[i], path.concat([flattenText(text)]));
    }; ROOTS().forEach(function (r) { __walkF(r, []); });
    return out.slice(0, 50);
  }
  function expandTo(id) {
    var path = [];
    var __walkF = function walk(n, anc) {
      if (n.id === id) { path = anc.slice(); return true; }
      var kids = n.children || [];
      for (var i = 0; i < kids.length; i++) {
        if (walk(kids[i], anc.concat([n]))) return true;
      }
      return false;
    }; (function () { var rs = ROOTS(); for (var ri = 0; ri < rs.length; ri++) if (__walkF(rs[ri], [])) break; })();
    for (var i = 0; i < path.length; i++) path[i].collapsed = false;
  }
  function jumpToHit(id) {
    if (SEARCHHIT === id) {
      // 같은 결과를 다시 클릭 = 강조 해제 (선택하지 않은 상태로 복귀)
      SEARCHHIT = null;
      render();
      renderSearchList();
      return;
    }
    SEARCHHIT = id;
    if (FOCUS) { FOCUS = null; setCenterIcon(false); } // 전체 맵에서 찾는다
    expandTo(id);
    render();
    var found = null;
    var __walkF = function walk(n) {
      if (n.id === id) { found = n; return; }
      var kids = n.children || [];
      for (var i = 0; i < kids.length && !found; i++) walk(kids[i]);
    }; ROOTS().forEach(function (r) { if (!found) __walkF(r); });
    if (found && found._cx != null) {
      // 결과 클릭 = 해당 노드를 화면 중앙 + 100% 보기 (에디터와 동일)
      var rect = svg.getBoundingClientRect();
      view.k = 1;
      view.x = rect.width / 2 - found._cx;
      view.y = rect.height / 2 - found._cy;
      applyView();
    }
    renderSearchList(); // 선택 항목 표시 갱신
    // 결과 목록이 맵(강조 노드)을 가리지 않게 닫는다 — 검색창을 다시
    // 클릭하면 목록이 다시 열린다 (강조는 유지)
    searchResults.style.display = 'none';
  }
  function renderSearchList() {
    if (!searchHits.length) {
      var q0 = (searchInput.value || '').trim();
      searchResults.style.display = q0 ? 'block' : 'none';
      searchResults.innerHTML = q0 ? '<div class="cnt">' + escapeHtml2(mmFmt(MML.resultsN, { n: 0 })) + '</div>' : '';
      return;
    }
    var q = (searchInput.value || '').trim().toLowerCase();
    var html = '<div class="cnt">' + escapeHtml2(mmFmt(MML.resultsN, { n: searchHits.length })) + '</div>';
    for (var i = 0; i < searchHits.length; i++) {
      var h = searchHits[i];
      var t2 = escapeHtml2(h.title);
      var idx = h.title.toLowerCase().indexOf(q);
      if (idx >= 0) {
        t2 = escapeHtml2(h.title.slice(0, idx)) + '<mark>' +
          escapeHtml2(h.title.slice(idx, idx + q.length)) + '</mark>' +
          escapeHtml2(h.title.slice(idx + q.length));
      }
      // 일치 위치 배지 — 제목 앞 색 칩 ([태그] [노드] … 에디터와 동일)
      var kb2 = '';
      for (var ki = 0; ki < (h.kinds || []).length; ki++) {
        var kn = h.kinds[ki];
        // kn = 'node' | 'tag' | 'note' | 'link' — 표시 글자는 MML 에서
        var kcls = 'kb-' + kn;
        var klabel = kn === 'node' ? MML.kindNode : kn === 'tag' ? MML.kindTag :
          kn === 'note' ? MML.kindNote : MML.kindLink;
        kb2 += '<span class="kb ' + kcls + '">' + escapeHtml2(klabel) + '</span>';
      }
      html += '<div class="hit' + (h.id === SEARCHHIT ? ' on' : '') +
        '" data-hit="' + escapeHtml2(h.id) + '" title="' + escapeHtml2(MML.hitTip) + '">' +
        '<div class="ttl">' + kb2 + t2 + '</div>' +
        '<div class="sub">' + escapeHtml2(h.path || MML.root) + '</div></div>';
    }
    searchResults.innerHTML = html;
    searchResults.style.display = 'block';
    var items = searchResults.querySelectorAll('.hit');
    for (var j = 0; j < items.length; j++) {
      (function (el2) {
        el2.addEventListener('click', function () {
          searchSel = Array.prototype.indexOf.call(items, el2);
          jumpToHit(el2.getAttribute('data-hit'));
        });
      })(items[j]);
    }
  }
  function runSearch() {
    var q = (searchInput.value || '').trim().toLowerCase();
    if (!q) {
      searchHits = []; searchSel = -1;
      if (SEARCHHIT) { SEARCHHIT = null; render(); }
      searchResults.style.display = 'none';
      searchResults.innerHTML = '';
      return;
    }
    searchHits = collectHits(q);
    searchSel = -1;
    renderSearchList();
  }
  searchInput.addEventListener('input', runSearch);
  searchInput.addEventListener('focus', function () {
    if ((searchInput.value || '').trim()) runSearch();
  });
  searchInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!searchHits.length) return;
      searchSel = (searchSel + 1) % searchHits.length;
      jumpToHit(searchHits[searchSel].id);
    }
    if (e.key === 'Escape') {
      searchInput.value = '';
      runSearch();
      searchInput.blur();
    }
  });
  // 바깥 클릭 시 결과 목록 닫기 (강조는 유지)
  document.addEventListener('pointerdown', function (e) {
    if (!document.getElementById('mm-search-wrap').contains(e.target)) {
      searchResults.style.display = 'none';
    }
  });
  // ── 휴대폰: 검색은 돋보기 단추로 접혀 있다가 누르면 머리말 첫 줄을 덮으며 펼쳐진다.
  //    (데스크톱에서는 이 단추가 CSS 로 숨어 있어 아무 일도 없다)
  var searchToggle = document.getElementById('mm-search-toggle');
  function setSearchOpen(on) {
    document.body.classList.toggle('mm-search-open', on);
    searchToggle.setAttribute('aria-expanded', on ? 'true' : 'false');
    searchToggle.setAttribute('title', on ? MML.searchClose : MML.searchOpen);
    searchToggle.setAttribute('aria-label', on ? MML.searchClose : MML.searchOpen);
    if (on) { searchInput.focus(); if ((searchInput.value || '').trim()) runSearch(); }
    else { searchResults.style.display = 'none'; searchInput.blur(); }
  }
  searchToggle.addEventListener('click', function () {
    setSearchOpen(!document.body.classList.contains('mm-search-open'));
  });
  searchInput.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && document.body.classList.contains('mm-search-open')) setSearchOpen(false);
  });

  // ── 맵 전체 첨부파일·하이퍼링크·MD 문서 목록 (2026-11-08 사용자 요청) ──
  //   에디터의 첨부·링크·MD 목록과 같은 뜻. 줄을 누르면 그 항목을 열고,
  //   [노드] 단추는 그 노드로 맵(또는 아웃라인)을 옮겨 강조한다.
  // 머리말 목록 묶음 (2026-11-27) — 앱 왼쪽 레일과 같은 순서: 링크 · 첨부 · MD · 노트
  var listBtns = { links: document.getElementById('mm-list-links'), files: document.getElementById('mm-list-files'),
    md: document.getElementById('mm-list-md'), notes: document.getElementById('mm-list-notes') };
  var listsBtn = listBtns.files;
  var listsBody = document.getElementById('mm-lists-body');
  var listsTabs = document.querySelector('#mm-lists .mm-lists-tabs');
  var LIST_TAB = 'files';
  var MD_RE = /\.(md|markdown)$/i;
  function collectLists() {
    var out = { files: [], links: [], md: [], notes: [] };
    var walk = function (n, path) {
      var title = flattenText(String(n.text || '')).replace(/\s+/g, ' ').trim();
      var p = path.concat([title]);
      var where = p.join(' › ');
      (n.attachments || []).forEach(function (a) {
        (MD_RE.test(String(a.name || '')) ? out.md : out.files).push({ node: n, where: where, att: a });
      });
      (n.links || []).forEach(function (l) { out.links.push({ node: n, where: where, link: l }); });
      if (n.notes && n.notes.length) out.notes.push({ node: n, where: where, note: n.notes[0] });
      (n.children || []).forEach(function (c) { walk(c, p); });
    };
    ROOTS().forEach(function (r) { if (r) walk(r, []); });
    return out;
  }
  function liEl(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function renderLists() {
    var L = collectLists();
    listsTabs.textContent = '';
    [['links', MML.listLinks, L.links.length], ['files', MML.listFiles, L.files.length], ['md', MML.listMd, L.md.length], ['notes', MML.listNotes, L.notes.length]].forEach(function (t) {
      var b = liEl('button', LIST_TAB === t[0] ? 'on' : '', (t[1] || t[0]) + ' ' + t[2]);
      b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('data-tab', t[0]);
      b.setAttribute('aria-selected', LIST_TAB === t[0] ? 'true' : 'false');
      b.addEventListener('click', function () { setListsOpen(true, t[0]); });
      listsTabs.appendChild(b);
    });
    listsBody.textContent = '';
    var items = L[LIST_TAB];
    if (!items.length) { listsBody.appendChild(liEl('div', 'mm-empty', MML.listEmpty || '—')); return; }
    items.forEach(function (it) {
      var row = liEl('div', 'mm-li'); row.setAttribute('data-testid', 'viewer-list-item');
      var name, title, open = null, icon;
      if (it.note) {
        icon = '🗒'; name = it.where.split(' › ').pop() || '—'; title = name;
        open = function () { setListsOpen(false); showDetail(it.node, 'notes'); };
      } else if (it.link) {
        icon = '🔗'; name = it.link.label || it.link.url; title = it.link.url;
        open = function () { window.open(it.link.url, '_blank', 'noopener'); };
      } else {
        var a = it.att;
        icon = LIST_TAB === 'md' ? '📝' : (a.kind === 'audio' ? '🎵' : a.kind === 'video' ? '🎬' : a.kind === 'image' ? '🖼' : '📎');
        name = a.name + (a.href ? (a.external ? ' ↗' : '') : ' ' + (a.localOnly ? MML.localOnly : MML.fileMissing || ''));
        title = a.name; open = openAttachmentHref(a);
      }
      var icEl = liEl('span', 'ic', it.note ? null : icon);
      // 노트 줄은 앱의 노트 아이콘 (🗒 는 글꼴에 따라 빈 네모로 보였다)
      if (it.note && IC.note) icEl.innerHTML = IC.note.replace(/width="21" height="21"/, 'width="15" height="15"');
      row.appendChild(icEl);
      var tx = liEl('div', 'tx');
      var nm = liEl('div', 'nm' + (open ? '' : ' missing'), name); nm.title = title || '';
      tx.appendChild(nm); tx.appendChild(liEl('div', 'sub', it.where));
      row.appendChild(tx);
      var go = liEl('button', 'go', MML.listGoNode || '⌖'); go.type = 'button';
      go.title = it.where;
      go.addEventListener('click', function (e) { e.stopPropagation(); setListsOpen(false); focusNodeFromOutline(it.node.id); });
      row.appendChild(go);
      row.addEventListener('click', function () { if (open) open(); else focusNodeFromOutline(it.node.id); });
      listsBody.appendChild(row);
    });
  }
  function setListsOpen(on, tab) {
    if (tab) LIST_TAB = tab;
    document.body.classList.toggle('mm-lists-open', on);
    for (var k in listBtns) {
      if (!listBtns[k]) continue;
      listBtns[k].setAttribute('aria-expanded', on && LIST_TAB === k ? 'true' : 'false');
    }
    if (on) renderLists();
  }
  Object.keys(listBtns).forEach(function (k) {
    if (!listBtns[k]) return;
    listBtns[k].addEventListener('click', function (e) {
      e.stopPropagation();
      var open = document.body.classList.contains('mm-lists-open');
      setListsOpen(!(open && LIST_TAB === k), k);
    });
  });
  document.getElementById('mm-lists-close').addEventListener('click', function () { setListsOpen(false); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && document.body.classList.contains('mm-lists-open')) setListsOpen(false);
  });
  document.addEventListener('mousedown', function (e) {
    if (!document.body.classList.contains('mm-lists-open')) return;
    var box = document.getElementById('mm-lists');
    var onBtn = false;
    for (var k in listBtns) if (listBtns[k] && listBtns[k].contains(e.target)) onBtn = true;
    if (!box.contains(e.target) && !onBtn) setListsOpen(false);
  });

  // ── 전체화면 모드 — 에디터 툴바와 동일 (F11식 토글, 아이콘·title 전환) ──
  var fsBtn = document.getElementById('mm-fullscreen');
  function syncFsBtn() {
    var on = !!document.fullscreenElement;
    fsBtn.innerHTML = on ? IC.fsExit : IC.fsEnter;
    fsBtn.className = on ? 'bb active' : 'bb';
    fsBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    fsBtn.setAttribute('title', on ? MML.fsExitApp : MML.fsEnterApp);
    fsBtn.setAttribute('aria-label', on ? MML.fsExitApp : MML.fsEnterApp);
  }
  fsBtn.addEventListener('click', function () {
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      document.documentElement.requestFullscreen();
    }
  });
  document.addEventListener('fullscreenchange', syncFsBtn);
  // 전체화면 API 가 없는 브라우저(iPhone Safari)에서는 눌러도 아무 일이 없다 — 단추를 감춘다
  if (!document.documentElement.requestFullscreen) fsBtn.style.display = 'none';
  document.getElementById('mm-zoom-out').addEventListener('click', function () {
    zoomTo((Math.round(view.k * 100) - 5) / 100); // 에디터와 동일: 5%p 단위
  });
  document.getElementById('mm-zoom-in').addEventListener('click', function () {
    zoomTo((Math.round(view.k * 100) + 5) / 100);
  });
  // 배율 숫자 클릭 = 100% 로 (앱 하단 상태바와 같다 — 따로 돋보기 단추를 두지 않는다)
  document.getElementById('mm-zoom-pct').addEventListener('click', function () { zoomTo(1); });
  // 선택 노드 화면 중앙 보기 — 배치 좌표(_cx/_cy)를 현재 줌 유지한 채 중앙에
  // ⌖ 선택 노드 화면 중앙 보기 — 에디터(Alt+F)와 동일한 토글:
  // 켜면 선택 노드(없으면 중심 주제)의 서브트리만 표시하고 화면에 맞추고,
  // 다시 누르면 전체 맵으로 복귀. 활성 상태는 버튼 하이라이트 + 아이콘
  // 전환(FocusOff)으로 표시한다.
  var centerBtn = document.getElementById('mm-center');
  function setCenterIcon(on) {
    centerBtn.innerHTML = on ? IC.focusOff : IC.focus;
    centerBtn.className = on ? 'bb active' : 'bb';
    centerBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    centerBtn.setAttribute('title', on ? MML.focusOffApp : MML.focusApp);
    centerBtn.setAttribute('aria-label', on ? MML.focusOffApp : MML.focusApp);
  }
  centerBtn.addEventListener('click', function () {
    if (FOCUS) {
      FOCUS = null;
      setCenterIcon(false);
      render();
      fit();
      return;
    }
    FOCUS = SEL || DATA.root.id;
    setCenterIcon(true);
    render();
    fit(); // 그려진 것이 서브트리뿐이므로 fit = 서브트리 맞춤
  });
  var panBtn = document.getElementById('mm-pan');
  panBtn.addEventListener('click', function () {
    panMode = !panMode;
    panBtn.className = panMode ? 'bb active' : 'bb';
    panBtn.setAttribute('aria-pressed', panMode ? 'true' : 'false');
    document.body.classList.toggle('mm-panmode', panMode);
    svg.style.cursor = panMode ? 'grab' : 'default';
  });
  // ── 체크 상태 (2026-08-09 요청) ──────────────────────────────
  // 뷰어에서 누른 체크는 **이 브라우저에 저장**된다. 내보낸 HTML 은
  // 정적 파일이라 파일 자체를 고칠 수 없다 — 대신 파일별 키로
  // localStorage 에 담아, 같은 파일을 다시 열면 그대로 살아난다.
  //   · 키    = easymindmap.viewer.checks:<파일 경로>
  //   · 값    = { "<노드id>:<항목순번>": 1 | 0 }  (원본과 다른 것만)
  //   · 원본 = 내보낼 때의 맵 상태. 저장된 값이 없으면 원본을 쓴다.
  // ⚠️ **맵 파일에는 반영되지 않는다.** 맵에 남기려면 에디터에서 체크한
  //    뒤 다시 내보내야 한다 (뷰어는 읽기 전용 사본이다).
  var CHECK_KEY = 'easymindmap.viewer.checks:' + (location.pathname || '');
  var checkOverrides = {};
  try {
    var savedChecks = localStorage.getItem(CHECK_KEY);
    if (savedChecks) checkOverrides = JSON.parse(savedChecks) || {};
  } catch (e) { checkOverrides = {}; }
  function checkKey(nodeId, seq) { return nodeId + ':' + seq; }
  function saveChecks() {
    try { localStorage.setItem(CHECK_KEY, JSON.stringify(checkOverrides)); } catch (e) {}
  }
  // 노트 체크리스트 블록 — 열쇠는 블록 id (같은 저장소를 함께 쓴다)
  function noteCheckState(note) {
    var v = note.id ? checkOverrides['note:' + note.id] : undefined;
    return v === undefined ? !!note.checked : v === 1;
  }
  function setNoteCheck(note, on) {
    if (!note.id) return;
    checkOverrides['note:' + note.id] = on ? 1 : 0;
    saveChecks();
  }
  function checkState(nodeId, seq, base) {
    var v = checkOverrides[checkKey(nodeId, seq)];
    return v === undefined ? !!base : v === 1;
  }
  function toggleCheck(nodeId, seq) {
    var k = checkKey(nodeId, seq);
    var cur = checkOverrides[k];
    // 지금 화면 상태를 뒤집는다 — 원본을 모르는 자리에서는 base 를 찾아온다
    var base = false;
    var __scanF = function scan(n) {
      if (!n) return;
      if (n.id === nodeId && n._checks) {
        for (var i = 0; i < n._checks.length; i++) {
          if (n._checks[i].s === seq) base = !!n._checks[i].c;
        }
      }
      var ks = n.children || [];
      for (var j = 0; j < ks.length; j++) scan(ks[j]);
    }; ROOTS().forEach(__scanF);
    var now = cur === undefined ? base : cur === 1;
    checkOverrides[k] = now ? 0 : 1;
    saveChecks();
    render();
  }

  // 다크 모드 — 처음 열 때는 **내보낼 때의 에디터 모드**(DATA.dark)를 따른다
  // (2026-08-08 사용자 요청: "내가 본 화면 그대로 보내진다").
  // 이 파일 안에서 ☀/🌙 로 직접 바꾼 값은 파일별로 기억해 다음에 열 때
  // 유지한다 — 예전에는 저장 키가 전역이라, 다른 맵에서 한 번 다크로
  // 바꾸면 그 뒤 내보낸 파일이 전부 다크로 열렸다.
  var darkBtn = document.getElementById('mm-dark');
  var DARK_KEY = 'easymindmap.viewer.dark:' + (location.pathname || '');
  function setDark(on) {
    document.body.classList.toggle('mm-dark', on);
    darkBtn.innerHTML = on ? IC.sun : IC.moon;
    darkBtn.setAttribute('title', on ? MML.toLightApp : MML.toDarkApp);
    darkBtn.setAttribute('aria-label', on ? MML.toLightApp : MML.toDarkApp);
    SKIN = on ? SKIN_DARK : SKIN_LIGHT;
    render(); // 노드 카드·글자·연결선까지 스킨 교체 (에디터 다크와 파리티)
    try { localStorage.setItem(DARK_KEY, on ? '1' : '0'); } catch (e) {}
  }
  darkBtn.addEventListener('click', function () {
    setDark(!document.body.classList.contains('mm-dark'));
  });
  var savedDark = null;
  try { savedDark = localStorage.getItem(DARK_KEY); } catch (e) {}
  // 이 파일에서 직접 바꾼 적이 있으면 그 값, 없으면 내보낼 때의 에디터 모드
  if (savedDark === '1' || (savedDark !== '0' && DATA.dark)) setDark(true);

  // ── 커스텀 툴팁: 커서가 설명을 가리지 않게 요소 "위쪽 중앙"에 표시 ──
  var tipEl = document.createElement('div');
  tipEl.id = 'mm-tip';
  document.body.appendChild(tipEl);
  var tipSavedAttr = null, tipSavedSvg = null;
  function tipRestore() {
    if (tipSavedAttr) {
      if (!tipSavedAttr.el.getAttribute('title')) tipSavedAttr.el.setAttribute('title', tipSavedAttr.t);
      tipSavedAttr = null;
    }
    if (tipSavedSvg) {
      if (tipSavedSvg.node.parentNode !== tipSavedSvg.parent) {
        tipSavedSvg.parent.insertBefore(tipSavedSvg.node, tipSavedSvg.parent.firstChild);
      }
      tipSavedSvg = null;
    }
    tipEl.style.display = 'none';
  }
  function tipShow(anchor, text, cursorY) {
    tipEl.textContent = text;
    tipEl.style.display = 'block';
    var r = anchor.getBoundingClientRect();
    var tw = tipEl.offsetWidth, th = tipEl.offsetHeight;
    var left = Math.max(4, Math.min(window.innerWidth - tw - 4, r.left + r.width / 2 - tw / 2));
    var top = r.top - th - 8;
    // 위 공간이 없어 아래에 표시할 때는 마우스 커서 그림(핫스팟 아래로
    // ~22px)보다 더 아래에 — 최상단 아이콘에서 커서가 설명을 가리던 문제
    if (top < 4) top = Math.max(r.bottom + 8, (cursorY || 0) + 24);
    tipEl.style.left = left + 'px';
    tipEl.style.top = top + 'px';
  }
  // 손가락으로 톡 치면 브라우저가 흉내 mouseover 를 보낸다 — 그때 뜬 설명은 손을 떼도
  // 남아 화면을 가린다. 손가락 직후의 mouseover 는 설명을 띄우지 않는다.
  var lastTouchAt = 0;
  document.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'touch') lastTouchAt = Date.now();
  }, true);
  document.addEventListener('mouseover', function (e) {
    var target = e.target;
    if (!target || !target.closest) return;
    tipRestore();
    if (Date.now() - lastTouchAt < 1000) return;
    var host = target.closest('[title]');
    if (host && (host.getAttribute('title') || '').replace(/\s/g, '')) {
      var text = host.getAttribute('title');
      host.removeAttribute('title');
      tipSavedAttr = { el: host, t: text };
      tipShow(host, text, e.clientY);
      return;
    }
    var n = target;
    while (n && n.tagName && n.tagName.toLowerCase() !== 'svg' && n.tagName.toLowerCase() !== 'body') {
      var tt = n.querySelector && n.querySelector(':scope > title');
      if (tt && (tt.textContent || '').replace(/\s/g, '')) {
        tipSavedSvg = { parent: n, node: tt };
        var txt2 = tt.textContent;
        tt.parentNode.removeChild(tt);
        tipShow(n, txt2, e.clientY);
        return;
      }
      n = n.parentElement;
    }
  });
  document.addEventListener('mouseout', function (e) {
    var anchor = tipSavedAttr ? tipSavedAttr.el : (tipSavedSvg ? tipSavedSvg.parent : null);
    if (!anchor) return;
    if (e.relatedTarget && anchor.contains(e.relatedTarget)) return;
    tipRestore();
  });
  document.addEventListener('pointerdown', tipRestore, true);
  document.getElementById('mm-expand').addEventListener('click', function () {
    ROOTS().forEach(function (r) { setAll(r, false); r.collapsed = false; }); render(); fit();
  });
  document.getElementById('mm-collapse').addEventListener('click', function () {
    ROOTS().forEach(function (r) { setAll(r, true); r.collapsed = false; }); render(); fit();
  });

  // ── 아웃라인 페인 (읽기 전용 네비게이션) — 에디터의 아웃라인과 짝 ──
  //   분할 보기(mm-outline-split): 좌 아웃라인 + 우 맵
  //   전체 모드(mm-outline-full): 화면 전체 아웃라인 (맵 숨김)
  //   행 클릭 = 그 노드를 맵에서 중앙+강조(검색 이동과 동일). 캐럿 =
  //   접기/펴기. 노트 배지 클릭 = 노트 팝업.
  var olBody = document.getElementById('mm-outline-body');
  var NOTE_BADGE = { paragraph: { c: '#6B7280', t: 'T' }, code_block: { c: '#D97706', t: 'C' },
    table: { c: '#0EA5E9', t: '⊞' }, checklist: { c: '#16A34A', t: '✓' } };
  function outlineVisible() {
    return document.body.classList.contains('mm-outline-split') ||
      document.body.classList.contains('mm-outline-full');
  }
  function focusNodeFromOutline(id) {
    // 검색 이동과 동일: 강조 + 접힌 조상 펼침 + 중앙(맵이 보일 때만 이동)
    SEARCHHIT = id;
    SEL = id; // 아웃라인에서 고른 노드 = 선택 노드 (맵 클릭과 같은 상태)
    if (FOCUS) { FOCUS = null; setCenterIcon(false); }
    expandTo(id);
    render();
    if (!document.body.classList.contains('mm-outline-full')) {
      var found = null;
      var __walkF = function walk(n) {
        if (n.id === id) { found = n; return; }
        var kids = n.children || [];
        for (var i = 0; i < kids.length && !found; i++) walk(kids[i]);
      }; ROOTS().forEach(function (r) { if (!found) __walkF(r); });
      if (found && found._cx != null) {
        var rect = svg.getBoundingClientRect();
        view.k = 1;
        view.x = rect.width / 2 - found._cx;
        view.y = rect.height / 2 - found._cy;
        applyView();
      }
    }
  }
  // **맵에서 노드를 고르면 아웃라인의 그 행으로 간다** (2026-09-04 사용자
  // 보고 — 에디터는 양방향인데 뷰어는 아웃라인 → 맵 한쪽만 됐다).
  // 선택이 **바뀐 때만** 스크롤한다 — 접기/펴기·검색 같은 다른 이유의
  // 재구축에서 화면을 끌고 다니면 사용자가 보던 자리를 잃는다.
  var olScrolledTo = null;
  function buildOutline() {
    olBody.textContent = '';
    var __walkF = function walk(node, depth) {
      var row = el2('div', 'mm-ol-row' + (depth === 0 ? ' root' : '') +
        (SEARCHHIT === node.id ? ' on' : '') + (SEL === node.id ? ' sel' : ''));
      row.setAttribute('data-oid', node.id);
      row.style.paddingLeft = (6 + depth * 16) + 'px';
      var kids = node.children || [];
      // 캐럿(접기) 또는 점
      if (kids.length) {
        var car = el2('span', 'mm-ol-caret');
        car.textContent = node.collapsed ? '▸' : '▾';
        car.addEventListener('click', function (e) {
          e.stopPropagation();
          node.collapsed = !node.collapsed; render();
        });
        row.appendChild(car);
      } else {
        var dot = el2('span', 'mm-ol-caret mm-ol-dot'); dot.textContent = '·';
        row.appendChild(dot);
      }
      // 본문은 **에디터 아웃라인과 같은 규칙으로 블록을 그대로 그린다**
      // (2026-09-04 사용자 보고 — 에디터는 코드·표가 보이는데 뷰어는
      // '⧉코드'·'⊞표' 로 접혀 있었다. 접는 규칙(flattenText)은 검색 결과
      // 한 줄 요약의 것이지 아웃라인 행의 것이 아니다 — RichTextHtml 참조)
      var txt = el2('div', 'mm-ol-txt'); txt.appendChild(richTextEl(node.text || ''));
      row.appendChild(txt);
      // 노트 배지
      var notes = node.notes || [];
      var kinds = {};
      for (var n2 = 0; n2 < notes.length; n2++) {
        var tp = noteType(notes[n2]); if (!kinds[tp]) kinds[tp] = true;
      }
      Object.keys(kinds).forEach(function (k) {
        var meta = NOTE_BADGE[k] || NOTE_BADGE.paragraph;
        var b = el2('span', 'mm-ol-badge'); b.style.background = meta.c;
        b.textContent = meta.t; b.title = MML.viewNote;
        b.addEventListener('click', function (e) { e.stopPropagation(); showDetail(node, 'notes'); });
        row.appendChild(b);
      });
      row.addEventListener('click', function () { focusNodeFromOutline(node.id); });
      olBody.appendChild(row);
      if (!node.collapsed) for (var i = 0; i < kids.length; i++) walk(kids[i], depth + 1);
    }; ROOTS().forEach(function (r) { __walkF(r, 0); });
    if (SEL !== olScrolledTo) {
      olScrolledTo = SEL;
      var selRow = SEL ? olBody.querySelector('.mm-ol-row.sel') : null;
      // 에디터 OutlineScrollSync 와 같은 규칙 — 보이면 그대로, 아니면 가장 가까운 자리로
      if (selRow && selRow.scrollIntoView) selRow.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }
  function el2(tag, cls) { var e = document.createElement(tag); if (cls) e.className = cls; return e; }

  // ── 아웃라인 행 본문 — 에디터 NodeRichText(RichTextHtml.tsx) 와 같은 규칙 ──
  //   · 코드 펜스(백틱x3)  → 언어 라벨 헤더 + ⧉ 복사 + 모노 줄 (.mm-code)
  //   · 파이프 표       → 격자 표 + ⧉ 복사 (.mm-table)
  //   · - [x] 체크 줄   → 체크 글리프 (뷰어는 표시만)
  //   · 인라인 마크     → **굵게** 등 (마커 숨김 — 맵과 같은 parseInlineSegs)
  //   원문 순서(코드 앞 텍스트 → 표 → 코드 → 뒤 텍스트)를 그대로 지킨다.
  function inlineSpansEl(line) {
    var frag = document.createDocumentFragment();
    var segs = parseInlineSegs(line);
    for (var i = 0; i < segs.length; i++) {
      var sg = segs[i];
      var sp = document.createElement('span');
      if (sg.b) sp.style.fontWeight = '700';
      if (sg.i) sp.style.fontStyle = 'italic';
      var deco = [];
      if (sg.s) deco.push('line-through');
      if (sg.u) deco.push('underline');
      if (deco.length) sp.style.textDecoration = deco.join(' ');
      if (sg.h) { sp.style.background = '#FFE066'; sp.style.color = '#1F1B16'; sp.style.borderRadius = '2px'; sp.style.padding = '0 1px'; }
      else if (sg.c) { sp.style.background = CODE_BG; sp.style.color = CODE_TEXT; sp.style.fontFamily = CODE_FONT; sp.style.borderRadius = '2px'; }
      else if (sg.col) sp.style.color = sg.col;
      sp.textContent = sg.t;
      frag.appendChild(sp);
    }
    return frag;
  }
  function richTextLines(root, seg) {
    var lines = String(seg || '').split('\n');
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var d = el2('div', 'mm-ol-line');
      var m = /^[ \t]*[-*+][ \t]+\[([ xX])\][ \t]?(.*)$/.exec(line);
      if (m) {
        var on = m[1] !== ' ';
        var gl = el2('span', 'mm-ol-check' + (on ? ' on' : ''));
        gl.textContent = on ? '✓' : '';
        d.appendChild(gl);
        d.appendChild(inlineSpansEl(m[2]));
      } else {
        d.appendChild(inlineSpansEl(line));
      }
      root.appendChild(d);
    }
  }
  function richTextPlain(root, seg) {
    var mdt = parseMdTable(seg);
    if (!mdt) { richTextLines(root, seg); return; }
    if (mdt.before) richTextLines(root, mdt.before);
    // 표 — 노트 패널의 표와 같은 DOM(.mm-table) + 바깥 위 ⧉ 복사 스트립
    var tblWrap = el2('div', 'mm-ol-table');
    var tBtn = el2('button', 'mm-copy');
    tBtn.textContent = '⧉';
    tBtn.setAttribute('title', MML.copyTable);
    (function (hdrs, rws, b) {
      b.addEventListener('click', function (ev) { ev.stopPropagation(); copyTableData(hdrs, rws, b); });
    })(mdt.headers, mdt.rows, tBtn);
    tblWrap.appendChild(tBtn);
    var scroll = el2('div', 'mm-ol-scroll');
    var tbl = el2('table', 'mm-table');
    var allRows = [mdt.headers].concat(mdt.rows);
    for (var ri = 0; ri < allRows.length; ri++) {
      var tr = document.createElement('tr');
      for (var ci = 0; ci < allRows[ri].length; ci++) {
        var cell = document.createElement(ri === 0 ? 'th' : 'td');
        if (mdt.aligns && mdt.aligns[ci]) cell.style.textAlign = mdt.aligns[ci]; // GFM 열 정렬
        appendCellLines(cell, allRows[ri][ci], true); // 셀 안 '<br>' = 줄바꿈
        tr.appendChild(cell);
      }
      tbl.appendChild(tr);
    }
    scroll.appendChild(tbl);
    tblWrap.appendChild(scroll);
    root.appendChild(tblWrap);
    if (mdt.after) richTextPlain(root, mdt.after); // 표 뒤 글에 표가 또 있으면 그것도 (2026-09-22)
  }
  // 코드 패널 하나 — 노트 패널의 코드 블록과 같은 DOM(.mm-code) (맵 패널과 같은 색)
  function codePanelEl(root, mdc) {
    // 코드 패널 — 노트 패널의 코드 블록과 같은 DOM(.mm-code) (맵 패널과 같은 색)
    var wrap = el2('div', 'mm-code mm-ol-code');
    var head = el2('div', 'mm-code-head');
    var langEl = document.createElement('span');
    langEl.textContent = mdc.lang || 'code';
    var btn = el2('button', 'mm-copy');
    btn.textContent = '⧉';
    btn.setAttribute('title', MML.copyCode);
    (function (t, b) {
      b.addEventListener('click', function (ev) { ev.stopPropagation(); copyText(t, b); });
    })(mdc.code.join('\n'), btn);
    head.appendChild(langEl);
    head.appendChild(btn);
    var pre = document.createElement('pre');
    // 격자 배치 — 맵·에디터 아웃라인과 같은 규칙(글자마다 칸)이라 폰트
    // 폴백과 무관하게 상자 도식이 어긋나지 않는다 (utils/monoGrid 동일)
    for (var li = 0; li < mdc.code.length; li++) {
      var ln = mdc.code[li];
      var lineEl = document.createElement('div');
      for (var k = 0; k < ln.length; k++) {
        var ch = ln.charAt(k);
        var cs = document.createElement('span');
        cs.style.display = 'inline-block';
        cs.style.width = (cellsOf(ch) * CELL_RATIO) + 'em';
        cs.textContent = ch === ' ' ? '\u00A0' : ch;
        lineEl.appendChild(cs);
      }
      if (ln === '') lineEl.textContent = '\u00A0';
      pre.appendChild(lineEl);
    }
    wrap.appendChild(head);
    wrap.appendChild(pre);
    root.appendChild(wrap);
  }
  function richTextEl(text) {
    var root = el2('div', 'mm-ol-rich');
    var raw = String(text || '');
    // 코드 블록 전부 — 각 블록 앞 글 → 패널, 마지막 블록 뒤 글 (2026-09-22)
    var codes = parseMdCodes(raw);
    if (!codes.length) { richTextPlain(root, raw); return root; }
    for (var ci0 = 0; ci0 < codes.length; ci0++) {
      if (codes[ci0].before) richTextPlain(root, codes[ci0].before);
      codePanelEl(root, codes[ci0]);
    }
    if (codes[codes.length - 1].after) richTextPlain(root, codes[codes.length - 1].after);
    return root;
  }
  // render()가 끝날 때마다 호출됨 (호이스팅) — 보일 때만 재구축
  function syncOutline() { if (outlineVisible()) buildOutline(); }

  // 헤더 토글 — 분할 / 전체(아웃라인·맵)
  var olSplitBtn = document.getElementById('mm-outline-split');
  var viewToggleBtn = document.getElementById('mm-view-toggle');
  // 아웃라인 모드(불릿 목록) / 맵 모드(마인드맵 노드) 아이콘 — 에디터와 동일 도안.
  var OUTLINE_ICON = IC.outline, MINDMAP_ICON = IC.mindmap;
  function syncViewToggle() {
    var split = document.body.classList.contains('mm-outline-split');
    var full = document.body.classList.contains('mm-outline-full');
    olSplitBtn.className = split ? 'icon active' : 'icon';
    olSplitBtn.setAttribute('aria-pressed', split ? 'true' : 'false');
    olSplitBtn.setAttribute('title', split ? MML.splitClose : MML.splitOpen);
    // 분할 중에는 전체 토글 비활성 (에디터와 동일 규칙)
    viewToggleBtn.disabled = split;
    viewToggleBtn.style.opacity = split ? '0.4' : '1';
    viewToggleBtn.style.cursor = split ? 'default' : 'pointer';
    viewToggleBtn.innerHTML = full ? MINDMAP_ICON : OUTLINE_ICON;
    viewToggleBtn.className = full ? 'icon active' : 'icon';
    viewToggleBtn.setAttribute('title', split
      ? MML.splitBusy
      : (full ? MML.toMap : MML.toOutline));
  }
  olSplitBtn.addEventListener('click', function () {
    var on = document.body.classList.toggle('mm-outline-split');
    if (on) document.body.classList.remove('mm-outline-full');
    syncViewToggle();
    if (outlineVisible()) buildOutline();
  });
  viewToggleBtn.addEventListener('click', function () {
    if (document.body.classList.contains('mm-outline-split')) return; // 비활성
    document.body.classList.toggle('mm-outline-full');
    syncViewToggle();
    if (outlineVisible()) buildOutline();
  });

  // ── 간트 차트 (읽기 전용, 2026-11-27 사용자 요청: "뷰어에 읽기 전용 간트") ─────────────
  //   앱 GanttView/TaskListView 와 같은 화면을 맵 아래 칸에 연다. 줄·막대 자료는 내보낼 때 앱의
  //   buildGanttRows 로 구워 둔 것(DATA.gantt)이라 앱과 같은 줄이 나온다. 막대 끌기는 없다(읽기 전용).
  //   보기 설정(눈금·배율·숨김·테마·개요·칸 폭)은 앱과 같은 열쇠로 이 브라우저에 기억한다.
  var GD = DATA.gantt || { rows: [], tasks: [] };
  var GTHEMES = DATA.ganttThemes || {};
  var GBox = document.getElementById('mm-gantt');
  var GBtn = document.getElementById('mm-gantt-btn');
  var G_SCALES = ['day', 'week', 'month', 'year'];
  var G_DAY_W = { day: 26, week: 9, month: 3.2, year: 0.9 };
  var G_ZOOMS = [0.5, 0.67, 0.8, 1, 1.25, 1.5, 2, 3];
  var G_ROW = 30, G_HEAD = 46;
  var G_COLS = [['assignee', 1.5], ['start', 1], ['finish', 1], ['duration', 0.7], ['complete', 0.8]];
  var G_COLW = 5;
  var G_PREF = 'emm.gantt.prefs', G_H = 'emm.viewer.gantt.h', G_ON = 'emm.viewer.gantt.on';
  var gPrefs = (function () {
    var d = { scale: 'day', zoom: 3, showAll: false, theme: 'vivid', details: true, taskW: 240, detailW: 400 };
    try {
      var p = JSON.parse(localStorage.getItem(G_PREF) || '{}') || {};
      return {
        scale: G_SCALES.indexOf(p.scale) >= 0 ? p.scale : d.scale,
        zoom: typeof p.zoom === 'number' && p.zoom >= 0 && p.zoom < G_ZOOMS.length ? p.zoom : d.zoom,
        showAll: typeof p.showAll === 'boolean' ? p.showAll : d.showAll,
        theme: GTHEMES[p.theme] ? p.theme : d.theme,
        details: typeof p.details === 'boolean' ? p.details : d.details,
        taskW: typeof p.taskW === 'number' && p.taskW >= 140 ? Math.min(700, p.taskW) : d.taskW,
        detailW: typeof p.detailW === 'number' && p.detailW >= 220 ? Math.min(800, p.detailW) : d.detailW
      };
    } catch (e) { return d; }
  })();
  function gSetPref(p) {
    for (var k in p) gPrefs[k] = p[k];
    try { localStorage.setItem(G_PREF, JSON.stringify(gPrefs)); } catch (e) {}
  }
  var gView = 'gantt', gFolded = {}, gWho = '*all*', gStatus = 'all', gGrouped = false, gScrollPending = true;
  function gT(k, v) { var s = MML['g.' + k] || k; return v ? mmFmt(s, v) : s; }
  function gEsc(x) { return String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function gAlpha(hex, a) { var n = parseInt(String(hex).slice(1), 16); return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; }
  // 앱 테마 토큰 (밝게/어둡게)
  function gTok() {
    return document.body.classList.contains('mm-dark')
      ? { surface: '#181A20', surfaceAlt: '#1C1F26', border: '#2A2E38', divider: '#23262E', text: '#E8E6E3', muted: '#A09A90', subtle: '#6B6558', primary: '#F59E0B', primarySoft: '#3B2A0A', primaryBorder: '#F59E0B' }
      : { surface: '#FFFFFF', surfaceAlt: '#FBF8F3', border: '#E8E0D2', divider: '#EFE8DB', text: '#1F1B16', muted: '#6B6358', subtle: '#958A78', primary: '#D97706', primarySoft: '#FEF3C7', primaryBorder: '#F59E0B' };
  }
  // 날짜 (UTC 자정 기준 — 앱 ganttModel 과 같다)
  var G_DAY = 86400000;
  function gNum(v) { return Math.round(Date.UTC(+v.slice(0, 4), +v.slice(5, 7) - 1, +v.slice(8, 10)) / G_DAY); }
  function gStr(n) { return new Date(n * G_DAY).toISOString().slice(0, 10); }
  function gWd(n) { return new Date(n * G_DAY).getUTCDay(); }
  function gToday() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function gShort(v, year, full) { if (!v) return ''; return +v.slice(0, 4) === year ? v.slice(5).replace('-', '/') : (full ? v.replace(/-/g, '/') : v.slice(2).replace(/-/g, '/')); }
  function gTaskStatus(t, today) {
    if (t.progress === 100) return 'done';
    var s = t.start || t.end, e = t.end || t.start;
    if (!s || !e) return 'nodate';
    if (e < today) return 'late';
    if (s <= today) return 'doing';
    return 'todo';
  }
  function ganttOn() { return document.body.classList.contains('mm-gantt-on'); }
  function gVisible() {
    var rows = GD.rows || [], out = [], i;
    if (!gPrefs.showAll) {
      var byId = {};
      for (i = 0; i < rows.length; i++) byId[rows[i].id] = rows[i];
      for (i = 0; i < rows.length; i++) {
        var r = rows[i]; if (!r.dated) continue;
        var d = 0;
        for (var p = r.parentId ? byId[r.parentId] : null; p; p = p.parentId ? byId[p.parentId] : null) if (p.dated) d++;
        out.push({ r: r, depth: d });
      }
      return out;
    }
    var hide = Infinity;
    for (i = 0; i < rows.length; i++) {
      var q = rows[i];
      if (q.depth > hide) continue;
      hide = Infinity;
      out.push({ r: q, depth: q.depth });
      if (gFolded[q.id] && q.hasChildren) hide = q.depth;
    }
    return out;
  }
  function gRange(scale, today) {
    if (!GD.min || !GD.max) return null;
    var a = Math.min(gNum(GD.min), gNum(today)) - 3, b = Math.max(gNum(GD.max), gNum(today)) + 10;
    if (scale === 'week') { while (gWd(a) !== 1) a--; }
    if (scale === 'month') { a = gNum(gStr(a).slice(0, 8) + '01'); b = gNum(gStr(b + 31).slice(0, 8) + '01') - 1; }
    if (scale === 'year') { a = gNum(gStr(a).slice(0, 4) + '-01-01'); b = gNum(String(+gStr(b).slice(0, 4) + 1) + '-01-01') - 1; }
    return { a: a, b: b, days: b - a + 1 };
  }
  var gScrollEl = null;
  function gBtnStyle(on, th, T) {
    return 'font-size:11.5px;padding:3px 9px;border-radius:6px;cursor:pointer;line-height:1.4;font-family:inherit;border:1px solid ' + (on ? th.accent : T.border) +
      ';background:' + (on ? gAlpha(th.accent, 0.12) : T.surface) + ';color:' + (on ? th.accent : T.text) + ';font-weight:' + (on ? 700 : 500);
  }
  function renderGantt() {
    if (!GBox || !ganttOn()) return;
    var T = gTok(), th = GTHEMES[gPrefs.theme] || GTHEMES.vivid || { palette: ['#4C6EF5'], accent: '#4C6EF5', today: '#E03131', summary: '#495057', weekend: 'rgba(76,110,245,0.07)' };
    var today = gToday(), year = new Date().getFullYear();
    var sep = '<span style="width:1px;height:18px;background:' + T.border + ';margin:0 3px"></span>';
    var h = [];
    // 머리줄 — [간트|작업 목록] [일 주 월 년] [－ ＋] [오늘] [개요] [☐ 일정 없는 노드] [테마] ... [✕]
    h.push('<div class="g-bar" style="display:flex;align-items:center;gap:5px;padding:6px 10px;border-bottom:1px solid ' + T.divider + ';background:linear-gradient(180deg,' + gAlpha(th.accent, 0.08) + ',' + T.surfaceAlt + ');flex-shrink:0;flex-wrap:wrap">');
    h.push('<span style="font-size:12.5px;font-weight:800;color:' + th.accent + '">▤ ' + gEsc(gT('title')) + '</span>');
    h.push('<span style="display:flex;margin-left:4px;border:1px solid ' + T.border + ';border-radius:7px;overflow:hidden">');
    ['gantt', 'tasks'].forEach(function (v) {
      var on = gView === v;
      h.push('<button type="button" data-g="view" data-v="' + v + '" data-testid="gantt-view-' + v + '" style="font-size:11.5px;padding:3px 10px;border:none;cursor:pointer;font-family:inherit;background:' + (on ? th.accent : T.surface) + ';color:' + (on ? '#fff' : T.text) + ';font-weight:' + (on ? 700 : 500) + '">' +
        gEsc(v === 'gantt' ? gT('viewGantt') : gT('viewTasks') + ' ' + (GD.tasks || []).length) + '</button>');
    });
    h.push('</span>');
    if (gView === 'gantt') {
      h.push(sep);
      G_SCALES.forEach(function (s) { h.push('<button type="button" data-g="scale" data-v="' + s + '" data-testid="gantt-scale-' + s + '" style="' + gBtnStyle(gPrefs.scale === s, th, T) + '">' + gEsc(gT(s)) + '</button>'); });
      h.push(sep);
      h.push('<button type="button" data-g="zoom" data-v="-1" title="' + gEsc(gT('zoomOut')) + '" aria-label="' + gEsc(gT('zoomOut')) + '"' + (gPrefs.zoom === 0 ? ' disabled' : '') + ' style="' + gBtnStyle(false, th, T) + ';padding:3px 8px;font-weight:700">－</button>');
      h.push('<span data-testid="gantt-zoom" style="font-size:10.5px;color:' + T.muted + ';min-width:34px;text-align:center">' + Math.round(G_ZOOMS[gPrefs.zoom] * 100) + '%</span>');
      h.push('<button type="button" data-g="zoom" data-v="1" title="' + gEsc(gT('zoomIn')) + '" aria-label="' + gEsc(gT('zoomIn')) + '"' + (gPrefs.zoom === G_ZOOMS.length - 1 ? ' disabled' : '') + ' style="' + gBtnStyle(false, th, T) + ';padding:3px 8px;font-weight:700">＋</button>');
      h.push('<button type="button" data-g="today" data-testid="gantt-today" style="' + gBtnStyle(false, th, T) + '">' + gEsc(gT('today')) + '</button>');
      h.push('<button type="button" data-g="details" title="' + gEsc(gT('detailsTip')) + '" style="' + gBtnStyle(gPrefs.details, th, T) + '">' + gEsc(gT('details')) + '</button>');
      h.push(sep);
      h.push('<label style="display:flex;align-items:center;gap:4px;font-size:11.5px;cursor:pointer;white-space:nowrap;color:' + T.text + '"><input type="checkbox" data-g="showAll" data-testid="gantt-show-all"' + (gPrefs.showAll ? ' checked' : '') + '>' + gEsc(gT('showAll')) + '</label>');
      h.push(sep);
      h.push('<label style="display:flex;align-items:center;gap:4px;font-size:11.5px;color:' + T.muted + '">' + gEsc(gT('theme')) + '<select data-g="theme" data-testid="gantt-theme" style="font-size:11.5px;padding:2px 4px;border-radius:6px;border:1px solid ' + T.border + ';background:' + T.surface + ';color:' + T.text + ';font-family:inherit">');
      Object.keys(GTHEMES).forEach(function (k) { h.push('<option value="' + k + '"' + (gPrefs.theme === k ? ' selected' : '') + '>' + gEsc(gT('theme.' + k)) + '</option>'); });
      h.push('</select></label>');
    }
    var hint = gView === 'tasks' ? gT('tasksHint') : gT('hintReadOnly');
    h.push('<span title="' + gEsc(hint) + '" style="flex:1;min-width:8px;font-size:10.5px;color:' + T.subtle + ';overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + gEsc(hint) + '</span>');
    h.push('<button type="button" data-g="close" data-testid="gantt-dock-close" title="' + gEsc(gT('close')) + '" aria-label="' + gEsc(gT('close')) + '" style="font-size:11.5px;padding:3px 7px;border-radius:6px;cursor:pointer;border:1px solid ' + T.border + ';background:' + T.surface + ';color:' + T.text + '">✕</button>');
    h.push('</div>');
    if (gView === 'tasks') h.push(gTasksHtml(T, today, year));
    else h.push(gChartHtml(T, th, today, year));
    var keep = gScrollEl ? { l: gScrollEl.scrollLeft, t: gScrollEl.scrollTop } : null;
    GBox.querySelector('.g-inner').innerHTML = h.join('');
    gScrollEl = GBox.querySelector('[data-testid="gantt-scroll"]');
    if (gScrollEl && keep && !gScrollPending) { gScrollEl.scrollLeft = keep.l; gScrollEl.scrollTop = keep.t; }
    if (gScrollEl && gScrollPending) {
      gScrollPending = false;
      var first = GD.min && gNum(GD.min) > gNum(today) ? GD.min : today;
      gScrollToDay(first);
    }
  }
  var gGeom = null; // { a, dw, leftW, rightW }
  function gScrollToDay(d) {
    if (!gScrollEl || !gGeom) return;
    var x = (gNum(d) - gGeom.a) * gGeom.dw;
    gScrollEl.scrollLeft = Math.max(0, x - (gScrollEl.clientWidth - gGeom.leftW - gGeom.rightW) / 3);
  }
  function gChartHtml(T, th, today, year) {
    var range = gRange(gPrefs.scale, today);
    if (!range) return '<div data-testid="gantt-empty" style="padding:18px;font-size:12.5px;color:' + T.muted + ';line-height:1.6">' + gEsc(gT('empty')) + '</div>';
    var scale = gPrefs.scale, dw = G_DAY_W[scale] * G_ZOOMS[gPrefs.zoom];
    var leftW = gPrefs.taskW, rightW = gPrefs.details ? gPrefs.detailW : 0;
    var viewW = GBox.clientWidth || 800;
    // 좁은 화면(휴대폰) — 작업명·개요 칸이 화면을 다 덮어 막대가 안 보이던 것: 개요 칸은 접고 작업명 칸을 줄인다
    gGeom = { a: range.a, dw: dw, leftW: leftW, rightW: rightW };
    if (leftW + rightW > viewW * 0.75) { rightW = 0; leftW = Math.min(leftW, Math.max(120, Math.round(viewW * 0.4))); gGeom.leftW = leftW; gGeom.rightW = 0; }
    var timelineW = Math.max(range.days * dw, viewW - leftW - rightW);
    // 눈금
    var top = [], bottom = [], cur = '', d, s;
    for (d = range.a; d <= range.b; d++) {
      s = gStr(d);
      var yearly = scale === 'month' || scale === 'year';
      var key = yearly ? s.slice(0, 4) : s.slice(0, 7);
      if (key !== cur) { top.push({ x: (d - range.a) * dw, w: 0, label: yearly ? key : s.slice(0, 4) + '.' + s.slice(5, 7) }); cur = key; }
      var md = s.slice(5);
      if (scale === 'day') { var wd = gWd(d); bottom.push({ x: (d - range.a) * dw, w: dw, label: String(+s.slice(8, 10)), weekend: wd === 0 || wd === 6, today: s === today }); }
      else if (scale === 'week' && gWd(d) === 1) bottom.push({ x: (d - range.a) * dw, w: dw * 7, label: (+s.slice(5, 7)) + '/' + (+s.slice(8, 10)) });
      else if (scale === 'month' && s.slice(8, 10) === '01') bottom.push({ x: (d - range.a) * dw, w: 0, label: s.slice(5, 7) });
      else if (scale === 'year' && (md === '01-01' || md === '04-01' || md === '07-01' || md === '10-01')) bottom.push({ x: (d - range.a) * dw, w: 0, label: 'Q' + ((+s.slice(5, 7) + 2) / 3) });
    }
    var i;
    for (i = 0; i < top.length; i++) top[i].w = (i + 1 < top.length ? top[i + 1].x : timelineW) - top[i].x;
    if (scale === 'month' || scale === 'year') for (i = 0; i < bottom.length; i++) bottom[i].w = (i + 1 < bottom.length ? bottom[i + 1].x : timelineW) - bottom[i].x;
    var solid = function (a, base) { return a > 0 ? 'linear-gradient(' + gAlpha(th.accent, a) + ',' + gAlpha(th.accent, a) + '),' + base : base; };
    var wsum = 0; G_COLS.forEach(function (c) { wsum += c[1]; });
    var colW = function (w) { return Math.max(36, Math.floor((rightW - 2) * w / wsum)); };
    var cell = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0 6px;font-size:11.5px;flex-shrink:0;box-sizing:border-box;';
    var rz = function (which) { return '<span data-g="resize" data-v="' + which + '" title="' + gEsc(gT('drag')) + '" style="position:absolute;top:0;bottom:0;width:8px;' + (which === 'task' ? 'right' : 'left') + ':-4px;cursor:col-resize;z-index:5"></span>'; };
    var vis = gVisible();
    var h = [];
    h.push('<div data-testid="gantt-scroll" style="flex:1;min-height:0;overflow:auto;position:relative">');
    h.push('<div style="width:' + (leftW + timelineW + rightW) + 'px;position:relative">');
    // 머리글
    h.push('<div style="position:sticky;top:0;z-index:3;display:flex;height:' + G_HEAD + 'px;background:' + T.surfaceAlt + ';border-bottom:2px solid ' + gAlpha(th.accent, 0.5) + '">');
    h.push('<div style="position:sticky;left:0;z-index:4;display:flex;align-items:flex-end;width:' + leftW + 'px;flex-shrink:0;background:' + solid(0.10, T.surfaceAlt) + ';border-right:1px solid ' + T.border + ';padding-bottom:7px;font-weight:700;color:' + T.text + '"><span style="' + cell + 'width:' + leftW + 'px">' + gEsc(gT('task')) + '</span>' + rz('task') + '</div>');
    h.push('<div style="position:relative;width:' + timelineW + 'px;flex-shrink:0;overflow:hidden">');
    top.forEach(function (k, j) {
      h.push('<div style="position:absolute;left:' + k.x + 'px;top:0;width:' + k.w + 'px;height:22px;border-left:1px solid ' + T.border + ';font-size:11.5px;font-weight:800;padding:4px 6px;box-sizing:border-box;overflow:hidden;white-space:nowrap;color:' + th.accent + ';background:' + (j % 2 ? gAlpha(th.accent, 0.05) : gAlpha(th.accent, 0.11)) + '">' + (k.w >= 48 ? gEsc(k.label) : '') + '</div>');
    });
    bottom.forEach(function (k) {
      var lab = (scale === 'month' || scale === 'year') && k.w < 18 ? '' : (scale === 'day' && dw < 15 && !k.today && +k.label % 5 !== 1 ? '' : k.label);
      h.push('<div style="position:absolute;left:' + k.x + 'px;top:22px;' + (k.w ? 'width:' + k.w + 'px;' : '') + 'height:24px;border-left:1px solid ' + T.divider + ';font-size:10px;text-align:' + (scale === 'day' ? 'center' : 'left') + ';padding:' + (scale === 'day' ? '5px 0' : '5px 4px') + ';box-sizing:border-box;color:' + (k.today ? '#fff' : k.weekend ? th.today : T.muted) + ';' + (k.today ? 'background:' + th.today + ';border-radius:4px;font-weight:800;' : 'font-weight:500;') + 'white-space:nowrap;overflow:hidden">' + gEsc(lab) + '</div>');
    });
    h.push('</div>');
    if (rightW > 0) {
      h.push('<div style="position:sticky;right:0;z-index:4;display:flex;align-items:flex-end;width:' + rightW + 'px;flex-shrink:0;background:' + solid(0.10, T.surfaceAlt) + ';border-left:1px solid ' + T.border + ';padding-bottom:7px;font-weight:700;color:' + T.text + ';box-shadow:-4px 0 8px rgba(0,0,0,0.06)">' + rz('detail'));
      G_COLS.forEach(function (c) { h.push('<span style="' + cell + 'width:' + colW(c[1]) + 'px;text-align:' + (c[0] === 'assignee' ? 'left' : 'center') + '">' + gEsc(gT('col.' + c[0])) + '</span>'); });
      h.push('</div>');
    }
    h.push('</div>');
    // 본문 — 주말 음영·월 선·오늘 선
    h.push('<div style="position:relative">');
    h.push('<div aria-hidden="true" style="position:absolute;left:' + leftW + 'px;top:0;width:' + timelineW + 'px;height:' + (vis.length * G_ROW) + 'px;pointer-events:none;overflow:hidden">');
    if (scale === 'day') bottom.forEach(function (k) { if (k.weekend) h.push('<div style="position:absolute;left:' + k.x + 'px;top:0;width:' + k.w + 'px;height:100%;background:' + th.weekend + '"></div>'); });
    if (scale === 'month' || scale === 'year') bottom.forEach(function (k) { h.push('<div style="position:absolute;left:' + k.x + 'px;top:0;width:1px;height:100%;background:' + T.divider + '"></div>'); });
    if (gNum(today) >= range.a && gNum(today) <= range.b) h.push('<div data-testid="gantt-today-line" style="position:absolute;left:' + ((gNum(today) - range.a) * dw + dw / 2 - 1) + 'px;top:0;width:2px;height:100%;background:' + th.today + ';opacity:0.8"></div>');
    h.push('</div>');
    vis.forEach(function (v, rowIdx) {
      var r = v.r, sel = SEL === r.id;
      var color = th.palette[r.branch % th.palette.length];
      var bs = r.barStart, be = r.barEnd, hasBar = !!bs && !!be;
      var x = hasBar ? (gNum(bs) - range.a) * dw : 0;
      var w = hasBar ? Math.max(dw, (gNum(be) - gNum(bs) + 1) * dw) : 0;
      var milestone = r.dated && r.hasEnd && !r.hasStart;
      var prog = r.progress || 0;
      var tint = sel ? 0.16 : rowIdx % 2 ? 0.03 : 0;
      var sideBg = solid(tint, T.surface);
      var tip = r.text + (hasBar ? ' · ' + bs + (be !== bs ? ' ~ ' + be : '') : '') + (r.assignees.length ? ' · @' + r.assignees.join(', @') : '') + (r.progress != null ? ' · ' + r.progress + '%' : '');
      var days = hasBar ? gNum(be) - gNum(bs) + 1 : 0;
      h.push('<div data-testid="gantt-row" data-gantt-id="' + gEsc(r.id) + '" data-g="row" style="display:flex;height:' + G_ROW + 'px;border-bottom:1px solid ' + T.divider + ';cursor:pointer;' + (tint ? 'background:' + gAlpha(th.accent, tint) + ';' : '') + 'position:relative">');
      h.push('<div style="position:sticky;left:0;z-index:2;display:flex;align-items:center;width:' + leftW + 'px;flex-shrink:0;background:' + sideBg + ';border-right:1px solid ' + T.border + ';box-shadow:inset 3px 0 0 ' + (r.dated || r.summary ? color : 'transparent') + '">');
      h.push('<span title="' + gEsc(r.text) + '" style="' + cell + 'width:' + leftW + 'px;display:flex;align-items:center;gap:3px;padding-left:' + (8 + v.depth * 14) + 'px;font-weight:' + (r.summary || r.depth === 0 ? 700 : 500) + ';color:' + (sel ? th.accent : (r.dated || r.summary ? T.text : T.muted)) + '">');
      if (gPrefs.showAll && r.hasChildren) h.push('<button type="button" data-g="fold" data-v="' + gEsc(r.id) + '" aria-label="' + (gFolded[r.id] ? '+' : '-') + '" style="border:none;background:transparent;color:' + T.muted + ';cursor:pointer;width:14px;padding:0;font-size:10px;flex-shrink:0">' + (gFolded[r.id] ? '▸' : '▾') + '</button>');
      else h.push('<span style="width:14px;flex-shrink:0"></span>');
      h.push('<span style="overflow:hidden;text-overflow:ellipsis">' + gEsc(r.text) + '</span></span>' + rz('task') + '</div>');
      h.push('<div style="position:relative;width:' + timelineW + 'px;flex-shrink:0">');
      if (hasBar) {
        if (r.summary) {
          h.push('<div data-testid="gantt-bar" title="' + gEsc(gT('summary') + ' · ' + bs + ' ~ ' + be) + '" style="position:absolute;left:' + x + 'px;top:11px;width:' + w + 'px;height:7px;background:' + th.summary + ';border-radius:2px;opacity:0.85">' +
            '<span style="position:absolute;left:0;top:6px;border-left:4px solid transparent;border-right:4px solid transparent;border-top:6px solid ' + th.summary + '"></span>' +
            '<span style="position:absolute;right:0;top:6px;border-left:4px solid transparent;border-right:4px solid transparent;border-top:6px solid ' + th.summary + '"></span></div>');
        } else if (milestone) {
          h.push('<div data-testid="gantt-bar" title="' + gEsc(gT('milestone') + ' · ' + tip) + '" style="position:absolute;left:' + (x + w / 2 - 8) + 'px;top:7px;width:16px;height:16px;transform:rotate(45deg);background:' + color + ';border-radius:3px;box-shadow:' + (sel ? '0 0 0 3px ' + gAlpha(color, 0.35) : '0 1px 3px ' + gAlpha(color, 0.5)) + '"></div>');
        } else {
          h.push('<div data-testid="gantt-bar" title="' + gEsc(tip) + '" style="position:absolute;left:' + x + 'px;top:6px;width:' + w + 'px;height:18px;border-radius:6px;box-sizing:border-box;background:linear-gradient(90deg,' + color + ' 0%,' + color + ' ' + prog + '%,' + gAlpha(color, 0.28) + ' ' + prog + '%,' + gAlpha(color, 0.28) + ' 100%);border:1px solid ' + color + ';box-shadow:' + (sel ? '0 0 0 2px ' + gAlpha(color, 0.35) : '0 1px 2px ' + gAlpha(color, 0.35)) + ';display:flex;align-items:center;overflow:hidden">' +
            (w >= 46 && r.progress != null ? '<span style="font-size:9.5px;font-weight:800;color:' + (prog >= 40 ? '#fff' : color) + ';padding-left:6px;pointer-events:none;' + (prog >= 40 ? 'text-shadow:0 1px 1px rgba(0,0,0,0.25)' : '') + '">' + prog + '%</span>' : '') + '</div>');
        }
        if (!r.summary) h.push('<span style="position:absolute;left:' + (x + Math.max(w, milestone ? 12 : 0) + 6) + 'px;top:8px;font-size:10.5px;color:' + T.muted + ';white-space:nowrap;pointer-events:none">' + gEsc(r.text + (!rightW && r.assignees.length ? ' · ' + r.assignees.map(function (a) { return '@' + a; }).join(' ') : '')) + '</span>');
      }
      h.push('</div>');
      if (rightW > 0) {
        h.push('<div style="position:sticky;right:0;z-index:2;display:flex;align-items:center;width:' + rightW + 'px;flex-shrink:0;background:' + sideBg + ';border-left:1px solid ' + T.border + ';box-shadow:-4px 0 8px rgba(0,0,0,0.04)">' + rz('detail'));
        G_COLS.forEach(function (c) {
          var k = c[0], val = '';
          if (k === 'assignee') val = r.assignees.join(', ');
          else if (k === 'start') val = gShort(r.summary ? r.barStart : r.start, year);
          else if (k === 'finish') val = gShort(r.summary ? r.barEnd : r.end, year);
          else if (k === 'duration') val = hasBar && (r.dated || r.summary) ? gT('durDays', { n: days }) : '';
          else val = r.progress != null ? r.progress + '%' : '';
          var done = k === 'complete' && prog === 100;
          h.push('<span data-gantt-col="' + k + '"' + (k === 'assignee' ? ' title="' + gEsc(r.assignees.join(', ')) + '"' : '') + ' style="' + cell + 'width:' + colW(c[1]) + 'px;text-align:' + (k === 'assignee' ? 'left' : 'center') + ';color:' + (done ? '#2B8A3E' : T.muted) + ';font-weight:' + (done ? 700 : 400) + '">' + gEsc(val) + '</span>');
        });
        h.push('</div>');
      }
      h.push('</div>');
    });
    h.push('</div></div></div>');
    return h.join('');
  }
  var G_STATUS = { done: ['#E3F5E8', '#1E7B3A'], late: ['#FDE7E5', '#B42318'], doing: ['#FFF1DE', '#B5560B'], todo: ['#E8F0FD', '#2558B5'], nodate: ['#EEEEEE', '#666666'] };
  function gTasksHtml(T, today, year) {
    var tasks = GD.tasks || [];
    var people = {}, none = 0;
    tasks.forEach(function (k) { if (!k.assignees.length) none++; k.assignees.forEach(function (a) { people[a.name] = (people[a.name] || 0) + 1; }); });
    var names = Object.keys(people).sort(function (a, b) { return a.localeCompare(b); });
    var sorted = tasks.slice().sort(function (a, b) { var as = a.start || a.end || '9999', bs = b.start || b.end || '9999'; return as < bs ? -1 : as > bs ? 1 : 0; });
    var pass = function (k) {
      if (gStatus !== 'all' && gTaskStatus(k, today) !== gStatus) return false;
      if (gWho === '*all*') return true;
      if (gWho === '*none*') return k.assignees.length === 0;
      return k.assignees.some(function (a) { return a.name === gWho; });
    };
    var shown = sorted.filter(pass);
    var groups = gGrouped
      ? names.map(function (n) { return { label: '@' + n, items: shown.filter(function (k) { return k.assignees.some(function (a) { return a.name === n; }); }) }; })
          .concat([{ label: gT('unassigned'), items: shown.filter(function (k) { return !k.assignees.length; }) }]).filter(function (g) { return g.items.length; })
      : [{ label: '', items: shown }];
    var chip = function (key, label, n) {
      var on = gWho === key;
      return '<button type="button" data-g="who" data-v="' + gEsc(key) + '" data-testid="task-filter" style="font-size:11.5px;padding:3px 9px;border-radius:12px;cursor:pointer;white-space:nowrap;font-family:inherit;border:1px solid ' + (on ? T.primaryBorder : T.border) + ';background:' + (on ? T.primarySoft : T.surface) + ';color:' + (on ? T.primary : T.text) + ';font-weight:' + (on ? 700 : 500) + '">' + gEsc(label) + ' <span style="color:' + T.muted + ';font-weight:500">' + n + '</span></button>';
    };
    var h = [];
    h.push('<div data-testid="task-list" style="flex:1;min-height:0;display:flex;flex-direction:column">');
    h.push('<div style="display:flex;align-items:center;gap:5px;padding:7px 10px;border-bottom:1px solid ' + T.divider + ';flex-wrap:wrap;flex-shrink:0">');
    h.push(chip('*all*', gT('all'), tasks.length));
    names.forEach(function (n) { h.push(chip(n, '@' + n, people[n])); });
    if (none) h.push(chip('*none*', gT('unassigned'), none));
    h.push('<span style="flex:1"></span><select data-g="status" data-testid="task-status" style="font-size:11.5px;padding:3px 6px;border-radius:6px;border:1px solid ' + T.border + ';background:' + T.surface + ';color:' + T.text + ';font-family:inherit">');
    h.push('<option value="all"' + (gStatus === 'all' ? ' selected' : '') + '>' + gEsc(gT('statusAll')) + '</option>');
    ['late', 'doing', 'todo', 'done', 'nodate'].forEach(function (st) { h.push('<option value="' + st + '"' + (gStatus === st ? ' selected' : '') + '>' + gEsc(gT('status.' + st)) + '</option>'); });
    h.push('</select><label style="display:flex;align-items:center;gap:4px;font-size:11.5px;cursor:pointer;color:' + T.text + '"><input type="checkbox" data-g="group"' + (gGrouped ? ' checked' : '') + '>' + gEsc(gT('groupByAssignee')) + '</label></div>');
    if (!tasks.length) { h.push('<div data-testid="task-empty" style="padding:18px;font-size:12.5px;color:' + T.muted + ';line-height:1.6">' + gEsc(gT('tasksEmpty')) + '</div></div>'); return h.join(''); }
    var head = 'position:sticky;top:0;background:' + T.surfaceAlt + ';z-index:1;text-align:left;font-weight:700;color:' + T.muted + ';font-size:11.5px;padding:7px 8px;border-bottom:1px solid ' + T.border + ';white-space:nowrap';
    var td = 'padding:6px 8px;font-size:12px;border-bottom:1px solid ' + T.divider + ';vertical-align:top';
    h.push('<div style="flex:1;min-height:0;overflow:auto"><table style="border-collapse:collapse;width:100%;min-width:640px"><thead><tr>');
    h.push('<th style="' + head + ';width:38%">' + gEsc(gT('task')) + '</th><th style="' + head + '">' + gEsc(gT('assignee')) + '</th><th style="' + head + '">' + gEsc(gT('start')) + '</th><th style="' + head + '">' + gEsc(gT('end')) + '</th><th style="' + head + ';width:110px">' + gEsc(gT('progress')) + '</th><th style="' + head + '">' + gEsc(gT('statusCol')) + '</th></tr></thead><tbody>');
    groups.forEach(function (g) {
      if (g.label) h.push('<tr><td colspan="6" style="' + td + ';background:' + T.surfaceAlt + ';font-weight:700;color:' + T.text + '">' + gEsc(g.label) + ' <span style="color:' + T.muted + ';font-weight:500">' + g.items.length + '</span></td></tr>');
      g.items.forEach(function (k) {
        var st = gTaskStatus(k, today), sel = SEL === k.id;
        h.push('<tr data-testid="task-row" data-task-id="' + gEsc(k.id) + '" data-g="row" data-gantt-id="' + gEsc(k.id) + '" style="cursor:pointer;' + (sel ? 'background:' + T.primarySoft : '') + '">');
        h.push('<td style="' + td + '"><div style="font-weight:600;color:' + (sel ? T.primary : T.text) + '">' + gEsc(k.text) + '</div>' + (k.path ? '<div style="font-size:10.5px;color:' + T.subtle + ';margin-top:1px">' + gEsc(k.path) + '</div>' : '') + '</td>');
        h.push('<td style="' + td + ';color:' + T.muted + '">' + gEsc(k.assignees.map(function (a) { return '@' + a.name; }).join(', ')) + '</td>');
        h.push('<td style="' + td + ';color:' + T.muted + ';white-space:nowrap">' + gEsc(gShort(k.start, year, true)) + '</td><td style="' + td + ';color:' + T.muted + ';white-space:nowrap">' + gEsc(gShort(k.end, year, true)) + '</td>');
        h.push('<td style="' + td + '">' + (k.progress != null ? '<div style="display:flex;align-items:center;gap:6px"><div style="flex:1;height:6px;border-radius:3px;background:' + T.divider + ';overflow:hidden"><div style="width:' + k.progress + '%;height:100%;background:#E0782A"></div></div><span style="font-size:11px;color:' + T.muted + ';width:32px;text-align:right">' + k.progress + '%</span></div>' : '') + '</td>');
        h.push('<td style="' + td + '"><span data-testid="task-status-badge" style="font-size:10.5px;font-weight:700;padding:2px 7px;border-radius:9px;background:' + G_STATUS[st][0] + ';color:' + G_STATUS[st][1] + ';white-space:nowrap">' + gEsc(gT('status.' + st)) + '</span></td></tr>');
      });
    });
    if (!shown.length) h.push('<tr><td colspan="6" style="' + td + ';color:' + T.muted + ';padding:16px">' + gEsc(gT('noMatch')) + '</td></tr>');
    h.push('</tbody></table></div></div>');
    return h.join('');
  }
  // 맵에서 선택이 바뀌면 간트 줄 강조도 따라간다 (render() 끝에서 부른다 — 함수 선언 호이스팅)
  function syncGanttSel() { if (ganttOn()) renderGantt(); }
  function gDockH() {
    var max = Math.max(160, Math.round(window.innerHeight * (isCompact() ? 0.5 : 0.75)));
    var v = 300; try { v = parseInt(localStorage.getItem(G_H) || '', 10) || (isCompact() ? 240 : 300); } catch (e) {}
    return Math.max(140, Math.min(max, v));
  }
  function setGantt(on) {
    if (!GBox) return;
    document.body.classList.toggle('mm-gantt-on', on);
    GBox.hidden = !on;
    if (GBtn) { GBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); GBtn.classList.toggle('active', on); }
    try { localStorage.setItem(G_ON, on ? '1' : '0'); } catch (e) {}
    if (on) { GBox.style.height = gDockH() + 'px'; gScrollPending = true; renderGantt(); }
    if (minimapOn()) syncMinimap();
  }
  if (GBox) {
    if (GBtn) GBtn.addEventListener('click', function () { setGantt(!ganttOn()); });
    GBox.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-g]') : null;
      if (!t) return;
      var g = t.getAttribute('data-g'), v = t.getAttribute('data-v');
      if (g === 'view') { gView = v; gScrollPending = v === 'gantt'; renderGantt(); }
      else if (g === 'scale') { gSetPref({ scale: v }); gScrollPending = true; renderGantt(); }
      else if (g === 'zoom') { gSetPref({ zoom: Math.max(0, Math.min(G_ZOOMS.length - 1, gPrefs.zoom + (+v))) }); gScrollPending = true; renderGantt(); }
      else if (g === 'today') gScrollToDay(gToday());
      else if (g === 'details') { gSetPref({ details: !gPrefs.details }); renderGantt(); }
      else if (g === 'close') setGantt(false);
      else if (g === 'fold') { e.stopPropagation(); if (gFolded[v]) delete gFolded[v]; else gFolded[v] = 1; renderGantt(); }
      else if (g === 'who') { gWho = v; renderGantt(); }
      else if (g === 'row') { var id = t.getAttribute('data-gantt-id'); if (id) focusNodeFromOutline(id); }
    });
    GBox.addEventListener('change', function (e) {
      var g = e.target.getAttribute && e.target.getAttribute('data-g');
      if (g === 'showAll') { gSetPref({ showAll: !!e.target.checked }); renderGantt(); }
      else if (g === 'theme') { gSetPref({ theme: e.target.value }); renderGantt(); }
      else if (g === 'status') { gStatus = e.target.value; renderGantt(); }
      else if (g === 'group') { gGrouped = !!e.target.checked; renderGantt(); }
    });
    // 칸 폭 조절 — [작업명] 오른쪽 경계, [개요] 왼쪽 경계 (앱과 같다)
    var gSize = null;
    GBox.addEventListener('pointerdown', function (e) {
      var t = e.target.closest ? e.target.closest('[data-g="resize"]') : null;
      if (!t) return;
      e.preventDefault(); e.stopPropagation();
      var which = t.getAttribute('data-v');
      gSize = { which: which, x0: e.clientX, w0: which === 'task' ? gPrefs.taskW : gPrefs.detailW };
    });
    window.addEventListener('pointermove', function (e) {
      if (!gSize) return;
      var dx = e.clientX - gSize.x0;
      if (gSize.which === 'task') gSetPref({ taskW: Math.max(140, Math.min(700, Math.round(gSize.w0 + dx))) });
      else gSetPref({ detailW: Math.max(220, Math.min(800, Math.round(gSize.w0 - dx))) });
      renderGantt();
    });
    window.addEventListener('pointerup', function () { gSize = null; });
    // 위 경계를 끌어 높이 조절
    var gGrip = GBox.querySelector('.g-grip'), gDrag = null;
    gGrip.addEventListener('pointerdown', function (e) {
      e.preventDefault(); gDrag = { y: e.clientY, h: GBox.getBoundingClientRect().height };
      gGrip.setPointerCapture(e.pointerId);
    });
    gGrip.addEventListener('pointermove', function (e) {
      if (!gDrag) return;
      var max = Math.max(160, Math.round(window.innerHeight * 0.75));
      var nh = Math.max(140, Math.min(max, Math.round(gDrag.h - (e.clientY - gDrag.y))));
      GBox.style.height = nh + 'px';
    });
    gGrip.addEventListener('pointerup', function () {
      if (!gDrag) return; gDrag = null;
      try { localStorage.setItem(G_H, String(Math.round(GBox.getBoundingClientRect().height))); } catch (e) {}
      renderGantt(); if (minimapOn()) syncMinimap();
    });
    window.addEventListener('resize', function () { if (ganttOn()) renderGantt(); });
    try { if (localStorage.getItem(G_ON) === '1') setGantt(true); } catch (e) {}
  }

  // 단축키 — 앱과 같다: Alt+H 미니맵 · Alt+F 선택 노드 보기 · H Pan 모드 (글 입력 중에는 쓰지 않는다)
  document.addEventListener('keydown', function (e) {
    var t = e.target, tag = t && t.tagName ? t.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || (t && t.isContentEditable)) return;
    if (mmHelpOpen()) return;
    var isH = e.code === 'KeyH' || e.key === 'h' || e.key === 'H';
    var isF = e.code === 'KeyF' || e.key === 'f' || e.key === 'F';
    if (e.altKey && !e.ctrlKey && !e.metaKey && isH) { e.preventDefault(); setMinimap(!minimapOn()); }
    else if (e.altKey && !e.ctrlKey && !e.metaKey && isF) { e.preventDefault(); centerBtn.click(); }
    else if (!e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && isH && !e.repeat) { panBtn.click(); }
  });
  // 앱 글꼴(Pretendard)이 늦게 도착하면 다시 그린다 — 처음 그림은 대체 글꼴로 잰 폭이다
  if (document.fonts && document.fonts.ready) {
    var fontRedraw = function () { render(); };
    document.fonts.ready.then(fontRedraw);
    if (document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', fontRedraw);
  }
  render();
  // 첫 화면은 에디터와 같은 규칙(100% · 트리는 중심 주제 위쪽) — 전체 맞추기는 ⛶
  //
  // ★ **크기가 정해진 뒤에도 다시 맞춘다** (2026-10-05, dev 공개 화면에서 발견 — 맵이 왼쪽
  //   위 모서리에 붙어 열렸다). home() 은 그 순간의 화면 크기로 가운데를 잡는데, 뒤에서 처음
  //   열린 탭은 크기 0 으로 시작하고(가운데 = 0,0), 공개 화면은 잠김 띠를 잰 뒤 iframe 높이를
  //   줄인다. 그래서 **사용자가 화면을 움직이기 전까지는** 크기가 바뀔 때마다 첫 화면을 다시
  //   잡는다. 한 번이라도 움직였으면(view 가 첫 화면과 다르면) 더는 손대지 않는다.
  var homeView = null;
  function homeNow() { home(); homeView = { x: view.x, y: view.y, k: view.k }; }
  function rehomeIfUntouched() {
    if (!homeView) return;
    if (view.x !== homeView.x || view.y !== homeView.y || view.k !== homeView.k) { homeView = null; return; }
    var rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    homeNow();
  }
  homeNow();
  if (window.ResizeObserver) new ResizeObserver(rehomeIfUntouched).observe(svg);
  else window.addEventListener('resize', rehomeIfUntouched);
  // 숨은 탭은 그리기를 멈춰 ResizeObserver 가 앞으로 나올 때까지 오지 않는다 — 나오는 순간 맞춘다
  document.addEventListener('visibilitychange', rehomeIfUntouched);
  var savedMini = null;
  try { savedMini = localStorage.getItem(MM_KEY); } catch (e) {}
  if (savedMini === '1') setMinimap(true);
  syncViewToggle();
})();
`;

const VIEWER_CSS = `
  * { margin: 0; padding: 0; box-sizing: border-box; }
  /* 그림 노드 내용 접기 (−) — 그 자리에 마우스를 올려야 보인다 (2026-10-28) */
  .mm-mf-open .mm-mf-ic { opacity: 0; transition: opacity .12s; }
  .mm-mf-open:hover .mm-mf-ic { opacity: 1; }
  html, body { width: 100%; height: 100%; overflow: hidden; }
  body {
    font-family: 'Pretendard Variable', Pretendard, 'Malgun Gothic',
      -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    background: #F5EFE4; color: #3F3428;
    display: flex; flex-direction: column;
  }
  header {
    height: 46px; flex-shrink: 0; display: flex; align-items: center; gap: 10px;
    padding: 0 14px; background: #FFFDF8; border-bottom: 1px solid #E4D9C3;
  }
  /* 좁아지면 제목이 세로로 찌그러지던 것(2026-10-05 보고) — 한 줄 + 말줄임, 단추는 줄지 않는다 */
  header h1 {
    font-size: 14px; font-weight: 700;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 0 1 auto;
  }
  header .meta {
    font-size: 11px; color: #8B7D68;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 0 1 auto;
  }
  header button, #mm-search-wrap { flex-shrink: 0; }
  /* 보기 단추 묶음 — 데스크톱에서는 상자가 없는 것처럼(contents) 예전 줄 그대로 */
  #mm-tools { display: contents; }
  #mm-search-toggle { display: none; }
  header .spacer { flex: 1; }
  header button {
    padding: 5px 11px; border: 1px solid #D8CBB2; border-radius: 6px;
    background: #FFF; color: #3F3428; font-size: 11.5px; font-weight: 600;
    cursor: pointer;
  }
  header button:hover { background: #F3ECDD; }
  #mm-main { flex: 1; min-height: 0; display: flex; }
  #mm-svg {
    flex: 1; min-width: 0; height: 100%; cursor: default; touch-action: none;
    background: #FFFFFF radial-gradient(circle, rgba(0,0,0,0.12) 1px, transparent 1px) 0 0 / 24px 24px;
  }
  body.mm-panmode #mm-svg { cursor: grab; }
  /* 아웃라인 페인 — 기본 숨김. 분할(mm-outline-split) 또는 전체
     (mm-outline-full) 모드에서만 표시. 읽기 전용 네비게이션 리스트. */
  #mm-outline {
    display: none; overflow: auto; flex-shrink: 0;
    background: #FFFDF8; border-right: 1px solid #E4D9C3;
    padding: 8px 6px 20px;
  }
  body.mm-outline-split #mm-outline { display: block; width: 40%; min-width: 240px; max-width: 620px; }
  body.mm-outline-full  #mm-outline { display: block; width: 100%; border-right: none; }
  body.mm-outline-full  #mm-svg { display: none; }
  body.mm-outline-full  #mm-zoombar { display: none; }
  /* 미니맵 (2026-09-30) — 에디터와 같은 자리(우하단). 맵 전체 + 화면 사각형 */
  #mm-minimap {
    display: none; position: fixed; right: 14px; bottom: 60px; width: 220px; height: 150px;
    background: rgba(255,251,245,0.96); border: 1px solid #E4D9C3; border-radius: 10px;
    box-shadow: 0 8px 24px rgba(0,0,0,0.14); z-index: 40; overflow: hidden;
  }
  body.mm-minimap-on #mm-minimap { display: block; }
  body.mm-outline-full #mm-minimap { display: none; }
  #mm-minimap svg { width: 100%; height: 100%; display: block; cursor: crosshair; }
  #mm-minimap-nodes rect { fill: #B8A98A; }
  #mm-minimap-nodes rect.root { fill: #D97706; }
  #mm-minimap-view { fill: rgba(217,119,6,0.12); stroke: #D97706; stroke-width: 1.5; }
  body.mm-dark #mm-minimap { background: rgba(30,26,22,0.95); border-color: #4A4038; }
  body.mm-dark #mm-minimap-nodes rect { fill: #6B6157; }
  header button.icon.on { background: #FDE7C6; border-color: #D97706; }
  .mm-ol-row {
    display: flex; align-items: flex-start; gap: 4px; padding: 4px 6px;
    border-radius: 6px; cursor: pointer; font-size: 13px; line-height: 1.4;
    color: #3F3428;
  }
  .mm-ol-row:hover { background: #F3ECDD; }
  .mm-ol-row.on { background: #FDF0D5; }
  .mm-ol-row.sel { background: #FDF0D5; box-shadow: inset 3px 0 0 #D97706; }
  .mm-ol-row.root { font-weight: 700; }
  .mm-ol-caret {
    width: 15px; flex-shrink: 0; color: #958A78; text-align: center;
    user-select: none;
  }
  .mm-ol-dot { color: #B8A888; flex-shrink: 0; }
  .mm-ol-txt { flex: 1; min-width: 0; word-break: break-word; overflow-wrap: anywhere; }
  .mm-ol-line { white-space: pre-wrap; }
  /* 행 안의 코드·표 — 에디터 아웃라인과 같은 컴팩트 크기 */
  .mm-ol-check {
    display: inline-flex; align-items: center; justify-content: center;
    width: 13px; height: 13px; border-radius: 3px; margin-right: 5px;
    border: 1.5px solid #8B94A3; color: #FFF; font-size: 9px; font-weight: 800;
    line-height: 1; vertical-align: text-bottom; box-sizing: border-box;
  }
  .mm-ol-check.on { background: #22A06B; border-color: #22A06B; }
  .mm-ol-table { position: relative; padding-top: 15px; margin: 3px 0; }
  .mm-ol-table .mm-copy {
    position: absolute; top: 0; right: 0; z-index: 1; border: none; background: transparent;
    padding: 0 3px; font-size: 0.78em; font-weight: 700; color: #475569; line-height: 1.4;
  }
  .mm-ol-scroll { overflow-x: auto; max-width: 100%; }
  .mm-ol-table .mm-table { width: auto; margin: 0; font-size: 0.92em; }
  .mm-ol-table .mm-table th, .mm-ol-table .mm-table td { padding: 1px 6px; border-color: currentColor; }
  .mm-ol-table .mm-table th { background: transparent; }
  .mm-ol-code { margin: 3px 0; border-color: #D8DDE4; border-radius: 5px; background: #ECEFF3; }
  .mm-ol-code .mm-code-head {
    padding: 1px 7px; background: transparent; border-bottom: 1px solid #D8DDE4;
    font-family: ui-monospace, 'Cascadia Mono', 'Consolas', 'D2Coding', monospace;
    font-size: 0.82em; font-weight: 400; color: #64748B; text-transform: none; letter-spacing: 0;
  }
  .mm-ol-code .mm-copy { border: none; background: transparent; color: #475569; font-weight: 600; font-size: inherit; padding: 0; }
  .mm-ol-code pre {
    padding: 3px 7px; background: transparent; color: #334155; font-size: 0.92em; line-height: 1.45;
    font-family: ui-monospace, 'Cascadia Mono', 'Consolas', 'D2Coding', monospace;
  }
  body.mm-dark .mm-ol-table .mm-table td, body.mm-dark .mm-ol-table .mm-table th { color: #D8D4CC; }
  .mm-ol-badge {
    flex-shrink: 0; font-size: 9px; font-weight: 800; color: #FFF;
    border-radius: 3.5px; padding: 1px 4px; margin-left: 3px;
    font-family: Arial, sans-serif;
  }
  body.mm-dark #mm-outline { background: #1F2229; border-color: #33363E; }
  body.mm-dark .mm-ol-row { color: #D8D4CC; }
  body.mm-dark .mm-ol-row:hover { background: #262A31; }
  body.mm-dark .mm-ol-row.on { background: #3B2A0A; }
  body.mm-dark .mm-ol-row.sel { background: #3B2A0A; }
  body.mm-dark .mm-ol-caret, body.mm-dark .mm-ol-dot { color: #6B6E78; }
  header button.icon {
    width: 30px; height: 28px; padding: 0; font-size: 15px; line-height: 1;
    display: inline-flex; align-items: center; justify-content: center;
  }
  header button.active { background: #F0E2C4; border-color: #D8B25E; color: #8A5A00; }
  #mm-search-wrap { position: relative; display: inline-flex; align-items: center; }
  #mm-search-ic {
    position: absolute; left: 8px; color: #8B7D68; pointer-events: none;
  }
  #mm-search {
    width: 190px; height: 27px; padding: 0 8px 0 27px; font-size: 12.5px;
    border: 1px solid #D8CBB2; border-radius: 7px; background: #FFFDF8;
    color: #3F3428; outline: none; font-family: inherit;
  }
  #mm-search:focus { border-color: #D8B25E; }
  /* 결과 드롭다운 — 에디터 검색 패널과 동일한 목록 형식 */
  #mm-search-results {
    display: none; position: absolute; top: 31px; left: 0; z-index: 60;
    width: 320px; max-height: 55vh; overflow: auto;
    background: #FFFDF8; border: 1px solid #D8CBB2; border-radius: 10px;
    box-shadow: 0 8px 24px rgba(80, 60, 20, 0.15); padding: 8px;
  }
  #mm-search-results .cnt {
    font-size: 11px; color: #958A78; margin: 2px 2px 6px; font-weight: 600;
    letter-spacing: 0.4px; text-transform: uppercase;
  }
  #mm-search-results .hit {
    padding: 8px 10px; border-radius: 7px; margin-bottom: 4px; cursor: pointer;
    border: 1px solid transparent;
  }
  #mm-search-results .hit:hover { background: #F3ECDD; }
  #mm-search-results .hit.on { background: #FDF0D5; border-color: #D8B25E; }
  #mm-search-results .hit .ttl {
    font-size: 13px; font-weight: 500; color: #3F3428; margin-bottom: 2px;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  #mm-search-results .hit .ttl mark {
    background: #D9770644; border-radius: 2px; padding: 0 2px; color: inherit;
  }
  #mm-search-results .hit .sub { font-size: 11px; color: #958A78; }
  #mm-search-results .hit .sub b { color: #6B6358; }
  /* 일치 위치 배지 — 제목 앞 색 칩 (라이트/다크 공통 고정색, 에디터 동일) */
  #mm-search-results .kb {
    display: inline-block; font-size: 9.5px; font-weight: 700;
    line-height: 14px; padding: 0 5px; border-radius: 4px;
    margin-right: 4px; vertical-align: text-bottom; letter-spacing: 0.3px;
  }
  #mm-search-results .kb-node { background: #3B82F6; color: #fff; }
  #mm-search-results .kb-tag  { background: #F59E0B; color: #1F1B16; }
  #mm-search-results .kb-note { background: #10B981; color: #fff; }
  #mm-search-results .kb-link { background: #8B5CF6; color: #fff; }
  body.mm-dark #mm-search {
    background: #262A31; color: #D8D4CC; border-color: #3A3E47;
  }
  body.mm-dark #mm-search-results {
    background: #20242B; border-color: #3A3E47;
  }
  body.mm-dark #mm-search-results .hit:hover { background: #262A31; }
  body.mm-dark #mm-search-results .hit.on { background: #3B2A0A; border-color: #8A6A24; }
  body.mm-dark #mm-search-results .hit .ttl { color: #D8D4CC; }
  body.mm-dark #mm-search-results .hit .sub { color: #8A8DA0; }
  /* 맵 전체 첨부·링크·MD 목록 (2026-11-08) — 머리말 아래 오른쪽 패널 */
  #mm-lists {
    display: none; position: fixed; top: 52px; right: 12px; z-index: 70;
    width: 380px; max-width: calc(100vw - 24px); max-height: min(70vh, calc(100vh - 70px));
    flex-direction: column; background: #FFFDF8; border: 1px solid #D8CBB2; border-radius: 10px;
    box-shadow: 0 8px 24px rgba(80, 60, 20, 0.18); color: #3F3428;
  }
  body.mm-lists-open #mm-lists { display: flex; }
  #mm-lists .mm-lists-head { display: flex; align-items: center; gap: 4px; padding: 8px 8px 6px; border-bottom: 1px solid #EDE3D0; }
  #mm-lists .mm-lists-tabs { display: flex; gap: 4px; flex: 1; min-width: 0; flex-wrap: wrap; }
  #mm-lists .mm-lists-tabs button {
    border: 1px solid #E2D6BF; background: #F6F0E4; color: #6B6358; border-radius: 7px;
    padding: 4px 9px; font-size: 12px; font-weight: 700; cursor: pointer; font-family: inherit;
  }
  #mm-lists .mm-lists-tabs button.on { background: #FDF0D5; border-color: #D8B25E; color: #8A5A00; }
  #mm-lists-close { border: none; background: none; font-size: 14px; cursor: pointer; color: #958A78; padding: 4px 6px; }
  #mm-lists-body { overflow: auto; padding: 6px; flex: 1; min-height: 60px; }
  #mm-lists .mm-li { display: flex; align-items: flex-start; gap: 6px; padding: 7px 8px; border-radius: 7px; cursor: pointer; border: 1px solid transparent; }
  #mm-lists .mm-li:hover { background: #F3ECDD; }
  #mm-lists .mm-li .ic { flex-shrink: 0; width: 18px; text-align: center; }
  #mm-lists .mm-li .tx { flex: 1; min-width: 0; }
  #mm-lists .mm-li .nm { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  #mm-lists .mm-li .nm.missing { color: #A8A090; }
  #mm-lists .mm-li .sub { font-size: 11px; color: #958A78; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 1px; }
  #mm-lists .mm-li .go {
    flex-shrink: 0; border: 1px solid #E2D6BF; background: #FFFDF8; color: #6B6358; border-radius: 6px;
    font-size: 11px; padding: 2px 6px; cursor: pointer; font-family: inherit;
  }
  #mm-lists .mm-li .go:hover { border-color: #D8B25E; color: #8A5A00; }
  #mm-lists .mm-empty { font-size: 12.5px; color: #958A78; padding: 14px 8px; text-align: center; }
  body.mm-dark #mm-lists { background: #20242B; border-color: #3A3E47; color: #D8D4CC; }
  body.mm-dark #mm-lists .mm-lists-head { border-color: #3A3E47; }
  body.mm-dark #mm-lists .mm-lists-tabs button { background: #262A31; border-color: #3A3E47; color: #A8ACB8; }
  body.mm-dark #mm-lists .mm-lists-tabs button.on { background: #3B2A0A; border-color: #8A6A24; color: #F0C870; }
  body.mm-dark #mm-lists .mm-li:hover { background: #262A31; }
  body.mm-dark #mm-lists .mm-li .go { background: #20242B; border-color: #3A3E47; color: #A8ACB8; }
  @media (max-width: 640px) { #mm-lists { top: 96px; left: 8px; right: 8px; width: auto; max-width: none; } }
  /* 커스텀 툴팁 — 커서가 설명을 가리지 않게 요소 "위쪽"에 표시 */
  #mm-tip {
    position: fixed; z-index: 99999; pointer-events: none; display: none;
    background: rgba(32,30,26,0.95); color: #FFF; font-size: 11px;
    line-height: 1.45; padding: 4px 8px; border-radius: 5px;
    max-width: 280px; white-space: pre-line; box-shadow: 0 2px 8px rgba(0,0,0,0.25);
  }
  /* ── 다크 모드 ── */
  body.mm-dark { background: #17191E; color: #D8D4CC; }
  body.mm-dark header { background: #1F2229; border-color: #33363E; }
  body.mm-dark header h1, body.mm-dark header .meta { color: #E8E4DC; }
  body.mm-dark header button {
    background: #262A31; color: #D8D4CC; border-color: #3A3E47;
  }
  body.mm-dark header button:hover { background: #2E333C; }
  body.mm-dark header button.active { background: #4A3B18; border-color: #8A6A24; color: #F0C86A; }
  body.mm-dark #mm-svg {
    background: #17191E radial-gradient(circle, #2A2D3466 1px, transparent 1px) 0 0 / 24px 24px;
  }
  body.mm-dark #mm-note {
    background: #20242B; color: #D8D4CC; border-color: #3A3E47;
  }
  body.mm-dark footer { background: #1F2229; color: #8A8DA0; border-color: #33363E; }
  .mm-toggle:hover circle { filter: brightness(0.93); }
  /* 우하단 줌 바 — 에디터 하단 상태바의 축소/100%/확대와 동일 */
  #mm-zoombar {
    position: fixed; right: 12px; bottom: 34px; z-index: 40;
    display: flex; align-items: center; gap: 3px;
    background: #FFFDF8; border: 1px solid #D8CBB2; border-radius: 8px;
    padding: 3px 4px; box-shadow: 0 2px 8px rgba(80, 60, 20, 0.12);
  }
  #mm-zoombar button {
    border: 1px solid #E4D9C3; background: #FFF; color: #3F3428;
    border-radius: 5px; cursor: pointer; font-size: 12px; height: 22px;
    min-width: 24px; padding: 0 5px;
  }
  #mm-zoombar button:hover { background: #F3ECDD; }
  #mm-zoom-pct { min-width: 46px; font-weight: 700; }
  #mm-zoom-input {
    width: 52px; padding: 4px 6px; border: 1px solid #D97706;
    border-radius: 6px; font-size: 12px; font-weight: 700;
    text-align: center; outline: none; background: #FFFDF8; color: #4A3B28;
  }
  body.mm-dark #mm-zoom-input { background: #14171D; color: #E7E3DA; }
  #mm-zoom-100 { display: inline-flex; align-items: center; justify-content: center; }
  body.mm-dark #mm-zoombar { background: #1F2229; border-color: #3A3E47; }
  body.mm-dark #mm-zoombar button {
    background: #262A31; color: #D8D4CC; border-color: #3A3E47;
  }
  body.mm-dark #mm-zoombar button:hover { background: #2E333C; }
  /* 다크 모드 — 노트 패널 내부(블록·표·코드·글자)까지 다크 (에디터 파리티) */
  body.mm-dark #mm-note h2, body.mm-dark #mm-note .mm-sec { color: #E8E4DC; }
  body.mm-dark #mm-note .mm-note-block { color: #D8D4CC; }
  body.mm-dark #mm-note .mm-table th {
    background: #262A31; color: #E8E4DC; border-color: #3A3E47;
  }
  body.mm-dark #mm-note .mm-table td { border-color: #3A3E47; color: #D8D4CC; }
  body.mm-dark #mm-note .mm-code { border-color: #3A3E47; }
  body.mm-dark #mm-note .mm-code-head {
    background: #262A31; color: #A8ABB8; border-color: #3A3E47;
  }
  body.mm-dark #mm-note .mm-code pre { background: #14171D; color: #D8D4CC; }
  body.mm-dark #mm-note .mm-copy {
    background: #262A31; color: #D8D4CC; border-color: #3A3E47;
  }
  body.mm-dark #mm-note a { color: #FBBF24; }
  body.mm-dark #mm-note-close { color: #A8ABB8; }
  /* 펼쳐진 노드의 접기(−) 토글 — 노드/토글에 호버할 때만 표시 (에디터 동일) */
  .mm-toggle-open { opacity: 0; transition: opacity 0.12s; }
  .mm-node:hover .mm-toggle-open, .mm-toggle-open:hover { opacity: 1; }
  /* 노트 뷰어 창 크기.
     [서버 연결 예정] 시스템 기본 크기는 관리자 설정(system_settings),
     사용자별 크기는 users.ui_preferences_json.noteViewer 로 이관 —
     docs/02-domain/db-schema.md §향후 관리 테이블, 32-settings.md 참조. */
  #mm-note {
    display: none; position: fixed; right: 14px; top: 60px; width: 280px;
    max-height: 60vh; overflow: auto; background: #FFFDF8;
    border: 1px solid #D8CBB2; border-radius: 10px; padding: 12px 14px;
    box-shadow: 0 8px 24px rgba(80, 60, 20, 0.15); font-size: 12px;
    /* 우하단 모서리 드래그로 크기 조절, 제목줄 드래그로 이동 */
    resize: both; min-width: 220px; min-height: 120px;
  }
  #mm-note h2 {
    font-size: 12.5px; margin-bottom: 8px; padding-right: 20px;
    cursor: move; user-select: none;
  }
  #mm-note-close {
    position: absolute; top: 8px; right: 10px; border: none; background: none;
    font-size: 14px; cursor: pointer; color: #8B7D68;
  }
  /* 마커 옆 링크/첨부/미디어 선택 팝업 — 에디터 ChooserPopover 파리티 */
  #mm-chooser {
    position: fixed; z-index: 60; width: 260px; max-height: 300px;
    overflow: auto; background: #FFFDF8; border: 1px solid #D8CBB2;
    border-radius: 6px; padding: 4px; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.2);
  }
  .mm-chooser-item {
    display: block; width: 100%; text-align: left; padding: 5px 8px;
    border: none; background: transparent; border-radius: 4px;
    font-size: 11.5px; font-family: inherit; color: #1F1B16; cursor: pointer;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  /* 호버 항목 강조 — 배경 + 왼쪽 바 + 굵게 + ↗ (에디터와 동일) */
  .mm-chooser-item:not(.off):hover {
    background: #FEF3C7; box-shadow: inset 3px 0 0 #D97706;
    color: #B45309; font-weight: 700;
  }
  .mm-chooser-item:not(.off):hover::after { content: ' ↗'; }
  .mm-chooser-item.off { color: #A89B85; cursor: default; }
  body.mm-dark #mm-chooser { background: #20242B; border-color: #3A3E47; }
  body.mm-dark .mm-chooser-item { color: #D8D4CC; }
  body.mm-dark .mm-chooser-item:not(.off):hover {
    background: #3B2A0A; box-shadow: inset 3px 0 0 #F59E0B; color: #FBBF24;
  }
  body.mm-dark .mm-chooser-item.off { color: #6B6E78; }
  /* 문단·코드 글자 크기 10 통일. 문단은 입력한 줄 그대로(pre) 표시하고
     창 폭보다 길면 블록에 가로 스크롤바가 나타난다. */
  .mm-note-block {
    margin-bottom: 6px; line-height: 1.5; font-size: inherit;
    white-space: pre; overflow-x: auto;
  }
  .mm-note-block a { color: #1D4ED8; text-decoration: none; word-break: break-all; }
  .mm-note-block a:hover { text-decoration: underline; }
  /* 체크리스트 글리프 — 누르기 쉬우라고 좌우 여백째 클릭 판정.
     ⚠️ 위아래 padding 은 주면 안 된다 — .mm-note-block 이
     overflow-x:auto 라 세로가 한 줄보다 커지는 순간 **줄마다 세로
     스크롤바**가 생긴다 (2026-08-09 보고: "체크 오른쪽 상하 화살표").
     inline-block 의 높이는 이미 줄높이(1.5)라 세로 판정은 충분하다. */
  .mm-note-check {
    display: inline-block; padding: 0 5px; margin: 0 -5px;
    user-select: none;
  }
  .mm-note-check[data-viewer-note-check="1"] { color: #22A06B; }
  .mm-sec {
    font-size: 10px; font-weight: 700; color: #8B7D68; letter-spacing: 0.5px;
    margin: 10px 0 5px; padding-top: 8px; border-top: 1px solid #EFE7D6;
  }
  .mm-sec:first-child { margin-top: 0; padding-top: 0; border-top: none; }
  .mm-tagrow { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 4px; }
  .mm-table {
    border-collapse: collapse; width: 100%; margin-bottom: 8px; font-size: 0.93em;
  }
  .mm-table th, .mm-table td {
    border: 1px solid #DDD0BA; padding: 4px 7px; text-align: left;
  }
  .mm-table th { background: #F3ECDD; font-weight: 700; }
  .mm-code { margin-bottom: 8px; border: 1px solid #DDD0BA; border-radius: 6px; overflow: hidden; }
  .mm-code-head {
    display: flex; align-items: center; justify-content: space-between;
    padding: 3px 8px; background: #EFE7D6; font-size: 10px; font-weight: 700;
    color: #6E5F49; letter-spacing: 0.4px; text-transform: uppercase;
  }
  .mm-copy {
    border: 1px solid #D8CBB2; border-radius: 4px; background: #FFF;
    font-size: 10px; padding: 1px 7px; cursor: pointer; color: #3F3428;
    font-weight: 600; text-transform: none;
  }
  .mm-copy:hover { background: #F3ECDD; }
  .mm-code pre {
    margin: 0; padding: 7px 9px; font-size: 0.87em; line-height: 1.5;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    white-space: pre; overflow-x: auto; background: #FBF7EE;
  }
  .mm-chip {
    font-size: 10px; font-weight: 600; padding: 2px 7px; border-radius: 4px;
    background: #C2410C1A; color: #C2410C; border: 1px solid #C2410C44;
  }
  .mm-note-code_block {
    font-family: ui-monospace, monospace; background: #F3ECDD;
    border-radius: 5px; padding: 6px 8px; font-size: 11px;
  }
  .mm-note-warning { color: #B45309; }
  .mm-note-tip { color: #15803D; }
  /* 리치 문단(웹 기사 붙여넣기) — 사진+서식 표시 */
  .mm-note-rich { white-space: normal; font-size: inherit; line-height: 1.6; }
  .mm-note-rich img {
    max-width: 100%; height: auto; border-radius: 4px;
    display: block; margin: 4px 0;
  }
  .mm-note-rich p, .mm-note-rich div { margin: 0 0 6px; }
  .mm-note-rich table { border-collapse: collapse; max-width: 100%; }
  .mm-note-rich td, .mm-note-rich th { border: 1px solid #E4D9C3; padding: 3px 6px; }
  .mm-note-rich pre { overflow-x: auto; background: #F3ECDD; padding: 6px 8px; border-radius: 4px; }
  .mm-note-rich h1, .mm-note-rich h2, .mm-note-rich h3,
  .mm-note-rich h4 { font-size: 1.1em; margin: 8px 0 4px; }
  footer {
    height: 26px; flex-shrink: 0; display: flex; align-items: center;
    padding: 0 14px; gap: 8px; background: #FFFDF8;
    border-top: 1px solid #E4D9C3; font-size: 10.5px; color: #8B7D68;
  }
  /* ════ 휴대폰 · 손가락 (2026-10-05) ════════════════════════════════════════════
     데스크톱(마우스)에는 하나도 걸리지 않는다. 조건은 VIEWER_JS 의 COMPACT_MQ 와 같다. */
  html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
  html, body { overscroll-behavior: none; }
  @supports (height: 100dvh) { body { height: 100dvh; } }
  /* 브라우저 자체 확대·스크롤이 맵 손짓과 다투지 않게 — 스크롤하는 곳만 그 방향을 허락 */
  header, footer, #mm-zoombar, #mm-minimap { touch-action: none; }
  #mm-tools { touch-action: pan-x; }
  #mm-note, #mm-outline, #mm-search-results, #mm-chooser { touch-action: pan-x pan-y; }
  #mm-svg { -webkit-tap-highlight-color: transparent; }
  /* 손가락이면 누르는 자리 ≥ 40px */
  @media (pointer: coarse) {
    header button.icon { width: 40px; height: 40px; font-size: 17px; }
    #mm-zoombar { gap: 4px; padding: 4px; }
    #mm-zoombar button { height: 40px; min-width: 40px; font-size: 15px; }
    #mm-zoom-pct { min-width: 56px; }
    #mm-zoom-input { height: 40px; font-size: 16px; }
    #mm-note-close {
      top: 2px; right: 2px; width: 40px; height: 40px; font-size: 17px;
      display: inline-flex; align-items: center; justify-content: center;
    }
    #mm-note h2 { padding-right: 40px; min-height: 30px; }
    .mm-chooser-item { min-height: 40px; padding: 10px 12px; font-size: 13px; }
    .mm-copy { min-height: 32px; padding: 4px 10px; font-size: 12px; }
    #mm-search-results .hit { padding: 10px 12px; }
    .mm-ol-row { padding: 9px 8px; font-size: 14px; }
    .mm-ol-caret { width: 24px; }
    #mm-minimap { bottom: calc(92px + env(safe-area-inset-bottom)); }
  }
  /* 호버가 없는 화면 — 펼쳐진 노드의 접기(−)는 선택한(톡 친) 노드에서 보이고 눌린다.
     안 보이는 칩이 손가락을 가로채지 않게 나머지는 누를 수 없게 둔다. */
  @media (hover: none) {
    .mm-toggle-open { pointer-events: none; }
    .mm-node.mm-selected .mm-toggle-open { opacity: 1; pointer-events: auto; }
    header button:hover, #mm-zoombar button:hover { background: #FFF; }
    body.mm-dark header button:hover, body.mm-dark #mm-zoombar button:hover { background: #262A31; }
    header button.active:hover { background: #F0E2C4; }
    body.mm-dark header button.active:hover { background: #4A3B18; }
  }
  /* 손가락은 오른쪽 버튼 끌기·Pan 모드가 필요 없다 — 한 손가락 끌기가 곧 이동 */
  @media (hover: none) and (pointer: coarse) { #mm-pan { display: none; } }
  /* 휴대폰 세로(폭 < 768) · 눕힌 휴대폰: 머리말 두 줄
       1줄: 제목(말줄임) · 검색(돋보기) · 다크
       2줄: 보기 단추 묶음 (넘치면 그 줄 안에서만 옆으로 밀린다 — 페이지는 가로로 안 밀린다) */
  @media (max-width: 767px), (pointer: coarse) and (max-height: 500px) {
    header {
      height: auto; flex-wrap: wrap; position: relative;
      row-gap: 4px; column-gap: 6px;
      padding: calc(4px + env(safe-area-inset-top)) calc(8px + env(safe-area-inset-right))
        4px calc(10px + env(safe-area-inset-left));
    }
    header h1 { order: 1; flex: 1 1 0; font-size: 15px; line-height: 40px; }
    header .meta, header .spacer { display: none; }
    #mm-search-wrap { order: 2; }
    #mm-dark { order: 3; }
    #mm-host-right { order: 4; }
    #mm-host-center { order: 5; flex: 1 1 100% !important; height: 36px !important; }
    #mm-tools {
      order: 6; flex: 1 1 100%; display: flex; align-items: center; gap: 4px;
      overflow-x: auto; overflow-y: hidden; scrollbar-width: none; min-width: 0;
    }
    #mm-tools::-webkit-scrollbar { display: none; }
    /* 아웃라인 분할은 좁은 화면에서 맵·목록 둘 다 못 쓰게 된다 — 전체 아웃라인 전환만 둔다 */
    #mm-outline-split { display: none; }
    /* 검색 — 접힌 돋보기 단추. 펼치면 머리말 첫 줄을 덮는다 */
    #mm-search-toggle { display: inline-flex; }
    #mm-search-toggle .ic-close { display: none; }
    #mm-search, #mm-search-ic { display: none; }
    body.mm-search-open #mm-search-wrap {
      position: absolute; z-index: 70; display: flex; gap: 6px;
      top: calc(4px + env(safe-area-inset-top));
      left: calc(8px + env(safe-area-inset-left)); right: calc(8px + env(safe-area-inset-right));
      background: #FFFDF8;
    }
    body.mm-dark.mm-search-open #mm-search-wrap { background: #1F2229; }
    body.mm-search-open #mm-search {
      display: block; order: -1; flex: 1; width: auto; min-width: 0;
      height: 40px; font-size: 16px; padding: 0 10px;
    }
    body.mm-search-open #mm-search-toggle .ic-open { display: none; }
    body.mm-search-open #mm-search-toggle .ic-close { display: inline; }
    #mm-search-results {
      top: 46px; left: 0; width: 100%; max-height: 60vh; max-height: 60dvh;
    }
    /* 노트·상세 — 화면 아래 폭 전체 시트 */
    #mm-note {
      left: calc(8px + env(safe-area-inset-left)); right: calc(8px + env(safe-area-inset-right));
      top: auto; bottom: calc(8px + env(safe-area-inset-bottom));
      width: auto; min-width: 0; max-height: 62vh; max-height: 62dvh;
      resize: none; z-index: 80; padding: 12px 14px 14px; border-radius: 14px;
      box-shadow: 0 -6px 28px rgba(80, 60, 20, 0.22);
      overscroll-behavior: contain;
    }
    #mm-note h2 { cursor: default; font-size: 14px; }
    /* 좁은 시트에서는 문단을 줄바꿈해 읽힌다 (데스크톱은 입력한 줄 그대로 + 가로 스크롤) */
    .mm-note-block { white-space: pre-wrap; overflow-wrap: anywhere; }
    #mm-chooser { max-width: calc(100vw - 16px); }
    #mm-tip { max-width: calc(100vw - 16px); }
    /* 미니맵 — 작게, 줌 바 위 */
    #mm-minimap {
      right: calc(8px + env(safe-area-inset-right)); width: 150px; height: 102px;
    }
    #mm-zoombar {
      right: calc(8px + env(safe-area-inset-right));
      bottom: calc(32px + env(safe-area-inset-bottom));
    }
    footer {
      display: block; height: auto; min-height: 26px; line-height: 26px;
      padding: 0 calc(10px + env(safe-area-inset-right)) env(safe-area-inset-bottom) calc(10px + env(safe-area-inset-left));
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    body.mm-outline-split #mm-outline { min-width: 0; }
  }
  /* 눕힌 휴대폰 중 폭이 넉넉하면(≥ 600) 한 줄로 — 세로 공간이 귀하다 */
  @media (pointer: coarse) and (max-height: 500px) and (min-width: 600px) {
    header { flex-wrap: nowrap; }
    #mm-tools { order: 2; flex: 0 1 auto; }
    #mm-search-wrap { order: 3; }
    #mm-dark { order: 4; }
    #mm-host-center { order: 5; flex: 0 0 var(--slot-w) !important; height: 28px !important; }
    #mm-host-right { order: 6; }
    #mm-search-results { max-height: 70vh; max-height: calc(100dvh - 70px); }
    #mm-note { max-height: 78vh; max-height: calc(100dvh - 70px); }
  }
  /* ════ 앱과 같은 배치·모양 (2026-11-27 사용자 요청) ════════════════════════════
     위: 로고 · 맵 제목 상자 · 검색 | 보기 묶음 · 목록 묶음 · 펼치기/접기 묶음
     아래: 왼쪽 상태줄(앱 하단 상태바와 같은 글 + 내보내기 정보) | 오른쪽 화면 단추.
     색은 앱 테마 토큰(surface/surfaceAlt/border/primary…)과 같다. 앞의 규칙을 덮는다. */
  body { font-family: 'Pretendard Variable', Pretendard, 'Inter', -apple-system, BlinkMacSystemFont, system-ui, 'Malgun Gothic', sans-serif; -webkit-font-smoothing: antialiased; }
  header {
    height: auto; min-height: 56px; gap: 8px; padding: 4px 6px;
    background: #FFFFFF; border-bottom: 1px solid #E8E0D2; color: #1F1B16;
  }
  #mm-brand { display: flex; align-items: center; flex-shrink: 0; }
  #mm-title-search { display: flex; align-items: center; gap: 8px; flex: 1 1 auto; min-width: 0; }
  header h1#mm-title {
    flex: 1 1 160px; max-width: min(45%, 320px); min-width: 0; box-sizing: border-box;
    height: 34px; padding: 5px 8px; border: 1px solid #E8E0D2; border-radius: 7px;
    background: #FBF8F3; color: #1F1B16; font-size: 14px; font-weight: 600; line-height: 22px;
    text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  #mm-search-wrap { position: relative; display: block; flex: 1 1 220px; max-width: 360px; min-width: 220px; }
  #mm-search-ic {
    position: absolute; left: 6px; top: 50%; transform: translateY(-50%); z-index: 1;
    display: flex; align-items: center; justify-content: center; width: 28px; height: 28px;
    border-radius: 6px; background: #FEF3C7; color: #1F1B16; pointer-events: none;
  }
  #mm-search {
    width: 100%; min-width: 0; box-sizing: border-box; height: 38px; padding: 7px 12px 7px 42px;
    border-radius: 7px; border: 1px solid #6B6358; background: #FFFFFF; color: #1F1B16;
    font-size: 14px; font-weight: 500; box-shadow: 0 1px 2px rgba(31,27,22,0.06); -webkit-appearance: none;
  }
  #mm-search::placeholder { color: #6B6358; }
  #mm-search:focus { border-color: #B45309; outline: 2px solid #F59E0B55; outline-offset: 1px; }
  #mm-search-results { top: 42px; width: 100%; min-width: 320px; }
  #mm-tools { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
  .mm-group {
    display: flex; align-items: center; gap: 2px; flex-shrink: 0; padding: 3px 5px;
    border: 1px solid #E8E0D2; border-radius: 9px; background: #FBF8F3;
  }
  header .mm-group button.icon {
    width: 38px; height: 38px; padding: 0; border: none; border-radius: 7px;
    background: transparent; color: #1F1B16; display: inline-flex; align-items: center; justify-content: center;
    font-size: 15px; cursor: pointer;
  }
  header .mm-group button.icon:hover { background: #F3ECDD; }
  header .mm-group button.icon.active, header .mm-group button.icon[aria-pressed="true"], header .mm-group button.icon[aria-expanded="true"] {
    background: #FEF3C7; color: #D97706; border: none;
  }
  header .mm-group button.mm-md span { font-size: 16px; font-weight: 850; letter-spacing: -0.7px; line-height: 1; }
  header .mm-group button:disabled { opacity: 0.4; cursor: default; }
  /* 아래 막대 — 앱 BottomStatusBar 와 같은 높이·색·단추 */
  #mm-bottombar {
    height: 42px; flex-shrink: 0; display: flex; align-items: center; gap: 14px;
    padding: 0 12px; background: #FBF8F3; border-top: 1px solid #E8E0D2;
    font-size: 11px; color: #6B6358; font-weight: 500; min-width: 0;
  }
  #mm-bottombar .spacer { flex: 1; }
  #mm-status { display: flex; align-items: center; gap: 5px; min-width: 0; overflow: hidden; white-space: nowrap; }
  #mm-status .mm-dot { width: 6px; height: 6px; border-radius: 50%; background: #D97706; flex-shrink: 0; }
  #mm-status .mm-status-txt { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  #mm-export-info, #mm-status .mm-status-sep { color: #958A78; }
  #mm-zoombar {
    position: static; display: flex; align-items: center; gap: 2px; flex-shrink: 0;
    background: none; border: none; padding: 0; box-shadow: none; border-radius: 0;
  }
  #mm-viewbtns { display: flex; align-items: center; gap: 3px; flex-shrink: 0; }
  #mm-bottombar button.bb {
    width: 34px; height: 34px; min-width: 0; padding: 0; flex-shrink: 0; box-sizing: border-box;
    display: inline-flex; align-items: center; justify-content: center;
    border: 1px solid #E8E0D2; border-radius: 7px; background: #FFFFFF; color: #1F1B16; cursor: pointer;
    font-size: 13px;
  }
  #mm-bottombar button.bb:hover { background: #F3ECDD; }
  #mm-bottombar button#mm-zoom-pct { width: 54px; padding: 0 3px; font-size: 13px; font-weight: 700; font-family: ui-monospace, monospace; }
  #mm-bottombar button.bb.active, #mm-bottombar button.bb[aria-pressed="true"] {
    background: #FEF3C7; color: #D97706; border-color: #F59E0B66;
  }
  #mm-bottombar button#mm-minimap-btn[aria-pressed="true"] { border-color: #F59E0B; }
  /* 미니맵 창 — 앱 Minimap 과 같은 타이틀바·핀·도움말·크기 조절 (위치·크기는 JS 가 놓는다) */
  #mm-main { position: relative; }
  #mm-minimap {
    position: absolute; right: auto; bottom: auto; left: 0; top: 0; width: auto; height: auto;
    box-sizing: content-box; padding: 4px; z-index: 6; overflow: visible;
    background: #FFFFFF; border: 1px solid #E8E0D2; border-radius: 8px;
    box-shadow: 0 1px 3px rgba(31,27,22,0.08); user-select: none; -webkit-user-select: none;
  }
  #mm-minimap svg#mm-minimap-svg { display: block; width: auto; height: auto; border-radius: 5px; background: #FBF8F3; cursor: grab; touch-action: none; overflow: hidden; }
  #mm-minimap.mm-mm-dragging svg#mm-minimap-svg { cursor: grabbing; }
  #mm-minimap .mm-minimap-top { position: absolute; top: 4px; left: 4px; right: 4px; height: 28px; z-index: 2; }
  #mm-minimap .mm-minimap-bar { display: flex; align-items: center; gap: 2px; height: 28px; border-radius: 4px; background: #dedede; color: #292929; opacity: 0; transition: opacity 120ms ease; cursor: grab; touch-action: none; outline-offset: 2px; }
  #mm-minimap .mm-minimap-top:hover .mm-minimap-bar, #mm-minimap .mm-minimap-top:focus-within .mm-minimap-bar,
  #mm-minimap.mm-mm-moving .mm-minimap-bar, #mm-minimap.mm-mm-resizing .mm-minimap-bar, body.mm-mm-help-open #mm-minimap .mm-minimap-bar { opacity: 1; }
  #mm-minimap.mm-mm-moving .mm-minimap-bar { cursor: grabbing; }
  #mm-minimap[data-pin="right"] .mm-minimap-bar, #mm-minimap[data-pin="left"] .mm-minimap-bar { cursor: default; }
  #mm-minimap .mm-minimap-bar button { display: flex; align-items: center; justify-content: center; flex: 0 0 24px; width: 24px; height: 24px; border: 0; border-radius: 3px; padding: 0; background: transparent; color: inherit; cursor: pointer; font-size: 15px; line-height: 1; font-family: inherit; }
  #mm-minimap .mm-minimap-bar button:hover { background: rgba(0,0,0,.1); }
  #mm-minimap .mm-minimap-bar button[aria-pressed="true"] { background: #bcc6d3; color: #172d49; }
  #mm-minimap .mm-minimap-bar button:focus-visible, #mm-minimap .mm-minimap-bar:focus-visible { outline: 2px solid #216ac0; }
  #mm-minimap .mm-minimap-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; font-size: 11px; font-weight: 600; pointer-events: none; }
  #mm-minimap .mm-minimap-resize { position: absolute; right: 0; bottom: 0; z-index: 3; width: 24px; height: 24px; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 0 0 7px 0; padding: 0; background: linear-gradient(135deg, transparent, rgba(128,128,128,.22)); cursor: nwse-resize; touch-action: none; }
  #mm-minimap .mm-minimap-resize:hover { background: rgba(128,128,128,.24); }
  #mm-minimap .mm-minimap-resize:focus-visible { outline: 2px solid #216ac0; outline-offset: -2px; }
  @media (hover: none), (pointer: coarse) { #mm-minimap .mm-minimap-bar { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { #mm-minimap .mm-minimap-bar { transition: none; } }
  /* 미니맵 도움말 — 앱 DialogFrame 과 같은 모양 */
  #mm-mm-helpdlg { position: fixed; inset: 0; z-index: 130; display: flex; align-items: center; justify-content: center; background: rgba(20,16,10,0.32); }
  #mm-mm-helpdlg[hidden] { display: none; }
  #mm-mm-helpdlg .mm-dlg { width: min(520px, calc(100vw - 32px)); max-height: min(80vh, calc(100dvh - 32px)); display: flex; flex-direction: column; background: #FFFFFF; color: #1F1B16; border: 1px solid #E8E0D2; border-radius: 12px; box-shadow: 0 12px 36px rgba(0,0,0,0.22); }
  #mm-mm-helpdlg .mm-dlg-head { position: relative; padding: 14px 48px 8px 18px; }
  #mm-mm-helpdlg .mm-dlg-head h2 { font-size: 15px; font-weight: 700; }
  #mm-mm-helpdlg .mm-dlg-x { position: absolute; top: 8px; right: 8px; width: 34px; height: 34px; border: 0; border-radius: 7px; background: transparent; color: #6B6358; font-size: 20px; cursor: pointer; }
  #mm-mm-helpdlg .mm-dlg-x:hover { background: #F3ECDD; }
  #mm-mm-helpdlg .mm-dlg-body { padding: 0 18px 8px; overflow: auto; }
  #mm-mm-helpdlg .mm-dlg-body p { font-size: 13px; line-height: 1.7; margin: 4px 0 8px; }
  #mm-mm-helpdlg dl { margin: 0; font-size: 12.5px; line-height: 1.7; }
  #mm-mm-helpdlg dl > div { padding: 9px 0; border-top: 1px solid #E8E0D2; }
  #mm-mm-helpdlg dt { font-weight: 700; }
  #mm-mm-helpdlg dd { margin: 3px 0 0; color: #6B6358; }
  #mm-mm-helpdlg .mm-dlg-foot { padding: 10px 18px 14px; display: flex; justify-content: flex-end; border-top: 1px solid #E8E0D2; }
  #mm-mm-helpdlg .mm-dlg-close { height: 34px; padding: 0 16px; border: 1px solid #E8E0D2; border-radius: 7px; background: #FBF8F3; color: #1F1B16; font-size: 13px; font-weight: 600; cursor: pointer; font-family: inherit; }
  #mm-mm-helpdlg .mm-dlg-close:hover { background: #F3ECDD; }
  #mm-lists { top: 64px; }
  /* 읽기 전용 간트 칸 — 앱처럼 편집(맵) 영역 아래, 위 경계를 끌어 높이 조절 */
  #mm-gantt { position: relative; flex-shrink: 0; display: flex; flex-direction: column; min-height: 0; border-top: 1px solid #E8E0D2; background: #FFFFFF; color: #1F1B16; font-size: 12px; }
  #mm-gantt[hidden] { display: none; }
  #mm-gantt .g-inner { flex: 1; min-height: 0; display: flex; flex-direction: column; }
  #mm-gantt .g-grip { position: absolute; left: 0; right: 0; top: -4px; height: 8px; cursor: row-resize; z-index: 5; touch-action: none; }
  #mm-gantt button:disabled { opacity: .45; cursor: default; }
  body.mm-dark #mm-gantt { background: #181A20; border-color: #2A2E38; color: #E8E6E3; }
  #mm-note { top: 68px; }
  /* 다크 — 앱 다크 토큰 */
  body.mm-dark header { background: #181A20; border-color: #2A2E38; color: #E8E6E3; }
  body.mm-dark header h1#mm-title { background: #1C1F26; border-color: #2A2E38; color: #E8E6E3; }
  body.mm-dark #mm-search-ic { background: #3B2A0A; color: #E8E6E3; }
  body.mm-dark #mm-search { background: #181A20; border-color: #A09A90; color: #E8E6E3; }
  body.mm-dark #mm-search::placeholder { color: #A09A90; }
  body.mm-dark .mm-group { background: #1C1F26; border-color: #2A2E38; }
  body.mm-dark header .mm-group button.icon { background: transparent; color: #E8E6E3; }
  body.mm-dark header .mm-group button.icon:hover { background: #2E333C; }
  body.mm-dark header .mm-group button.icon.active, body.mm-dark header .mm-group button.icon[aria-pressed="true"], body.mm-dark header .mm-group button.icon[aria-expanded="true"] { background: #3B2A0A; color: #F59E0B; }
  body.mm-dark #mm-bottombar { background: #1C1F26; border-color: #2A2E38; color: #A09A90; }
  body.mm-dark #mm-export-info, body.mm-dark #mm-status .mm-status-sep { color: #6B6558; }
  body.mm-dark #mm-status .mm-dot { background: #F59E0B; }
  body.mm-dark #mm-bottombar button.bb { background: #181A20; border-color: #2A2E38; color: #E8E6E3; }
  body.mm-dark #mm-bottombar button.bb:hover { background: #2E333C; }
  body.mm-dark #mm-bottombar button.bb.active, body.mm-dark #mm-bottombar button.bb[aria-pressed="true"] { background: #3B2A0A; color: #F59E0B; border-color: #F59E0B66; }
  body.mm-dark #mm-minimap { background: #181A20; border-color: #2A2E38; }
  body.mm-dark #mm-minimap svg#mm-minimap-svg { background: #1C1F26; }
  body.mm-dark #mm-mm-helpdlg .mm-dlg { background: #181A20; color: #E8E6E3; border-color: #2A2E38; }
  body.mm-dark #mm-mm-helpdlg dl > div, body.mm-dark #mm-mm-helpdlg .mm-dlg-foot { border-color: #2A2E38; }
  body.mm-dark #mm-mm-helpdlg dd, body.mm-dark #mm-mm-helpdlg .mm-dlg-x { color: #A09A90; }
  body.mm-dark #mm-mm-helpdlg .mm-dlg-close { background: #1C1F26; border-color: #2A2E38; color: #E8E6E3; }
  /* 손가락 — 앱처럼 누르는 자리 40px */
  @media (pointer: coarse) {
    header .mm-group button.icon { width: 42px; height: 42px; }
    #mm-bottombar { height: calc(48px + env(safe-area-inset-bottom)); padding-bottom: env(safe-area-inset-bottom); }
    #mm-bottombar button.bb { width: 40px; height: 40px; }
    #mm-bottombar button#mm-zoom-pct { width: 54px; }
  }
  /* 좁은 화면 — 앱처럼 상태 글을 먼저 줄이고, 단추는 밀어내지 않는다 */
  @media (max-width: 960px) { #mm-export-info, #mm-status .mm-status-sep { display: none; } }
  @media (max-width: 760px) { #mm-bottombar { gap: 6px; } }
  @media (max-width: 480px) {
    #mm-status { display: none; }
    #mm-bottombar { gap: 3px; padding: 0 8px; }
    #mm-bottombar button.bb { width: 32px; }
    #mm-bottombar button#mm-zoom-pct { width: 48px; }
  }
  @media (max-width: 767px), (pointer: coarse) and (max-height: 500px) {
    header { min-height: 0; padding: calc(4px + env(safe-area-inset-top)) calc(6px + env(safe-area-inset-right)) 4px calc(6px + env(safe-area-inset-left)); }
    #mm-brand { order: 0; }
    #mm-title-search { order: 1; flex: 1 1 0; }
    header h1#mm-title { flex: 1 1 auto; max-width: none; line-height: 22px; font-size: 14px; }
    #mm-search-wrap { flex: 0 0 auto; min-width: 0; max-width: none; }
    #mm-search-ic { display: none; }
    #mm-search-toggle { width: 38px; height: 38px; border: 1px solid #E8E0D2; border-radius: 7px; background: #FBF8F3; color: #1F1B16; display: inline-flex; align-items: center; justify-content: center; padding: 0; }
    body.mm-dark #mm-search-toggle { background: #1C1F26; border-color: #2A2E38; color: #E8E6E3; }
    body.mm-search-open #mm-search { padding: 0 10px; }
    #mm-tools { order: 6; flex: 1 1 100%; gap: 6px; }
    #mm-outline-split { display: none; }
  }
`;

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Builds the complete standalone HTML document for the given map.
// `mapLayoutType` = the editor's current whole-map layout (editorUiStore);
// per-node overrides ride along on each node's layoutType field.
/**
 * 머리말의 빈 칸 위치를 부모에게 알린다 (`hostSlots` 를 줬을 때만 실린다).
 * 머리말 크기가 바뀌면(창 크기 · 전체화면 · 아웃라인 모드) 다시 알린다. 머리말이 숨으면 높이 0.
 * 위치(숫자)만 보낸다 — 맵 내용은 실지 않는다.
 */
/** 뷰어 키 목록 — `io.viewer.<키>` 를 내보내는 순간의 언어로 굳혀 파일에 싣는다 (뷰어의 MML) */
const VIEWER_STRING_KEYS = [
  'chipCode', 'chipTable', 'noteParagraph', 'noteCode', 'noteTable', 'noteChecklist',
  'checkToUndone', 'checkToDone', 'copyTable', 'copyCode', 'fileMissing',
  'linksN', 'kindN', 'filesN', 'mediaN', 'collapse', 'expandHidden', 'mediaFold', 'mediaUnfold',
  'sectionLinks', 'sectionMemo', 'sectionMedia', 'sectionFiles',
  'layoutRadialBi', 'layoutRadialRight', 'layoutRadialLeft', 'layoutTreeRight',
  'layoutTreeDown', 'layoutHierarchyRight', 'layoutProcessTreeRight',
  'layoutTimeline', 'layoutTimelineCenter', 'nodeCount',
  'kindNode', 'kindTag', 'kindNote', 'kindLink', 'resultsN', 'hitTip', 'root',
  'fsExit', 'fsEnter', 'centerOff', 'centerOn', 'toLight', 'toDark', 'viewNote',
  'splitClose', 'splitOpen', 'splitBusy', 'toMap', 'toOutline',
  'searchOpen', 'searchClose', 'directOpen',
  'listsOpen', 'listsClose', 'listFiles', 'listLinks', 'listMd', 'listEmpty', 'listGoNode',
] as const;

function viewerStrings(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of VIEWER_STRING_KEYS) out[k] = tr(`io.viewer.${k}`);
  out.localOnly = {en:'(Local file not included. Open this map in EMM and reconnect its folder.)',ko:'(로컬 파일 미포함: EMM에서 맵을 열고 폴더를 다시 연결하세요.)',zh:'（未包含本地文件。在 EMM 中打开地图并重新连接文件夹。）',ja:'（ローカルファイルは含まれていません。EMM でマップを開き、フォルダーを再接続してください。）'}[currentLang()];
  out.layoutTreeLeft = tr('editor.layout.treeLeft');
  out.layoutTreeUp = tr('editor.layout.treeUp');
  out.layoutHierarchyLeft = tr('editor.layout.hierarchyLeft');
  out.layoutProcessTreeLeft = tr('editor.layout.processTreeLeft');
  out.copied = tr('common.copied');
  // 앱과 같은 자리·같은 뜻의 단추 문구 (2026-11-27 뷰어를 앱 배치와 같게)
  const lang = currentLang() as keyof typeof bottomCopy;
  const copy = bottomCopy[lang] ?? bottomCopy.en;
  out.zoomReset = copy.zoomReset;
  out.minimapToggle = copy.minimapToggle;
  out.zoomOutApp = tr('shell.status.zoomOut');
  out.zoomInApp = tr('shell.status.zoomIn');
  out.panApp = tr('editor.toolbar.m.pan') + ' (H)';
  out.focusApp = tr('editor.toolbar.m.focus') + ' (Alt+F)';
  out.focusOffApp = tr('editor.toolbar.m.focusOff') + ' (Alt+F)';
  out.fitApp = tr('editor.toolbar.fit');
  out.fsEnterApp = tr('editor.toolbar.m.fullscreen');
  out.fsExitApp = tr('editor.toolbar.m.fullscreenExit');
  out.toDarkApp = tr('shell.toolbar.toDark');
  out.toLightApp = tr('shell.toolbar.toLight');
  out.sideLink = tr('shell.sidebar.link');
  out.sideAttach = tr('shell.sidebar.attach');
  out.sideMd = tr('shell.sidebar.md');
  out.sideNote = tr('shell.sidebar.note');
  out.listNotes = { en: 'Notes', ko: '노트', zh: '笔记', ja: 'ノート' }[currentLang()] ?? 'Notes';
  out.groupView = tr('editor.toolbar.groupView');
  out.groupLists = { en: 'Lists', ko: '목록', zh: '列表', ja: '一覧' }[currentLang()] ?? 'Lists';
  out.groupFold = { en: 'Expand/collapse', ko: '펼치기/접기', zh: '展开/折叠', ja: '展開/折りたたみ' }[currentLang()] ?? 'Expand/collapse';
  // 미니맵 창 (타이틀바·핀·도움말·크기 조절 — 앱 Minimap 과 같은 문구)
  for (const k of ['title', 'move', 'pinned', 'pin.user', 'pin.right', 'pin.left', 'help', 'close', 'resize', 'help.intro']) {
    out['mm.' + k] = tr('editor.minimap.' + k);
  }
  for (const row of ['bar', 'move', 'resize', 'pin', 'navigate', 'wheel', 'shortcut']) {
    out['mm.help.' + row + '.title'] = tr(`editor.minimap.help.${row}.title`);
    out['mm.help.' + row + '.body'] = tr(`editor.minimap.help.${row}.body`);
  }
  out.closeApp = tr('common.close');
  // 간트 (앱 editor.gantt.* 그대로)
  for (const k of ['title', 'open', 'close', 'viewGantt', 'viewTasks', 'day', 'week', 'month', 'year', 'zoomIn', 'zoomOut', 'today',
    'details', 'detailsTip', 'showAll', 'theme', 'hintReadOnly', 'tasksHint', 'empty', 'task', 'drag', 'summary', 'milestone', 'durDays',
    'col.assignee', 'col.start', 'col.finish', 'col.duration', 'col.complete', 'all', 'unassigned', 'statusAll', 'groupByAssignee',
    'tasksEmpty', 'assignee', 'start', 'end', 'progress', 'statusCol', 'noMatch',
    'status.done', 'status.late', 'status.doing', 'status.todo', 'status.nodate',
    'theme.vivid', 'theme.ocean', 'theme.forest', 'theme.sunset', 'theme.pastel', 'theme.grey']) {
    out['g.' + k] = tr('editor.gantt.' + k);
  }
  return out;
}

const HOST_SLOTS_JS = `(function(){
  function rect(id){var e=document.getElementById(id);if(!e)return null;var r=e.getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height};}
  function post(){if(!window.parent||window.parent===window)return;
    window.parent.postMessage({type:'emm-host-slots',center:rect('mm-host-center'),right:rect('mm-host-right')},'*');}
  window.addEventListener('resize',post);window.addEventListener('load',post);
  var h=document.querySelector('header');
  if(h&&window.ResizeObserver){new ResizeObserver(post).observe(h);}
  post();setTimeout(post,300);setTimeout(post,1500);
})();`;

export function buildStandaloneHtml(
  map: SampleMap,
  mapLayoutType?: LayoutType,
  resolveHref?: AttachmentHrefResolver,
  spacing?: LayoutSpacing,
  // 메타데이터에 실을 맵 (작은 첨부가 data URL로 인라인된 사본) —
  // 없으면 map 그대로. 뷰어 표시용 데이터에는 영향 없다.
  metaMap?: SampleMap,
  // 내보낼 때의 에디터 테마가 다크인지 — 뷰어의 최초 모드가 된다
  dark?: boolean,
  // ★ **바깥 페이지가 머리말에 얹을 자리** (2026-10-03, 대시보드 공개 화면 — 22-dashboard §4.7).
  //   주면 머리말 가운데·오른쪽 끝에 빈 칸을 비워 두고, 그 칸의 위치를 `postMessage`
  //   (`emm-host-slots`)로 부모에게 알린다. 뷰어는 sandbox(allow-same-origin 없음)라 부모가
  //   DOM 을 읽을 수 없어 위치를 이렇게 받는다. 내보내기 파일에는 쓰지 않는다.
  hostSlots?: { center: number; right: number },
  // 로그인 사이트 연결 번호는 기본으로 뺀다 — 본인 파일 저장(Solo/Drive 앱)만 메타데이터에 남긴다
  opts: { keepLoginLinks?: boolean } = {},
): string {
  captureExportGuard(map);
  // 왼쪽 아래 상태줄 — 앱 하단 상태바와 같은 글 (2026-11-27). 문서 무게는 화면용 사본이 아닌 원본으로 죨다.
  const statusWeight = measureDocument(map);
  const statusNodes = countMapNodes(map);
  // 읽기 전용 간트 (2026-11-27) — 앱과 같은 줄을 앱의 buildGanttRows 로 구워 싣는다.
  // 일정·담당자·진척이 하나도 없는 맵은 빈 자료만 (파일이 커지지 않게).
  const ganttRaw = buildGanttRows(map);
  const ganttData = ganttRaw.min || ganttRaw.tasks.length
    ? { rows: ganttRaw.min ? ganttRaw.rows : [], min: ganttRaw.min, max: ganttRaw.max, tasks: ganttRaw.tasks }
    : { rows: [], tasks: [] };
  // 다시 불러올 원본(메타)은 손대지 않은 맵 — 아래 화면용 사본의 자동 태그가 문서에 섞이지 않게
  const metaSource = metaMap ?? map;
  if (metaMap) captureExportGuard(metaMap);
  // 그림만 담은 노드: 자동 태그 Image·Mermaid·HTML (에디터 mediaView 와 같음, 2026-10-28).
  // 뷰어에서는 접을 수 없으니 늘 펼친다(fold:false).
  // 맵 변수 [&이름] 은 값으로 (2026-10-29) — 공개 화면·HTML 파일은 '값으로 보기'와 같다.
  // 원본(메타)은 metaSource 라 [&이름] 과 변수 정의가 그대로 남는다(다시 불러오면 변수 그대로).
  // 화면용 자료에는 연결 번호를 **늘** 싣지 않는다 (뷰어는 링크만 연다)
  map = stripLoginLinks(applyMediaView(applyVariableView(map), { fold: false }));
  const layoutType = (mapLayoutType ??
    map.root.layoutType ??
    'radial-bidirectional') as LayoutType;

  // 에디터와 동일한 레이아웃 엔진으로 최종 좌표(간격 배율 포함)를 계산해
  // 노드마다 실어 보낸다 — 뷰어가 에디터 화면과 똑같이 그린다.
  // 맵 설정(레벨별 폰트)도 측정에 반영하고 글꼴(ff)을 노드마다 실어 보낸다.
  setLevelFontConfig(map.settings?.levelFonts);
  // 레벨별 기본 도형도 주입해야 toExportNode 가 '도형 없음'을 구울 수 있다
  // (에디터 Canvas 와 동일 — 없으면 맵 설정 경로의 도형 없음이 누락된다)
  setLevelShapeConfig(map.settings?.levelShapes);
  const laid = computeLayout(map, layoutType, 700, 400, spacing);
  // **접힌 노드 아래의 자식들도 크기를 굽는다** (2026-09-04 사용자 보고).
  // 레이아웃 엔진은 접힌 노드의 자식을 배치에서 뺀다(pruneCollapsed) —
  // 그래서 접힌 채 내보내면 그 아래 노드에는 `pos` 가 없었고, 뷰어에서
  // 펼치는 순간 재배치(reflowFixed)가 크기 없는 블록을 더해 **NaN 좌표로
  // 맵이 통째로 사라졌다**(진행트리에서 '모두 펼치기' → 백지). 전부 펼친
  // 사본을 한 번 더 배치해 빠진 노드의 크기·줄바꿈·글꼴을 채운다 —
  // 위치는 뷰어가 다시 계산하므로 여기서는 크기가 전부다.
  const expandAll = (n: MindNode): MindNode => ({
    ...n, collapsed: false, children: (n.children ?? []).map(expandAll),
  });
  const laidAll = computeLayout(
    {
      ...map,
      root: { ...map.root, collapsed: false },
      branches: map.branches.map(expandAll) as typeof map.branches,
      ...(map.centers
        ? { centers: map.centers.map((c) => ({
            ...c, root: { ...c.root, collapsed: false },
            branches: c.branches.map(expandAll) as typeof c.branches,
          })) }
        : {}),
    },
    layoutType, 700, 400, spacing,
  );
  // 체크리스트 항목 범위 — 에디터(NodeRenderer)와 같은 재구성 규칙으로
  // 계산해 노드마다 실어 보낸다 (뷰어는 계산 없이 그대로 그린다)
  const bakeChecks = (n: (typeof laid)[number]) => {
    const text = String(n.text ?? '');
    // 표·코드 블록 전부를 뺀 일반 글 (에디터 nodeBlocks 와 같은 규칙)
    const parts = splitNodeParts(text);
    const hasBlock = parts.some((p) => p.kind !== 'text');
    const plainText = parts.filter((p) => p.kind === 'text').map((p) => (p as { body: string }).body).join('\n');
    const manualLines = hasBlock && plainText === '' ? [] : plainText.split('\n');
    const checks = computeNodeChecks(manualLines, n._manualStarts, (n._lines ?? []).length);
    return checks.length
      // s = 항목 순번 — 뷰어에서 "몇 번째 체크를 눌렀나"를 가리는 열쇠
      // (줄 번호는 접기·줄바꿈으로 흔들려 열쇠가 될 수 없다)
      ? checks.map((c) => ({ a: c.at, e: c.end, c: c.checked ? 1 : 0, s: c.seq }))
      : undefined;
  };
  const toPos = (n: (typeof laid)[number]): ExportPos => ({
    lt: n._tableRoot ? 'table' : n.depth > 0 ? n.layoutType : undefined,
    column: n._tableCell?.column,
    tableOverhang: n._tableRoot || n._tableCell ? nodeOverhang(n, n.w) : undefined,
    timelineDir: n._timelineDir,
    mirroredUp: n._mirroredUp || undefined,
    x: Math.round(n.x * 10) / 10,
    y: Math.round(n.y * 10) / 10,
    w: Math.round(n.w * 10) / 10,
    h: Math.round(n.h * 10) / 10,
    lines: n._lines ?? [String(n.text ?? '')],
    ms: n._manualStarts,
    fs: n._fontSize ?? 13,
    lh: n._lineHeight ?? 18,
    ff: levelFontFamily(n.depth),
    ck: bakeChecks(n),
    ...((n._tableCell || n.style?.padding || n.sizeW) ? (() => {
      const pad = n._tableCell && n.style?.padding !== 'wide' ? undefined : n.style?.padding;
      const ns = !n._tableCell && (n.style?.shapeType ?? levelShape(n.depth) ?? 'rounded') === 'none';
      return { px: nodePadX(n.depth, ns, pad), py: nodePadY(n.depth, ns, pad), mw: n.sizeW ? 1 as const : undefined };
    })() : {}),
  });
  const posById = new Map<string, ExportPos>(laid.map((n) => [n.id, toPos(n)]));
  // 보이는 노드는 실제 배치(laid)의 좌표가 우선 — 접혀서 빠진 노드만 채운다
  for (const n of laidAll) if (!posById.has(n.id)) posById.set(n.id, toPos(n));
  const resolvePos: PosResolver = (id) => posById.get(id);
  const sideById = new Map<string, string | undefined>(laid.map((n) => [n.id, n.side]));
  for (const n of laidAll) if (!sideById.has(n.id)) sideById.set(n.id, n.side);
  const resolveSide: SideResolver = (id) => sideById.get(id);

  const data = {
    title: map.title,
    mapLayout: layoutType,
    spacing,
    // 내보낼 때의 에디터 테마 — 뷰어가 이 모드로 열린다 (☀/🌙 로 바꾼
    // 값이 그 파일에 저장돼 있으면 그쪽이 우선)
    dark: dark || undefined,
    // 노트 글꼴·크기 (맵 설정 — 뷰어 노트 패널에 적용, 기본 13pt)
    noteFont: map.settings?.noteFont,
    // 맵 바탕(색·무늬, 2026-12-13) — 뷰어 #mm-svg 배경에 그대로
    canvas: map.settings?.canvas,
    // Mermaid·HTML 코드 블록을 그린 결과 (2026-10-28) — prepareCodeRenders 를 먼저 기다려야 실린다
    codeRenders: (() => { const r = collectCodeRenders(map); return Object.keys(r).length ? r : undefined; })(),
    root: {
      // 루트도 일반 노드처럼 링크·노트·첨부·태그·아이콘을 가질 수 있다 —
      // 전체를 넘겨야 뷰어 마커가 에디터와 같게 그려진다 (2026-08-02:
      // text·style만 넘겨 루트의 링크/첨부 마커가 뷰어에서 사라지던 버그).
      ...toExportNode({
        ...map.root,
        textAlign: map.root.textAlign ?? levelTextAlign(0),
      } as MindNode, resolveHref, resolvePos, resolveSide),
      colorKey: 'root',
      keepCenterAnchor: map.canvasMode === 'freeform' || !!map.rootPos,
      // 첫 중심의 레이아웃은 **에디터의 맵 레이아웃**이다 — 엔진이 첫 중심을
      // 그것으로 놓았고 pos 도 그 좌표다. `map.root.layoutType` 은 다른 길로
      // 맵 레이아웃을 바꾸면 옛 값이 남을 수 있어(2026-09-18 사용자 파일:
      // root=tree-right · 편집기=진행트리), 뷰어가 그걸 믿으면 진행트리
      // 자리에 트리 연결선을 그렸다. 둘째 이후 중심은 자기 루트의 값.
      layoutType,
      children: map.branches.map((b) =>
        toExportNode(b, resolveHref, resolvePos, resolveSide, 1)),
    },
    // 두 번째 이후의 중심주제 (2026-09-16, 3단계) — 루트와 같은 모양의 뿌리를
    // 하나씩. 좌표(pos)는 에디터 배치(laid)에서 구워 뷰어가 그대로 놓는다.
    centers: (map.centers ?? []).map((c) => ({
      ...toExportNode({
        ...c.root,
        textAlign: c.root.textAlign ?? levelTextAlign(0),
      } as MindNode, resolveHref, resolvePos, resolveSide),
      colorKey: 'root',
      keepCenterAnchor: map.canvasMode === 'freeform' || !!c.pos,
      layoutType: c.root.layoutType ?? mapLayoutType,
      children: c.branches.map((b) =>
        toExportNode(b, resolveHref, resolvePos, resolveSide, 1)),
    })),
    // 연결선 (2026-09-22) — 뷰어가 drawConnectors 로 같은 기하로 그린다
    connectors: map.connectors?.length ? map.connectors : undefined,
    gantt: ganttData,
    ganttThemes: GANTT_THEMES,
  };

  const exportedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');

  // 맵 메타데이터 — EasyMindMap 생성 파일 표시 + 편집 가능한 원본 맵
  // 전체(스타일·노트·설정 포함). '새 맵 > 불러오기'가 이 블록을 읽어
  // 내보낸 맵을 그대로 복원한다 (mapMeta.ts / importMapFile.ts).
  const metaJson = JSON.stringify(buildMapMeta(metaSource, layoutType, spacing, opts))
    .replace(/</g, '\\u003c');
  // Keep the import-compatible original in metadata. The viewer references it
  // instead of embedding the same attachment/image bytes a second time.
  const shared = shareViewerAssets(data, metaJson);
  const json = JSON.stringify(shared.data).replace(/</g, '\\u003c');

  // 뷰어 화면 문구 — 파일 안에서는 언어를 바꿀 수 없으니 지금 언어로 굳힌다
  const stringsJson = JSON.stringify(viewerStrings()).replace(/</g, '\\u003c');
  const A = (key: string) => escapeHtml(tr(`io.viewer.${key}`)); // 속성·본문용 (이스케이프)

  // 앱과 같은 아이콘·문구 (2026-11-27) — 단추 그림은 앱 아이콘을 그대로 구워 싣는다
  const IC = viewerIcons();
  const VS = viewerStrings();
  const icJson = JSON.stringify(IC).replace(/</g, '\\u003c');
  const statusLayout = tr('shell.status.layoutMap', { n: 0 }) + ': '
    + (STATUS_LAYOUT_LABEL[layoutType] ? tr(STATUS_LAYOUT_LABEL[layoutType]) : String(layoutType));
  const statusText = statusLayout + ' · ' + tr('shell.status.nodesAll', { n: statusNodes }) + ' · '
    + tr('shell.status.weight', { doc: fmtBytes(statusWeight.docBytes), n: statusWeight.attachCount })
    + (statusWeight.attachCount > 0 ? ' · ' + fmtBytes(statusWeight.attachBytes) + (statusWeight.unknown ? '+' : '') : '');
  const footerText = tr('io.viewer.footer', { at: exportedAt });

  return `<!DOCTYPE html>
<html lang="${currentLang()}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover">
<title>${escapeHtml(map.title)} — EasyMindMap</title>
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${encodeURIComponent(LOGO_SVG)}">
<link rel="stylesheet" href="${PRETENDARD_CSS}">
<style>${VIEWER_CSS}</style>
</head>
<body>
<header>
  <span id="mm-brand" aria-hidden="true">${LOGO_SVG.replace('<svg ', '<svg width="24" height="24" ')}</span>
  <span id="mm-title-search">
  <h1 id="mm-title" title="${escapeHtml(map.title)}">${escapeHtml(map.title)}</h1>
  <span id="mm-search-wrap">
    <button id="mm-search-toggle" class="icon" type="button" title="${A('searchOpen')}" aria-label="${A('searchOpen')}" aria-expanded="false" data-testid="m-viewer-search-toggle"><svg class="ic-open" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.65" y2="16.65"/></svg><svg class="ic-close" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg></button>
    <span id="mm-search-ic">${IC.search}</span>
    <input id="mm-search" type="text" inputmode="search" enterkeyhint="search" autocomplete="off" placeholder="${escapeHtml(tr('panel.search.placeholder'))}"
      title="${A('searchTitle')}" aria-label="${A('searchOpen')}" />
    <div id="mm-search-results"></div>
  </span>
  </span>
  <span class="spacer"></span>${hostSlots
    ? `\n  <span id="mm-host-center" aria-hidden="true" style="--slot-w:${Math.round(hostSlots.center)}px;flex:0 0 var(--slot-w);height:28px"></span>\n  <span class="spacer"></span>`
    : ''}
  <span id="mm-tools">
  <span class="mm-group" role="group" aria-label="${escapeHtml(VS.groupView)}" data-group="view">
    <button id="mm-view-toggle" class="icon" type="button" title="${A('toOutline')}" aria-label="${A('toOutline')}">${IC.outline}</button>
    <button id="mm-outline-split" class="icon" type="button" title="${A('splitOpen')}" aria-label="${A('splitOpen')}" aria-pressed="false">${IC.split}</button>
    <button id="mm-dark" class="icon" type="button" title="${escapeHtml(VS.toDarkApp)}" aria-label="${escapeHtml(VS.toDarkApp)}">${IC.moon}</button>
  </span>
  <span class="mm-group" role="group" aria-label="${escapeHtml(VS['g.title'])}" data-group="gantt">
    <button id="mm-gantt-btn" class="icon" type="button" data-testid="view-gantt" title="${escapeHtml(VS['g.open'])}" aria-label="${escapeHtml(VS['g.title'])}" aria-pressed="false">${IC.gantt}</button>
  </span>
  <span class="mm-group" role="group" aria-label="${escapeHtml(VS.groupLists)}" data-group="lists">
    <button id="mm-list-links" class="icon" type="button" data-list="links" title="${escapeHtml(VS.sideLink)}" aria-label="${escapeHtml(VS.sideLink)}" aria-expanded="false">${IC.link}</button>
    <button id="mm-list-files" class="icon" type="button" data-list="files" title="${escapeHtml(VS.sideAttach)}" aria-label="${escapeHtml(VS.sideAttach)}" aria-expanded="false" data-testid="viewer-lists-btn">${IC.attach}</button>
    <button id="mm-list-md" class="icon mm-md" type="button" data-list="md" title="${escapeHtml(VS.sideMd)}" aria-label="${escapeHtml(VS.sideMd)}" aria-expanded="false"><span aria-hidden="true">MD</span></button>
    <button id="mm-list-notes" class="icon" type="button" data-list="notes" title="${escapeHtml(VS.sideNote)}" aria-label="${escapeHtml(VS.sideNote)}" aria-expanded="false">${IC.note}</button>
  </span>
  <span class="mm-group" role="group" aria-label="${escapeHtml(VS.groupFold)}" data-group="fold">
    <button id="mm-expand" class="icon" type="button" title="${A('expandAll')}" aria-label="${A('expandAll')}">${IC.expandAll}</button>
    <button id="mm-collapse" class="icon" type="button" title="${A('collapseAll')}" aria-label="${A('collapseAll')}">${IC.collapseAll}</button>
  </span>
  </span>${hostSlots
    ? `\n  <span id="mm-host-right" aria-hidden="true" style="flex:0 0 ${Math.round(hostSlots.right)}px;height:28px"></span>`
    : ''}
</header>
<div id="mm-main">
  <div id="mm-outline"><div id="mm-outline-body"></div></div>
  <svg id="mm-svg"><g id="mm-world"></g></svg>
  <div id="mm-minimap" data-pin="user" data-testid="viewer-minimap">
    <div class="mm-minimap-top">
      <div class="mm-minimap-bar" id="mm-mm-bar" role="group" tabindex="0" aria-label="${escapeHtml(VS['mm.move'])}" title="${escapeHtml(VS['mm.move'])}">
        <button type="button" id="mm-mm-pin" aria-pressed="false" title="${escapeHtml(VS['mm.pin.user'])}" aria-label="${escapeHtml(VS['mm.pin.user'])}">${IC.pin}</button>
        <span class="mm-minimap-title">${escapeHtml(VS['mm.title'])}</span>
        <button type="button" id="mm-mm-help" aria-haspopup="dialog" title="${escapeHtml(VS['mm.help'])}" aria-label="${escapeHtml(VS['mm.help'])}">?</button>
        <button type="button" id="mm-mm-close" title="${escapeHtml(VS['mm.close'])}" aria-label="${escapeHtml(VS['mm.close'])}">×</button>
      </div>
    </div>
    <svg id="mm-minimap-svg" viewBox="0 0 220 150"><g id="mm-minimap-nodes"></g><rect id="mm-minimap-view" x="0" y="0" width="0" height="0" rx="2"/></svg>
    <button type="button" id="mm-mm-resize" class="mm-minimap-resize" title="${escapeHtml(VS['mm.resize'])}" aria-label="${escapeHtml(VS['mm.resize'])}"></button>
  </div>
</div>
<div id="mm-mm-helpdlg" role="dialog" aria-modal="true" aria-labelledby="mm-mm-help-h" hidden>
  <div class="mm-dlg">
    <div class="mm-dlg-head"><h2 id="mm-mm-help-h">${escapeHtml(VS['mm.help'])}</h2><button type="button" class="mm-dlg-x" data-close="1" aria-label="${escapeHtml(VS.closeApp)}">×</button></div>
    <div class="mm-dlg-body">
      <p>${escapeHtml(VS['mm.help.intro'])}</p>
      <dl>${['bar', 'move', 'resize', 'pin', 'navigate', 'wheel', 'shortcut'].map((row) => `<div><dt>${escapeHtml(VS['mm.help.' + row + '.title'])}</dt><dd>${escapeHtml(VS['mm.help.' + row + '.body'])}</dd></div>`).join('')}</dl>
    </div>
    <div class="mm-dlg-foot"><button type="button" class="mm-dlg-close" data-close="1">${escapeHtml(VS.closeApp)}</button></div>
  </div>
</div>
<div id="mm-lists" role="dialog" aria-label="${A('listsOpen')}" data-testid="viewer-lists">
  <div class="mm-lists-head"><span class="mm-lists-tabs" role="tablist"></span><button id="mm-lists-close" type="button" title="${A('listsClose')}" aria-label="${A('listsClose')}">✕</button></div>
  <div id="mm-lists-body"></div>
</div>
<div id="mm-note">
  <button id="mm-note-close">✕</button>
  <h2 id="mm-note-title"></h2>
  <div id="mm-note-body"></div>
</div>
<div id="mm-gantt" data-testid="gantt-dock" hidden><div class="g-grip" title="${escapeHtml(VS['g.drag'])}"></div><div class="g-inner" data-testid="gantt-view"></div></div>
<footer id="mm-bottombar">
  <span id="mm-status" title="${escapeHtml(statusText + '\n' + tr('shell.status.weightTip') + '\n' + footerText)}">
    <span class="mm-dot" aria-hidden="true"></span>
    <span class="mm-status-txt"><span id="mm-count">${escapeHtml(statusText)}</span><span class="mm-status-sep"> · </span><span id="mm-export-info">${escapeHtml(footerText)}</span></span>
  </span>
  <span class="spacer"></span>
  <span id="mm-zoombar" data-testid="viewer-zoom-controls">
    <button id="mm-zoom-out" class="bb" type="button" title="${escapeHtml(VS.zoomOutApp)}" aria-label="${escapeHtml(VS.zoomOutApp)}">${IC.minus}</button>
    <button id="mm-zoom-pct" class="bb" type="button" title="${escapeHtml(VS.zoomReset)}" aria-label="100% · ${escapeHtml(VS.zoomReset)}">100%</button>
    <button id="mm-zoom-in" class="bb" type="button" title="${escapeHtml(VS.zoomInApp)}" aria-label="${escapeHtml(VS.zoomInApp)}">${IC.plus}</button>
    <button id="mm-minimap-btn" class="bb" type="button" title="${escapeHtml(VS.minimapToggle)}" aria-label="${escapeHtml(VS.minimapToggle)}" aria-pressed="false">${IC.minimap}</button>
  </span>
  <span id="mm-viewbtns">
    <button id="mm-pan" class="bb" type="button" title="${escapeHtml(VS.panApp)}" aria-label="${escapeHtml(VS.panApp)}" aria-pressed="false">${IC.hand}</button>
    <button id="mm-center" class="bb" type="button" title="${escapeHtml(VS.focusApp)}" aria-label="${escapeHtml(VS.focusApp)}" aria-pressed="false">${IC.focus}</button>
    <button id="mm-fit" class="bb" type="button" title="${escapeHtml(VS.fitApp)}" aria-label="${escapeHtml(VS.fitApp)}">${IC.fit}</button>
    <button id="mm-fullscreen" class="bb" type="button" title="${escapeHtml(VS.fsEnterApp)}" aria-label="${escapeHtml(VS.fsEnterApp)}" aria-pressed="false">${IC.fsEnter}</button>
  </span>
</footer>
<!-- EasyMindMap 생성 파일 · 제목: ${escapeHtml(map.title)} · 내보낸 시각: ${exportedAt}
     아래 메타데이터(#easymindmap-map)로 '새 맵 > 불러오기'에서 편집 가능하게 복원됩니다 -->
<script type="application/json" id="easymindmap-map">${metaJson}</script>
<script>window.__MINDMAP__ = ${json};</script>${shared.sharedCount ? `\n<script>${SHARED_VIEWER_ASSET_BOOTSTRAP}</script>` : ''}
<script>window.__MM_L__ = ${stringsJson};</script>
<script>window.__MM_IC__ = ${icJson};</script>
<script>${VIEWER_JS}</script>${hostSlots ? `\n<script>${HOST_SLOTS_JS}</script>` : ''}
</body>
</html>`;
}

function safeName(s: string, fallback: string): string {
  const cleaned = s.replace(/[\\/:*?"<>|]/g, '_').trim();
  return cleaned || fallback;
}

function collectAttachments(nodes: MindNode[], out: NodeAttachment[]): void {
  for (const n of nodes) {
    if (n.attachments) out.push(...n.attachments);
    collectAttachments(n.children ?? [], out);
  }
}

export interface ExportPackage {
  fileName: string;
  blob: Blob;
  // how many attachments were packaged into files/ vs left as external links
  packaged: number;
  external: number;
}

// fetch(data:...) may decode and allocate before exposing a response stream.
// Count decoded bytes first, without constructing a URL, decoded string or buffer.
function preflightMixedSource(source: string, remaining: number): void {
  if (!/^data:/i.test(source)) {
    // Do not let the URL parser normalize whitespace/control characters in a
    // disguised data scheme into an eager inline decode.
    if (!/^(?:https?:\/\/|blob:|\/(?!\/))/i.test(source)) throw new Error('RESOURCE_UNAVAILABLE');
    return;
  }
  const comma = source.indexOf(',');
  if (comma < 5 || comma > 512) throw new Error('RESOURCE_UNAVAILABLE');
  const header = source.slice(5,comma);
  if (/[^\x21-\x7e]/.test(header)) throw new Error('RESOURCE_UNAVAILABLE');
  const length = source.length - comma - 1;
  if (/;base64$/i.test(header)) {
    // Strict padded base64 in mixed packages. The size test comes before
    // slicing or validating a potentially enormous payload.
    if (length > Math.ceil(remaining/3)*4) throw new Error('PROTECTED_ASSET_LIMIT');
    if (length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(source.slice(comma+1))) throw new Error('RESOURCE_UNAVAILABLE');
    const bytes = length/4*3 - (source.endsWith('==') ? 2 : source.endsWith('=') ? 1 : 0);
    if (bytes > remaining) throw new Error('PROTECTED_ASSET_LIMIT');
    return;
  }
  if (length > remaining*3) throw new Error('PROTECTED_ASSET_LIMIT');
  let bytes = 0;
  for (let i=comma+1; i<source.length; i++) {
    const c = source.charCodeAt(i);
    if (c === 37) {
      if (i+2 >= source.length || !/^[0-9a-f]{2}$/i.test(source.slice(i+1,i+3))) throw new Error('RESOURCE_UNAVAILABLE');
      i += 2; bytes++;
    } else if (c < 128) bytes++;
    else if (c < 2048) bytes += 2;
    else if (c >= 0xd800 && c <= 0xdbff && source.charCodeAt(i+1) >= 0xdc00 && source.charCodeAt(i+1) <= 0xdfff) { bytes += 4; i++; }
    else bytes += 3;
    if (bytes > remaining) throw new Error('PROTECTED_ASSET_LIMIT');
  }
}

// Builds the export payload. With no attachments this is the single
// standalone .html; with attachments it is a .zip whose unzipped layout is
//   맵제목.html
//   files/<첨부파일들>          ← the HTML links to them via ./files/…
// (browsers cannot write into a disk folder directly, so the folder ships
// inside the zip). Attachments whose bytes cannot be fetched (e.g. CORS or
// dead URL) stay as external links in the HTML instead of files/ entries.
export async function buildExportPackage(
  map0: SampleMap,
  mapLayoutType?: LayoutType,
  spacing?: LayoutSpacing,
  // 내보낼 때의 에디터 테마가 다크인지 — 뷰어가 이 모드로 열린다
  dark?: boolean,
  /**
   * ★ **첨부를 가져오는 다른 길** (2026-09-27, 27b §8.2.1 8단계).
   *
   * 없으면 예전 그대로 **내 로그인**으로 받는다. 주어지면 그 길로만 받는다 —
   * **맵을 산 사람**은 그 맵의 주인이 아니라서 내 로그인으로는 열리지 않고,
   * 대신 열쇠로 여는 문이 있다(그 판정은 유료 모듈이 한다).
   *
   * 파는 쪽이 자기 내보내기를 따로 쓰지 않게 하려고 **여기 한 자리만** 연다.
   * 두 벌이 되면 한쪽만 고쳐져 "산 사람의 파일에서만 깨지는" 날이 온다.
   */
  fetchBytes?: AttachmentBytesFetcher,
): Promise<ExportPackage> {
  // 우리 저장소 사진을 **먼저** 되받아 data URL 로 되돌린다 (B16 ② 슬라이스 1).
  // **첨부가 하나도 없는 경로(아래 조기 반환)에서도** 사진은 있을 수 있으므로
  // 여기서 한다 — 그 아래에 두면 사진만 있는 맵이 서버 URL 로 나간다.
  const guard = captureExportGuard(map0);
  map0 = structuredClone(map0);
  const attachments: NodeAttachment[] = [];
  // 루트 노드의 첨부도 패키징한다 (2026-08-02: branches만 걷어 루트 첨부가
  // files/ 에 안 들어가고 세션이 끝나면 죽는 blob: URL로 남던 버그)
  if (map0.root.attachments) attachments.push(...map0.root.attachments);
  collectAttachments(map0.branches, attachments);
  for (const c of map0.centers ?? []) {
    if (c.root.attachments) attachments.push(...c.root.attachments);
    collectAttachments(c.branches, attachments);
  }

  const hasLocal = attachments.some(a => hasLocalScheme(a.url));
  // This legacy callback returns an already-materialized byte array and has no
  // budget parameter. Mixed exports require the bounded default reader.
  if (hasLocal && fetchBytes) throw new Error('LOCAL_EXPORT_REQUIRES_BOUNDED_LOADER');
  const budget = {remaining:20*1024*1024, guard};
  const srvImg = await fetchServerImageDataUrls(map0, fetchBytes, hasLocal ? budget : undefined);
  guard();
  // Mermaid·HTML 코드 블록을 먼저 그려 둔다 — 그래야 크기와 그림이 파일에 실린다 (2026-10-28)
  await prepareCodeRenders(map0);
  guard();
  const map = srvImg.inlined ? withInlinedImages(map0, (s) => srvImg.bySrc.get(s)) : map0;

  const title = safeName(map.title, 'mindmap');

  if (attachments.length === 0) {
    const html = buildStandaloneHtml(map, mapLayoutType, undefined, spacing, undefined, dark);
    return {
      fileName: emmHtmlFileName(title),
      blob: new Blob([html], { type: 'text/html;charset=utf-8' }),
      packaged: 0,
      external: srvImg.failed,
    };
  }

  // Fetch each attachment; successes go into files/, failures stay external.
  const hrefById = new Map<string, string>();
  // ≤2MB 첨부는 메타데이터에 data URL로 인라인 — 단일 HTML만으로도
  // '새 맵 > 불러오기'에서 첨부까지 복원된다 (mapMeta.ts)
  const inlineById = new Map<string, string>();
  const files: ZipEntry[] = [];
  const usedNames = new Set<string>();
  let remaining = budget.remaining;
  for (const att of attachments) {
    if (!att.url) continue;
    try {
      let bytes: Uint8Array;
      const srvId = serverAttachmentId(att.url);
      if (hasLocalScheme(att.url)) { bytes = (await readLocalAttachmentBytes(att.url, remaining)).bytes; guard(); }
      else if (fetchBytes && srvId) {
        // 산 사람의 길 — 열쇠로 연다 (위 `fetchBytes` 주석)
        const got = await fetchBytes(srvId);
        guard();
        if (!got) throw new Error('열쇠로 받지 못했다');
        bytes = got.bytes;
      } else {
        // 서버 첨부(B9)는 인증 토큰을 붙여 받아온다 — 그 외 URL 은 그대로
        const source = await attachmentFetchUrl(att.url); guard();
        if (hasLocal) preflightMixedSource(source, remaining);
        const res = await fetch(source); guard();
        if (!res.ok) throw new Error(String(res.status));
        bytes = hasLocal ? await boundedExportBytes(res,remaining,guard) : new Uint8Array(await res.arrayBuffer());
        guard();
      }
      if (hasLocal && (remaining -= bytes.length) < 0) throw new Error('PROTECTED_ASSET_LIMIT');
      if (bytes.length <= INLINE_ATTACHMENT_LIMIT) {
        inlineById.set(att.id, bytesToDataUrl(bytes, att.name));
      }

      let name = safeName(att.name, att.id);
      if (usedNames.has(name)) {
        const dot = name.lastIndexOf('.');
        const stem = dot > 0 ? name.slice(0, dot) : name;
        const ext = dot > 0 ? name.slice(dot) : '';
        let i = 2;
        while (usedNames.has(`${stem}-${i}${ext}`)) i += 1;
        name = `${stem}-${i}${ext}`;
      }
      usedNames.add(name);

      files.push({ path: `files/${name}`, data: bytes });
      hrefById.set(att.id, `files/${name}`);
    } catch (error) {
      guard();
      if (hasLocal) throw error; // No partial mixed/local archive on any failure.
      // leave as external link (original URL) in the HTML
    }
  }

  guard();
  const metaMap = withInlinedAttachments(map, (id) => inlineById.get(id));
  const html = buildStandaloneHtml(
    map, mapLayoutType, (id) => hrefById.get(id), spacing, metaMap, dark);

  if (files.length === 0) {
    // nothing could be packaged — fall back to the single HTML
    return {
      fileName: emmHtmlFileName(title),
      blob: new Blob([html], { type: 'text/html;charset=utf-8' }),
      packaged: 0,
      // 사진을 못 받아 온 것도 함께 센다 (B16 ②)
      external: attachments.length + srvImg.failed,
    };
  }

  const entries: ZipEntry[] = [
    { path: emmHtmlFileName(title), data: new TextEncoder().encode(html) },
    ...files,
  ];

  return {
    fileName: `${title}.zip`,
    blob: new Blob([buildZip(entries) as BlobPart], { type: 'application/zip' }),
    packaged: files.length,
    external: attachments.length - files.length + srvImg.failed,
  };
}

// Triggers a browser download: single .html, or .zip(맵.html + files/…)
// when the map has attachments.
export async function downloadMapAsHtml(
  map: SampleMap,
  mapLayoutType?: LayoutType,
  spacing?: LayoutSpacing,
  // 내보낼 때의 에디터 테마가 다크인지 — 뷰어가 이 모드로 열린다
  dark?: boolean,
): Promise<ExportPackage> {
  const guard = captureExportGuard(map);
  const pkg = await buildExportPackage(map, mapLayoutType, spacing, dark);
  guard();
  const url = URL.createObjectURL(pkg.blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = pkg.fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  // packaged/external 카운트 — 호출부(툴바)가 "원본 없는 첨부 N개 제외"
  // 안내를 띄우는 데 쓴다 (2026-08-02: 묵묵한 html 폴백이 사용자를
  // 놀라게 했다 — 저장 후 다시 연 맵의 blob: 첨부가 그랬다).
  return pkg;
}

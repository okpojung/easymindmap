// NodeRenderer — renders a single node as an SVG <g> group.
// Includes: selection glow, drop-target highlight, soft-lock border, body shape
// (7 shapeType variants), branch icon, wrapped text, tag chips (via
// NodeTagChips), content indicators (note / link / attachment), collapse toggle,
// inline text edit, soft-lock editor label.

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { directOpenKind } from '@/utils/directOpen';
import { firstHttpLink } from '@emm/login-link';
import { varSegs, varQueryAt, varSuggestions, type VarSeg } from '@/utils/variables/varUi';
import { createPortal } from 'react-dom';
import type { ThemeTokens, ThemeName } from '@/components/design-tokens/theme';
import type { LaidOutNode } from '@/layout/types';
import type { TextAlign, ShapeType } from '@/editor/__samples__/types';
import type { Collaborator } from '@/editor/__samples__/types';
import { useDocumentStore, findNodeInMap } from '@/stores/documentStore';
import { useEditorUiStore } from '@/stores/editorUiStore';
import { useInteractionStore } from '@/stores/interactionStore';
import { readableTextOn } from './resolveNodeColors';
import { resolveNodePaint } from './resolveNodePaint';
import { adaptColorOn } from '@/editor/inspector-panels/colorUtils';
import { TableCellBorder } from './TableCellBorder';
import { copyTable } from '@/utils/copyTable';
import { NodeTagChips } from './NodeTagChips';
import { COLLAB_PRESENCE_UI } from '@/config/featureFlags';
import { nodeContentIndicators, isNoteKind, nodeSizingOpts, type ContentKind } from './nodeContent';
import { IndicatorGlyph, NoteTypeGlyph } from './IndicatorGlyph';
import { openMapInNewTab } from '@/services/cloud/mapSession';
import { useLinkedMapStore } from '@/stores/linkedMapStore';
import {
  layoutInlineImages,
  levelFontFamily,
  levelFontSize,
  levelShape,
  levelTextAlign,
  scaleNodeImage,
  sizeNodeForText,
  CYLINDER_CAP,
  nodePadX,
  manualWidthOf,
  NO_SHAPE_PAD_X,
  NO_SHAPE_PAD_Y,
} from './sizeNodeForText';
import { noShapeUnderlineWidth } from './noShapeNode';
import { parseMdTable, parseMdTables, cellLineY, cellLines, rowTop, MD_TABLE_CELL_PAD_X, MD_TABLE_COPY_STRIP } from './mdTable';
import { parseMdCodes, MD_CODE_PAD_X, MD_CODE_PAD_Y } from './mdCode';
import { blockGaps, layoutNodeBlocks } from './nodeBlocks';
import { gridXAttr } from '@/utils/monoGrid';
import {
  parseInlineMarks,
  parseInlineMarksWithState,
  toggleMarkRange,
  isInsideOpenFence,
  CODE_BG,
  CODE_TEXT,
  CODE_FONT,
  type MarkState,
} from './inlineMarks';
import { CodeBlockDialog, spliceCodeBlock, replaceCodeBlock } from './CodeBlockDialog';
import { useCodeRenderEpoch } from './useCodeRenderEpoch';
import { htmlBlockDoc } from './codeRender';
import { TableDialog, spliceMdTable, replaceMdTable, buildMdTable } from './TableDialog';
import {
  computeNodeChecks,
  checkGlyphW,
  toggleCheckInText,
  toggleCheckMarker,
} from './mdCheck';
import { measureTextPx } from './textMeasure';
import { MarkToolbar } from './MarkToolbar';
import { EditPreviewBackdrop } from './EditPreviewBackdrop';
import { useViewportStore } from '@/stores/viewportStore';
import { isPhoneLayoutNow } from '@/hooks/useViewport';
import { setHistoryPaused } from '@/stores/documentStore';
import { extractClipboardImage } from '@/utils/clipboardImage';
import { NodeEditContextMenu, NodeCharacterDialog } from './NodeEditTools';
import { nodeEditPasteSource, readNodeEditClipboard, spliceNodeEditText, type PasteData } from './nodeEditClipboard';
import { openAttachment } from '@/utils/openAttachment';
import { isMarkdownName } from '@/utils/mdEditorUrl';
import { MarkdownFileGlyph } from '@/components/icons/MarkdownFileIcon';
import { extractArticleContent, probeArticleImages } from '@/utils/articleContent';
import { useImageSrcResolver } from '@/utils/imageSrc';
import { useTr } from '@/i18n';
import { projectChips } from './projectTags';
import { nodeOverhang } from '@/layout/tagOverhang';

type RenderableNode = LaidOutNode & {
  textAlign?: TextAlign;
};

interface Props {
  editingPolicy?: { mode: 'basic' | 'full'; readOnly: boolean };
  n: RenderableNode;
  t: ThemeTokens;
  selected: boolean;
  // 검색 결과로 강조 표시 (노란 채움 + 붉은 테두리)
  searchHit?: boolean;
  dropTarget?: boolean;
  // 노드 id 를 받는다 — 캔버스가 노드마다 새 클로저를 만들지 않고 **같은
  // 함수 하나**를 넘길 수 있어야 memo 가 산다 (2026-09-30, 2,847노드 맵)
  onSelect: (id: string) => void;
  onHover?: (id: string | null) => void;
  onOpenPopover?: (nodeId: string, kind: ContentKind) => void;
  /** 바로 열기 노드를 눌렀다 — 캔버스가 열기로 판정해 열었으면 true (끌기·붓·연결 모드 등은 false = 선택) */
  onDirectOpen?: (nodeId: string, e: ReactMouseEvent) => boolean;
  collabs: Collaborator[];
}

/** 그림을 도형 안으로 오리는 도형 — 다각형·타원 하나로 그려지는 것만 (원통·가로 원통은 <g> 라 clipPath 에 못 넣는다) */
const CLIP_SHAPES = new Set<string>(['ellipse', 'diamond', 'hexagon', 'parallelogram', 'arrow-left', 'arrow-right', 'offpage', 'document', 'pentagon', 'house', 'card', 'stored-data', 'tape', 'star']);

// Returns the SVG body element for the given shape, sized to the node box.
function NodeShape({
  shape,
  n,
  fill,
  stroke,
  strokeWidth,
  dash,
  filter,
}: {
  shape: ShapeType;
  n: RenderableNode;
  fill: string;
  stroke: string;
  strokeWidth: number;
  dash?: string;
  filter?: string;
}) {
  const x0 = n.x - n.w / 2;
  const y0 = n.y - n.h / 2;
  const x1 = n.x + n.w / 2;
  const y1 = n.y + n.h / 2;
  const common = {
    fill,
    stroke,
    strokeWidth,
    strokeDasharray: dash,
    filter,
  };

  // 도형 없음 — 아무것도 그리지 않는다. 노드 자체는 그대로라 선택
  // 점선·연결선·＋버튼·접기 칩은 모두 따로 그려지므로 영향이 없다.
  if (shape === 'none') return null;

  if (shape === 'ellipse') {
    return <ellipse cx={n.x} cy={n.y} rx={n.w / 2} ry={n.h / 2} {...common} />;
  }
  if (shape === 'diamond') {
    return (
      <polygon points={`${n.x},${y0} ${x1},${n.y} ${n.x},${y1} ${x0},${n.y}`} {...common} />
    );
  }
  if (shape === 'hexagon') {
    // 가로로 긴 육각형 — 좌우 꼭짓점이 45° 로 빠진다 (2026-10-23 사용자 요청, 첨부 그림)
    const i = Math.min(n.h / 2, n.w * 0.25);
    return (
      <polygon
        points={`${x0 + i},${y0} ${x1 - i},${y0} ${x1},${n.y} ${x1 - i},${y1} ${x0 + i},${y1} ${x0},${n.y}`}
        {...common}
      />
    );
  }
  if (shape === 'parallelogram') {
    const s = Math.min(20, n.w * 0.16);
    return (
      <polygon
        points={`${x0 + s},${y0} ${x1},${y0} ${x1 - s},${y1} ${x0},${y1}`}
        {...common}
      />
    );
  }
  if (shape === 'arrow-left') {
    // ◀ 왼쪽 화살표 — 촉이 왼쪽 중앙, 몸통은 오른쪽
    const a = Math.min(26, n.w * 0.24);
    return (
      <polygon
        points={`${x0},${n.y} ${x0 + a},${y0} ${x1},${y0} ${x1},${y1} ${x0 + a},${y1}`}
        {...common}
      />
    );
  }
  if (shape === 'arrow-right') {
    // ▶ 오른쪽 화살표 — 촉이 오른쪽 중앙
    const a = Math.min(26, n.w * 0.24);
    return (
      <polygon
        points={`${x1},${n.y} ${x1 - a},${y1} ${x0},${y1} ${x0},${y0} ${x1 - a},${y0}`}
        {...common}
      />
    );
  }
  if (shape === 'cylinder') {
    // ⛁ 원통 — 위 뚜껑 타원 + 몸통 + 아래 볼록 바닥
    const ry = Math.min(CYLINDER_CAP / 2, n.h * 0.18);
    return (
      <g>
        <path
          d={`M ${x0} ${y0 + ry} V ${y1 - ry} A ${n.w / 2} ${ry} 0 0 0 ${x1} ${y1 - ry} V ${y0 + ry}`}
          {...common}
        />
        <ellipse cx={n.x} cy={y0 + ry} rx={n.w / 2} ry={ry} {...common} />
      </g>
    );
  }
  if (shape === 'offpage') {
    // ⬟ 페이지 연결자 — 위는 사각, 아래는 가운데로 모이는 뾰족한 끝 (순서도, 2026-10-23)
    const d = Math.min(n.h * 0.35, n.w * 0.5);
    return (
      <polygon points={`${x0},${y0} ${x1},${y0} ${x1},${y1 - d} ${n.x},${y1} ${x0},${y1 - d}`} {...common} />
    );
  }
  if (shape === 'document') {
    // 문서 — 아래 변이 물결 (순서도, 2026-10-23)
    const a = Math.min(8, n.h * 0.14);
    return (
      <path
        d={`M ${x0} ${y0} H ${x1} V ${y1 - 1.6 * a} C ${x1 - n.w * 0.3} ${y1 - 3.4 * a} ${x0 + n.w * 0.45} ${y1 + 1.6 * a} ${x0} ${y1 - 0.2 * a} Z`}
        {...common}
      />
    );
  }
  if (shape === 'pentagon') {
    // ⬠ 정오각형을 상자에 맞춰 늘림 — 꼭짓점이 위, 바닥이 평평
    const px = (u: number) => x0 + n.w * u, py = (v: number) => y0 + n.h * v;
    return (
      <polygon points={`${px(0.5)},${py(0)} ${px(1)},${py(0.382)} ${px(0.809)},${py(1)} ${px(0.191)},${py(1)} ${px(0)},${py(0.382)}`} {...common} />
    );
  }
  if (shape === 'house') {
    // 집 모양 — 위로 뾰족한 오각형 (2026-10-23)
    const d = Math.min(n.h * 0.35, n.w * 0.5);
    return <polygon points={`${n.x},${y0} ${x1},${y0 + d} ${x1},${y1} ${x0},${y1} ${x0},${y0 + d}`} {...common} />;
  }
  if (shape === 'card') {
    // 카드 — 왼쪽 위 모서리를 비스듬히 자른 사각형
    const k = Math.min(n.h * 0.35, 16);
    return <polygon points={`${x0 + k},${y0} ${x1},${y0} ${x1},${y1} ${x0},${y1} ${x0},${y0 + k}`} {...common} />;
  }
  if (shape === 'stored-data') {
    // 저장 데이터 — 왼쪽은 바깥으로 볼록, 오른쪽은 안으로 오목
    const k = Math.min(14, n.w * 0.15);
    return <path d={`M ${x0 + k} ${y0} L ${x1} ${y0} Q ${x1 - k} ${n.y} ${x1} ${y1} L ${x0 + k} ${y1} Q ${x0 - k} ${n.y} ${x0 + k} ${y0} Z`} {...common} />;
  }
  if (shape === 'tape') {
    // 종이 테이프 — 위아래 변이 물결
    const a = Math.min(7, n.h * 0.15);
    return (
      <path
        d={`M ${x0} ${y0 + a} C ${x0 + n.w / 3} ${y0 - a} ${x0 + (2 * n.w) / 3} ${y0 + 3 * a} ${x1} ${y0 + a} L ${x1} ${y1 - a} C ${x0 + (2 * n.w) / 3} ${y1 + a} ${x0 + n.w / 3} ${y1 - 3 * a} ${x0} ${y1 - a} Z`}
        {...common}
      />
    );
  }
  if (shape === 'drum') {
    // 가로 원통 — 왼쪽은 둥근 끝, 오른쪽은 마구리 타원이 보인다
    const rx = Math.min(10, n.w * 0.12), ry = n.h / 2;
    return (
      <g>
        <path d={`M ${x0 + rx} ${y0} H ${x1 - rx} A ${rx} ${ry} 0 0 1 ${x1 - rx} ${y1} H ${x0 + rx} A ${rx} ${ry} 0 0 1 ${x0 + rx} ${y0} Z`} {...common} />
        <ellipse cx={x1 - rx} cy={n.y} rx={rx} ry={ry} {...common} />
      </g>
    );
  }
  if (shape === 'star') {
    // ★ 5각 별 — 박스에 맞춰 늘린 별 (텍스트는 중앙)
    const pts: string[] = [];
    for (let i = 0; i < 10; i++) {
      const ang = -Math.PI / 2 + (i * Math.PI) / 5;
      const k = i % 2 === 0 ? 1 : 0.45;
      pts.push(`${n.x + Math.cos(ang) * (n.w / 2) * k},${n.y + Math.sin(ang) * (n.h / 2) * k}`);
    }
    return <polygon points={pts.join(' ')} {...common} />;
  }

  // rect family
  if (n._tableCell && dash) return <>
    <rect x={x0} y={y0} width={n.w} height={n.h} fill={fill} stroke="none" />
    <TableCellBorder x={x0} y={y0} w={n.w} h={n.h} border={stroke} strokeWidth={strokeWidth} dash={dash} />
  </>;
  const rx = n._tableCell ? 0 : shape === 'rectangle' ? 2 : shape === 'pill' ? n.h / 2 : n.depth === 0 ? 14 : 10;
  return <rect x={x0} y={y0} width={n.w} height={n.h} rx={rx} {...common} />;
}

/**
 * ★ **memo** (2026-09-30 사용자 보고: 2,847노드 맵을 불러온 뒤 한참 편집이 안 된다).
 * 캔버스는 pan·선택·안내 문구 하나에도 다시 렌더되는데, 그때마다 노드 2,847개가
 * 전부 다시 그려졌다(계측: 불러오기 한 번에 노드 렌더 37,032회 = 13벌). props 가
 * 같으면 건너뛴다 — 그래서 캔버스는 onSelect·onOpenPopover 를 노드마다 새로 만들지
 * 않고 안정된 함수 하나를 넘긴다(Canvas.tsx). 안에서 구독하는 스토어 슬라이스
 * (multiSelectedIds·zoom·showTags·hiddenTags)가 바뀔 때는 당연히 다시 그린다.
 */
export const NodeRenderer = memo(NodeRendererImpl);

function NodeRendererImpl({ n, t, selected, searchHit, dropTarget, onSelect, onHover, onOpenPopover, onDirectOpen, collabs, editingPolicy }: Props) {
  const basic = editingPolicy?.mode === 'basic';
  const readOnly = editingPolicy?.readOnly === true;
  // 우리 저장소 사진은 그릴 때 토큰을 붙여야 한다 (B16 ② 슬라이스 2)
  const resolveImgSrc = useImageSrcResolver(!basic);
  const tr = useTr();
  const { colors, fill, border, strokeWidth, dash, innerStrokeWidth } = resolveNodePaint(n, t, { selected, searchHit });
  const updateNodeText = useDocumentStore((state) => state.updateNodeText);
  const removeNodeTag = useDocumentStore((state) => state.removeNodeTag);
  const moveNodeTag = useDocumentStore((state) => state.moveNodeTag);
  const updateNodeProject = useDocumentStore((state) => state.updateNodeProject);
  const updateNodesSize = useDocumentStore((state) => state.updateNodesSize);
  // 다중 선택 중이면 크기 핸들 하나가 **선택된 노드 전부**를 같은 크기로 만든다
  // (2026-09-08 요청: 드래그로 여럿을 고른 뒤 모서리를 끌면 하나만 바뀌었다)
  const multiSelectedIds = useInteractionStore((state) => state.multiSelectedIds);
  const resizeTargets = () =>
    multiSelectedIds.length > 1 && multiSelectedIds.includes(n.id) ? multiSelectedIds : [n.id];
  const setNodeImage = useDocumentStore((state) => state.setNodeImage);
  const setNodeImages = useDocumentStore((state) => state.setNodeImages);
  const zoom = useViewportStore((state) => state.zoom);
  const setEditingNodeId = useInteractionStore((state) => state.setEditingNodeId);
  // 편집창의 초안을 협업이 볼 수 있는 자리에 비춘다 (2026-08-20)
  const setEditingDraft = useInteractionStore((state) => state.setEditingDraft);
  const showTags = useEditorUiStore((state) => state.showTags);
  // 바로 열기 (2027-01-02) — 표식 종류와, 방금 열었던 시각(뒤따르는 더블클릭이 편집을 열지 않게)
  const openKind = basic ? null : directOpenKind(n);
  const clickToOpen = useEditorUiStore((state) => state.clickToOpen);
  const openedAt = useRef(0);

  // 우하단 크기 조절 핸들 드래그 상태
  const resizeRef = useRef<{
    pointerId: number; x: number; y: number; w: number; h: number; moved: boolean;
  } | null>(null);
  const hiddenTags = useEditorUiStore((state) => state.hiddenTags);

  const [editing, setEditing] = useState(false);
  // 편집·저장에 쓰는 원문 — '값으로 보기'면 화면 글자(값)가 아니라 [&변수] 원문 (2026-10-29)
  const srcText = n._rawText ?? n.text;
  // 등록된 변수 이름 — 노드 글자의 [&이름] 칩 색
  const varDefs = useDocumentStore((st) => st.map.settings?.variables);
  const knownVars = useMemo(() => new Set((varDefs ?? []).map((v) => v.name)), [varDefs]);
  const [draftText, setDraftText] = useState(srcText);
  // [& 자동완성 — 편집 중 '[&' 를 치면 등록된 변수 목록 (2026-10-29)
  const [varAc, setVarAc] = useState<{ start: number; end: number; list: string[]; sel: number } | null>(null);
  const pickVar = (name: string) => {
    if (!varAc) return;
    const after = draftText.slice(varAc.end);
    const ins = '[&' + name + (after.startsWith(']') ? '' : ']');
    const next = draftText.slice(0, varAc.start) + ins + after;
    setDraftText(next);
    setEditingDraft({ nodeId: n.id, text: next });
    setVarAc(null);
    // 커서는 다음 그리기 직후(아래 layout effect)에 — rAF 로 미루면 그사이 친 글자가 엉뚱한 자리로 간다
    varCaretRef.current = varAc.start + ins.length + (after.startsWith(']') ? 1 : 0);
  };
  const varCaretRef = useRef<number | null>(null);
  useLayoutEffect(() => {
    const c = varCaretRef.current;
    if (c === null) return;
    varCaretRef.current = null;
    const ta = textareaRef.current;
    if (ta) { ta.focus(); ta.setSelectionRange(c, c); }
  }, [draftText]);
  // 코드 패널 ⧉ 복사 피드백 (1.5s 후 원복)
  const [codeCopied, setCodeCopied] = useState<number | null>(null); // 복사된 코드 블록 순번
  // 표 복사(⧉) 피드백 — 코드 패널 '복사됨 ✓'과 동일 (1.5초)
  const [tableCopied, setTableCopied] = useState<number | null>(null); // 복사된 표 순번
  // 코드 블록 팝업 편집기 — insert: 편집 중 커서 위치에 새 블록 삽입,
  // edit: 기존 블록(첫 펜스)을 언어·코드째 교체
  const [codeDlg, setCodeDlg] = useState<
    { mode: 'insert'; cursor: number } | { mode: 'edit'; index: number } | null
  >(null);
  // blur 핸들러가 최신 팝업 상태를 보게 하는 미러 — 팝업이 여는 blur로
  // 편집이 커밋돼 버리는 경합 방지
  const codeDlgRef = useRef<boolean>(false);
  useEffect(() => { codeDlgRef.current = !!codeDlg; }, [codeDlg]);
  // 표 팝업 편집기 (2026-09-17) — insert: 격자에서 고른 크기의 빈 표를 커서
  // 위치에 넣고 팝업에서 채운다 · edit: 기존 표를 교체. inDraft = 편집 중인
  // 초안(draftText)의 표인지(툴바 ⊞), 저장된 텍스트의 표인지(캔버스 더블클릭)
  const [tableDlg, setTableDlg] = useState<
    { mode: 'insert'; cursor: number; rows: number; cols: number } | { mode: 'edit'; inDraft: boolean; index: number } | null
  >(null);
  const tableDlgRef = useRef<boolean>(false);
  useEffect(() => { tableDlgRef.current = !!tableDlg; }, [tableDlg]);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  type EditTarget = { ta: HTMLTextAreaElement; start: number; end: number; epoch: number };
  type EditTools = EditTarget & { kind: 'menu' | 'characters'; x: number; y: number };
  const [editTools, setEditTools] = useState<EditTools | null>(null);
  const editToolsRef = useRef<EditTools | null>(null);
  const caretRef = useRef<{ ta: HTMLTextAreaElement; caret: number } | null>(null);
  const clipboardRequest = useRef<EditTools | null>(null);
  const [pasteMessage, setPasteMessage] = useState('');
  const updateEditTools = (tools: EditTools | null) => { editToolsRef.current = tools; setEditTools(tools); };
  const validEditTarget = (a: EditTarget) => a.ta === textareaRef.current && a.ta.isConnected && !a.ta.readOnly
    && useInteractionStore.getState().editingNodeId === n.id && useDocumentStore.getState().docEpoch === a.epoch;
  const editTarget = (ta: HTMLTextAreaElement): EditTarget => ({
    ta, start: ta.selectionStart, end: ta.selectionEnd, epoch: useDocumentStore.getState().docEpoch,
  });
  const openEditMenu = (ta: HTMLTextAreaElement, x: number, y: number) => {
    setVarAc(null);
    setPasteMessage('');
    updateEditTools({ ...editTarget(ta), kind: 'menu', x, y });
  };
  const closeEditTools = () => {
    const target = editToolsRef.current;
    if (!target) return;
    if (validEditTarget(target)) {
      target.ta.focus({ preventScroll: true });
      target.ta.setSelectionRange(target.start, target.end);
    }
    clipboardRequest.current = null;
    updateEditTools(null);
  };
  const insertEditText = (target: EditTarget, inserted: string) => {
    const { ta, start, end } = target;
    const next = spliceNodeEditText(ta.value, start, end, inserted);
    setVarAc(null);
    setPasteMessage('');
    if (next.value !== ta.value) {
      caretRef.current = { ta, caret: next.caret };
      setDraftText(next.value);
      setEditingDraft({ nodeId: n.id, text: next.value });
    } else ta.setSelectionRange(next.caret, next.caret);
  };
  useLayoutEffect(() => {
    const next = caretRef.current;
    caretRef.current = null;
    if (next?.ta && next.ta === textareaRef.current) next.ta.setSelectionRange(next.caret, next.caret);
  }, [draftText]);
  // 편집 중 라이브 미리보기 레이어 (B6) — 스크롤 동기화용
  const previewRef = useRef<HTMLDivElement | null>(null);
  // 편집 오버레이 위치 측정용 — 노드 박스와 정확히 일치하는 투명 rect
  const boxRef = useRef<SVGRectElement | null>(null);
  // 편집창은 SVG(foreignObject) 안이 아니라 문서 최상위 HTML 오버레이로
  // 띄운다 — 변환(줌/팬)이 걸린 foreignObject 안 textarea는 Chromium이
  // 선택 좌표를 잘못 계산해 선택이 SVG 문서로 새고(주황 하이라이트),
  // 드래그 선택이 끊기는 버그가 있다. HTML 오버레이에서는 네이티브
  // 선택이 완벽하게 동작한다.
  const [ovr, setOvr] = useState<{
    left: number; top: number; width: number; height: number; k: number;
  } | null>(null);

  useLayoutEffect(() => {
    if (!editing) { setOvr(null); return; }
    const measure = () => {
      const r = boxRef.current?.getBoundingClientRect();
      if (r && r.width > 0) {
        setOvr({ left: r.left, top: r.top, width: r.width, height: r.height, k: r.width / n.w });
      }
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('wheel', measure, true); // 편집 중 줌/팬 대응
    // 손가락 핀치·화면 키보드를 피하려 옮긴 pan 에도 따라간다 (모바일 웹, 2026-10-05) —
    // 캔버스가 새 변환으로 그려진 다음 프레임에 잰다
    let raf = 0;
    const later = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(measure); };
    const unsub = useViewportStore.subscribe((st, prev) => {
      if (st.panX !== prev.panX || st.panY !== prev.panY || st.zoom !== prev.zoom) later();
    });
    const vv = window.visualViewport;
    vv?.addEventListener('resize', later);
    vv?.addEventListener('scroll', later);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('wheel', measure, true);
      cancelAnimationFrame(raf);
      unsub();
      vv?.removeEventListener('resize', later);
      vv?.removeEventListener('scroll', later);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, n.x, n.y, n.w, n.h]);

  /**
   * 편집 중 **살아 있는 높이** (2026-08-09 요청).
   *
   * 예전에는 편집창이 노드 박스 크기에 못 박혀 있어서, 줄이 늘면 내용이
   * 박스를 넘쳐 잘렸다 — 마지막 줄이 2/3만 보이는 증상이 그것이다
   * (`overflow: hidden` + 고정 높이라 반 줄에서 잘린다).
   *
   * 이제 입력할 때마다 **저장 후 노드가 될 크기**를 같은 측정기
   * (sizeNodeForText — 레이아웃이 쓰는 그 함수)로 계산해 편집창을 그만큼
   * 키운다. 폭은 지금 폭으로 고정(manualW)해 글자가 같은 자리에서
   * 줄바꿈되므로, 저장하면 보이던 그대로 굳는다.
   */
  const isRoot = n.depth === 0;
  const isBranch = n.depth === 1;

  const lockedBy = n.locked ? collabs.find((c) => c.editing === n.id) : undefined;
  const allTags = Array.isArray(n.tags) ? n.tags : n.tag ? [n.tag] : [];
  // Only show tags that aren't filtered out in the search panel.
  const tagList = allTags.filter((tg) => !hiddenTags.includes(tg));
  // 프로젝트 태그(📅 @ %) — 일반 태그 앞에 고정 (2026-10-23)
  const projChips = projectChips(n.project);
  const hasTags = tagList.length > 0 || projChips.length > 0;

  // Content indicators (note / link / file / media) — see nodeContent.ts
  const contentIcons = nodeContentIndicators(n);

  const style = n.style ?? {};
  const tableCell = !!n._tableCell;
  const tableBottomReserve = tableCell ? nodeOverhang(n, n.w) : 0;
  const contentPadding = tableCell && style.padding !== 'wide' ? undefined : style.padding;
  // 도형: 노드별 설정 → 레벨 기본 도형(맵 설정) → 둥근
  const shapeSetting: ShapeType =
    tableCell ? 'rectangle' : style.shapeType ?? (levelShape(n.depth) as ShapeType | undefined) ?? 'rounded';
  // **검색 결과일 때는 '도형 없음'이어도 박스를 그린다** — 검색 강조가
  // 노란 채움 + 붉은 테두리라, 도형을 안 그리면 강조가 통째로 안 보인다.
  const shape: ShapeType =
    searchHit && shapeSetting === 'none' ? 'rounded' : shapeSetting;
  const noShape = shapeSetting === 'none';
  // 별·다이아몬드 같은 도형에 그림을 넣으면 그림을 **도형 안으로 오린다** (2026-11-01 사용자 요청 —
  // 그림이 사각형으로 도형 위를 덮어 꼭짓점만 삐져나왔다). 사각형 계열·원통은 그대로.
  const clipId = CLIP_SHAPES.has(shape) ? 'mmclip-' + n.id.replace(/[^A-Za-z0-9_-]/g, '_') : null;
  const clipAttr = clipId ? 'url(#' + clipId + ')' : undefined;
  // 원통: 글자·아이콘을 뚜껑 아래 몸통 가운데로 (sizeNodeForText.CYLINDER_CAP 만큼 키운 높이)
  const capShift = shapeSetting === 'cylinder' ? CYLINDER_CAP / 2 : 0;

  // 검색 강조(노란 채움) 위에서는 항상 진한 글자 — 다크 모드에서 밝은
  // 글자가 노란 배경에 묻혀 안 보이던 문제 (라이트/다크 공통 고정색)
  // 사용자 지정 색이 있는 노드는 라이트/다크 전환에도 글자색 불변:
  // 글자색 지정 = 그대로, 채움색만 지정 = 채움 밝기에 맞는 고정색.
  // **도형이 없으면 글자가 캔버스 배경 위에 놓인다.** 채움색에서 유도한
  // 색(readableTextOn)이나 도형 위에 맞춘 팔레트 색(colors.text)을 그대로
  // 쓰면 다크 모드에서 배경에 묻힌다 — 테마 본문색이 두 모드 모두 안전하다.
  const textColor = searchHit
    ? '#1F1B16'
    : (style.textColor ??
       // 배경색 없음('transparent')은 도형 없음처럼 캔버스 위 글자 — 본문 글자색
       (noShape || style.fillColor === 'transparent'
         ? t.text
         : style.fillColor ? readableTextOn(style.fillColor) : colors.text));

  // 인라인 글자색(<span style="color:#…">)은 이 노드의 실제 바탕 위에서 읽히도록 보정 — 도형 없음·투명이면 캔버스 바탕
  const inlineBg = noShape || fill === 'transparent' ? t.canvas : fill;
  const inlineColor = (c: string | undefined) => adaptColorOn(c, inlineBg);

  const lines = n._lines || String(n.text || '').split('\n');
  const lineHeight = n._lineHeight ?? (n.depth === 0 ? 24 : 18);
  const fontSize = style.fontSize ?? n._fontSize ?? levelFontSize(n.depth);
  const fontWeight =
    style.fontWeight === 'bold'
      ? 700
      : style.fontWeight === 'normal'
        ? 400
        : (n._fontWeight ?? (n.depth === 0 ? 700 : n.depth === 1 ? 600 : 500));
  const fontStyle = style.fontStyle ?? 'normal';
  // 맵 설정(레벨별 폰트)의 글꼴 — 없으면 상위(문서 기본) 글꼴 상속
  const fontFamily = levelFontFamily(n.depth) ?? 'inherit';
  const strike = !!style.strike;
  const underline = !!style.underline;
  const highlight = !!style.highlight;

  // 노드 텍스트 속 Markdown 코드 펜스/표 — sizeNodeForText와 같은 측정으로
  // 그린다. (lines에는 코드·표를 제외한 텍스트만 들어 있다 — 리치 노드 P1)
  // 표·코드 블록 전부 (원문 순서, 2026-09-22 nodeBlocks)
  // Mermaid·HTML 그림이 새로 그려지면 다시 잰다 (2026-10-28)
  const codeEpoch = useCodeRenderEpoch();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  // 손으로 폭을 정한 노드 — 그림을 그 폭에 맞춘다 (sizeNodeForText 와 같은 식)
  const fitManualW = manualWidthOf(tableCell ? n.w : n.sizeW);
  const fitW = fitManualW ? fitManualW - nodePadX(n.depth, noShape, contentPadding) * 2 - MD_CODE_PAD_X * 2 : undefined;
  const nodeBlocks = useMemo(() => layoutNodeBlocks(String(n.text || ''), fontSize, fitW), [n.text, fontSize, codeEpoch, fitW]);
  // 체크리스트 항목(- [x] …) — sizeNodeForText가 마커를 뗀 것과 같은
  // 수동 줄 목록을 재구성해 래핑 줄 범위를 얻는다 (리치 노드 P2)
  const glyphW = checkGlyphW(fontSize);
  const nodeChecks = useMemo(() => {
    const plainText = nodeBlocks ? nodeBlocks.plainText : String(n.text || '');
    const manualLines = nodeBlocks && plainText === '' ? [] : plainText.split('\n');
    return computeNodeChecks(
      manualLines,
      n._manualStarts,
      (n._lines || String(n.text || '').split('\n')).length,
    );
  }, [n.text, nodeBlocks, n._manualStarts, n._lines]);

  // Icon can be shown on any node (not only branches), on the left or right.
  const hasIcon = !!n.icon;
  const iconSide: 'left' | 'right' = n.iconSide ?? 'left';
  // 도형 없음은 박스가 글자에 딱 맞으므로(sizeNodeForText NO_SHAPE_PAD_X) 아이콘·글자를 박스 끝에 붙인다
  const iconX = iconSide === 'right'
    ? n.x + n.w / 2 - (noShape ? 4 + NO_SHAPE_PAD_X : 16)
    : n.x - n.w / 2 + (noShape ? NO_SHAPE_PAD_X : 12);
  const sidePad = noShape ? NO_SHAPE_PAD_X : 14;

  // 정렬: 노드별 설정 → 레벨 기본 맞춤(맵 설정) → 중앙
  const textAlign: TextAlign = n.textAlign ?? levelTextAlign(n.depth) ?? (tableCell ? 'left' : 'center');
  const textAnchor =
    textAlign === 'right' ? 'end' : textAlign === 'center' ? 'middle' : 'start';
  // 중앙 정렬은 박스 중앙이 아니라 "텍스트가 실제로 쓸 수 있는 띠"
  // (왼쪽 아이콘 영역과 오른쪽 인디케이터 영역을 뺀 구간)의 중앙에 놓는다
  // — 박스 중앙 기준으로 두면 긴 줄이 아이콘/인디케이터와 겹친다.
  const indicatorReserve = contentIcons.length > 0
    ? contentIcons.length * (fontSize + 5) + 4
    : 0;
  const iconLeftPad = hasIcon && iconSide === 'left' ? (n.depth === 1 ? 22 : 20) : 0;
  const iconRightPad = hasIcon && iconSide === 'right' ? 22 : 0;
  const textX =
    textAlign === 'right'
      ? n.x + n.w / 2 - sidePad - indicatorReserve - iconRightPad
      : textAlign === 'center'
        ? n.x + (iconLeftPad - iconRightPad - indicatorReserve) / 2
        : n.x - n.w / 2 + sidePad + (hasIcon && iconSide === 'left' ? 24 : 0);

  // 편집 중 기사 붙여넣기로 들어온 인라인 사진 대기 목록 — 저장 시 반영,
  // 취소 시 폐기 (원문 위치 afterLine 포함)
  const pendingImgsRef = useRef<
    { src: string; w: number; h: number; afterLine: number }[] | null
  >(null);

  const applyNodePaste = (target: EditTarget, data: PasteData, plainOnly: boolean) => {
    if (!validEditTarget(target)) return false;
    const { text, html, table, bitmap } = nodeEditPasteSource(data, plainOnly);
    const art = html ? extractArticleContent(html) : null;
    if (art?.images.length) {
      const before = target.ta.value.slice(0, target.start);
      const base = before.split('\n').length - 1;
      if (art.text) insertEditText(target, art.text);
      const withBase = (
        imgs: { src: string; w: number; h: number; afterLine: number }[],
      ) => imgs.map((im) => ({ ...im, afterLine: im.afterLine + base }));
      let initialMapped:
        { src: string; w: number; h: number; afterLine: number }[] = [];
      const initial = probeArticleImages(art.images, (resolved) => {
        if (useDocumentStore.getState().docEpoch !== target.epoch) return;
        // 내장(다운로드)·실측 완료 — 아직 편집 중이면 대기 목록
        // 갱신, 이미 저장됐으면 노드의 해당 사진을 교체.
        // (내장되면 src가 data URL로 바뀌므로 원래 URL 목록
        // initialMapped와 짝을 맞춰 찾는다)
        const mapped = withBase(resolved);
        if (pendingImgsRef.current) {
          // 같은 편집 중 이전 붙여넣기분은 보존하고 이번 것만 교체
          pendingImgsRef.current = pendingImgsRef.current.map((ci) => {
            const idx = initialMapped.findIndex(
              (mm) => mm.src === ci.src && mm.afterLine === ci.afterLine,
            );
            return idx >= 0 ? mapped[idx] : ci;
          });
          return;
        }
        const cur = findNodeInMap(
          useDocumentStore.getState().map, n.id,
        )?.images;
        if (!cur) return;
        setNodeImages(n.id, cur.map((ci) => {
          const idx = initialMapped.findIndex(
            (mm) => mm.src === ci.src && mm.afterLine === ci.afterLine,
          );
          return idx >= 0 ? mapped[idx] : ci;
        }));
      });
      initialMapped = withBase(initial);
      pendingImgsRef.current = [
        ...(pendingImgsRef.current ?? []),
        ...initialMapped,
      ];

      return true;
    }
    const inserted = (table ? art?.text || text : text || art?.text) ?? '';
    if (inserted) {
      if (!basic || spliceNodeEditText(target.ta.value, target.start, target.end, inserted).value.length <= 2000) {
        insertEditText(target, inserted);
      }
      return true;
    }
    if (!bitmap) return false;
    return extractClipboardImage(data, (img) => {
      if (useDocumentStore.getState().docEpoch === target.epoch) setNodeImage(n.id, img);
    }, { allowHtml: false }) === 'file';
  };

  const pasteFromMenu = async (target: EditTools, plainOnly: boolean) => {
    if (!validEditTarget(target) || clipboardRequest.current) return;
    clipboardRequest.current = target;
    try {
      const data = await readNodeEditClipboard(navigator.clipboard, plainOnly);
      if (editToolsRef.current !== target || !validEditTarget(target)) return;
      closeEditTools();
      if (!applyNodePaste(target, data, plainOnly)) {
        setPasteMessage(tr(plainOnly ? 'editor.nodeEdit.noText' : 'editor.nodeEdit.emptyClipboard'));
      }
    } catch {
      if (editToolsRef.current !== target || !validEditTarget(target)) return;
      closeEditTools();
      setPasteMessage(tr(plainOnly ? 'editor.nodeEdit.clipboardPlainBlocked' : 'editor.nodeEdit.clipboardBlocked'));
    } finally {
      if (clipboardRequest.current === target) clipboardRequest.current = null;
    }
  };

  const startEdit = () => {
    if (readOnly) return;
    // 접어 둔 그림 노드 — 지금 글은 종류 이름("Image, Mermaid")뿐이다. 그대로 고치면 내용이
    // 그 이름으로 덮인다. 먼저 펼친다 (다시 더블클릭하면 원래 내용으로 고친다) — 2026-10-28
    if (n._mediaFolded) { useDocumentStore.getState().setContentFolded(n.id, false); return; }
    clipboardRequest.current = null;
    updateEditTools(null);
    setPasteMessage('');
    setDraftText(srcText);
    setEditingDraft(null);
    setEditing(true);
    setEditingNodeId(n.id); // 편집 중 +/− 인디케이터 숨김 (겹침 방지)
    onSelect(n.id);
  };

  // 손가락 편집 요청 (모바일 웹, 2026-10-05) — 캔버스가 "고른 노드를 다시 톡"을
  // 판정해 interactionStore.requestEdit 로 알린다 (데스크톱 더블클릭과 같은 startEdit).
  // 이 노드에 온 요청만 구독한다 — 다른 노드의 요청에는 다시 그려지지 않는다.
  // 처음 그릴 때의 번호는 처리한 것으로 친다(컬링으로 다시 마운트돼도 반응하지 않게).
  const editReqSeq = useInteractionStore((s) => (s.editRequest?.id === n.id ? s.editRequest.seq : 0));
  const handledEditSeq = useRef(editReqSeq);
  useEffect(() => {
    if (!editReqSeq || editReqSeq === handledEditSeq.current) return;
    handledEditSeq.current = editReqSeq;
    if (!editing) startEdit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editReqSeq]);

  // ★ **폰: 화면 키보드가 편집 중인 노드를 가리지 않게** (모바일 웹, 2026-10-05).
  // 키보드가 뜨면 visualViewport 가 줄어든다. 노드 상자가 보이는 영역(위는 서식
  // 도구 모음 자리만큼 비운다) 밖이면 그만큼 캔버스를 옮긴다(pan = 화면 px).
  // 데스크톱 폭에서는 하지 않는다.
  const [vvTop, setVvTop] = useState(0);
  useEffect(() => {
    if (!editing || !isPhoneLayoutNow()) return;
    const vv = window.visualViewport;
    const TOOLBAR_SPACE = 60;
    const ensure = () => {
      if (vv) setVvTop(vv.offsetTop);
      const r = boxRef.current?.getBoundingClientRect();
      if (!r || r.width === 0) return;
      const top = (vv?.offsetTop ?? 0) + TOOLBAR_SPACE;
      const bottom = (vv ? vv.offsetTop + vv.height : window.innerHeight) - 12;
      const left = (vv?.offsetLeft ?? 0) + 8;
      const right = (vv ? vv.offsetLeft + vv.width : window.innerWidth) - 8;
      let dy = 0;
      if (r.height > bottom - top || r.top < top) dy = top - r.top;
      else if (r.bottom > bottom) dy = bottom - r.bottom;
      let dx = 0;
      if (r.width > right - left || r.left < left) dx = left - r.left;
      else if (r.right > right) dx = right - r.right;
      if (Math.abs(dx) + Math.abs(dy) < 2) return;
      const vp = useViewportStore.getState();
      vp.setPan(vp.panX + dx, vp.panY + dy);
    };
    const t1 = window.setTimeout(ensure, 60);
    const t2 = window.setTimeout(ensure, 450); // 키보드가 다 올라온 뒤 한 번 더
    vv?.addEventListener('resize', ensure);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      vv?.removeEventListener('resize', ensure);
    };
  }, [editing]);

  const saveEdit = () => {
    if (readOnly) return;
    clipboardRequest.current = null;
    updateEditTools(null);
    const nextText = draftText.trimEnd();
    // **빈 텍스트도 그대로 저장한다.** 예전에는 `nextText.trim()` 이 비면
    // 통째로 무시했다 — 전체 선택 후 Del/Ctrl+X 로 지운 뒤 Enter 를 치면
    // 지운 글자가 되살아나, 사용자에게는 "지워지지 않는다"로 보였다
    // (2026-08-05 보고). 노드를 지우려는 게 아니라 **내용을 비우려는**
    // 조작이므로 그대로 반영한다. 노드 자체를 없애려면 Del(선택 상태).
    if (nextText !== srcText) {
      updateNodeText(n.id, nextText);
    }
    // 편집 중 기사 붙여넣기로 쌓인 인라인 사진 — 저장 시 함께 반영
    if (pendingImgsRef.current?.length) {
      setNodeImages(n.id, [...(n.images ?? []), ...pendingImgsRef.current]);
    }
    pendingImgsRef.current = null;
    setEditing(false);
    // **문서에 들어갔으니 초안은 비운다.** 협업은 이제 문서 쪽 변경을 본다.
    setEditingDraft(null);
    setEditingNodeId(null);
  };

  const cancelEdit = () => {
    clipboardRequest.current = null;
    updateEditTools(null);
    setDraftText(srcText);
    pendingImgsRef.current = null; // 취소 = 붙여넣은 사진도 폐기
    setEditing(false);
    // **취소는 상대에게도 취소여야 한다.** 초안을 비우면 협업이 다시
    // 문서(원래 글자)를 기준으로 보내므로, 흘러갔던 글자가 되돌아간다.
    setEditingDraft(null);
    setEditingNodeId(null);
  };

  // 편집 중 선택한 텍스트에 인라인 마커 토글 (부분 강조 — 미니 툴바/
  // Ctrl+B·I·U). 이미 그 마커가 적용돼 있으면 해제한다. inlineMarks.ts 참조.
  const wrapSelection = (mark: string, size?: { rows: number; cols: number }) => {
    if (readOnly) return;
    const ta = textareaRef.current;
    if (!ta) return;
    const s0 = ta.selectionStart ?? 0;
    const e0 = ta.selectionEnd ?? s0;
    // '코드블록' 버튼 — 팝업 편집기에서 언어·코드를 입력받아 삽입
    if (mark === '```') {
      setCodeDlg({ mode: 'insert', cursor: e0 });
      return;
    }
    // '표' 버튼 — 격자에서 고른 크기의 빈 표를 넣고 팝업에서 채운다.
    // 노드는 표를 하나만 그리므로, 이미 있으면 그 표를 팝업에서 수정한다.
    if (mark === 'table') {
      if (parseMdTable(draftText)) setTableDlg({ mode: 'edit', inDraft: true, index: 0 });
      else setTableDlg({ mode: 'insert', cursor: e0, rows: size?.rows ?? 2, cols: size?.cols ?? 2 });
      return;
    }
    // '체크박스' 버튼 — 커서 줄에 '- [ ] ' 마커 토글
    if (mark === 'check') {
      const rc = toggleCheckMarker(draftText, e0);
      setDraftText(rc.next);
      window.setTimeout(() => {
        ta.focus();
        ta.setSelectionRange(rc.selStart, rc.selStart);
      }, 0);
      return;
    }
    const r = toggleMarkRange(draftText, s0, e0, mark);
    setDraftText(r.next);
    window.setTimeout(() => {
      ta.focus();
      ta.setSelectionRange(r.selStart, r.selEnd);
    }, 0);
  };

  useEffect(() => {
    if (!editing) return;
    window.setTimeout(() => {
      textareaRef.current?.focus();
      textareaRef.current?.select();
    }, 0);
  }, [editing]);

  // 편집 중 내용 높이 (맵 좌표) — 지금 노드 높이보다 크면 그만큼 키운다.
  // 화면 픽셀로는 ovr.k(줌 배율)를 곱해 쓴다.
  const liveH = useMemo(() => {
    if (!editing) return 0;
    return sizeNodeForText(draftText, n.depth, {
      ...nodeSizingOpts(n),
      ...(tableCell ? { shape: 'rectangle' as const, pad: contentPadding, fontSize: n.style?.fontSize, iconReserve: 24 } : {}),
      manualW: n.w, // 폭 고정 → 같은 자리에서 줄바꿈 (저장 후와 동일)
    }).h;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, draftText, n.depth, n.w, n.icon, n.notes, n.links, n.attachments]);

  // 도형 없음 편집창 — 박스가 글자에 딱 맞아(NO_SHAPE_PAD_*) 그대로 쓰면 입력 중
  // 한 글자씩 줄바꿈된다. 최소 폭을 주고 정렬 기준으로 넓힌다(글자 자리는 그대로).
  const editExtra = ovr && noShape ? Math.max(0, 180 * ovr.k - ovr.width) : 0;
  const editShift = textAlign === 'center' ? editExtra / 2 : textAlign === 'right' ? editExtra : 0;
  const editPad = ovr
    ? (noShape
      ? `${NO_SHAPE_PAD_Y * ovr.k}px ${NO_SHAPE_PAD_X * ovr.k}px`
      : `${6 * ovr.k}px ${8 * ovr.k}px`)
    : 0;

  return (
    <g
      data-node-id={n.id}
      data-table-cell={n._tableCell?.tableRootId}
      data-table-column={n._tableCell?.column}
      onClickCapture={(e) => { if (n._mediaFolded) { e.preventDefault(); e.stopPropagation(); onSelect(n.id); if (!readOnly) useDocumentStore.getState().setContentFolded(n.id, false); return; } if (basic && !editing) { e.preventDefault(); e.stopPropagation(); onSelect(n.id); } }}
      onDoubleClickCapture={(e) => { if (n._mediaFolded) { e.preventDefault(); e.stopPropagation(); startEdit(); return; } if (basic && !editing) { e.stopPropagation(); startEdit(); } }}
      onContextMenu={(e) => { if (basic) { e.preventDefault(); e.stopPropagation(); } }}
      onClick={(e) => {
        e.stopPropagation();
        if (openKind && !editing && onDirectOpen?.(n.id, e)) { openedAt.current = e.timeStamp; return; }
        onSelect(n.id);
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        // 첫 누름이 이미 사이트를 열었다 — 편집은 우클릭 메뉴나 Ctrl+더블클릭으로
        if (openedAt.current && e.timeStamp - openedAt.current < 800) return;
        startEdit();
      }}
      onMouseEnter={() => onHover?.(n.id)}
      onMouseLeave={() => onHover?.(null)}
      style={{ cursor: editing ? 'text' : 'pointer' }}
    >
      {dropTarget && (
        <rect
          x={n.x - n.w / 2 - 7}
          y={n.y - n.h / 2 - 7}
          width={n.w + 14}
          height={n.h + 14}
          rx={isRoot ? 18 : 12}
          fill={t.success}
          opacity="0.12"
          stroke={t.success}
          strokeWidth="2"
          strokeDasharray="5 3"
        />
      )}

      {selected && !dropTarget && (
        <rect
          x={n.x - n.w / 2 + (tableCell ? 2 : -6)}
          y={n.y - n.h / 2 + (tableCell ? 2 : -6)}
          width={n.w + (tableCell ? -4 : 12)}
          height={n.h + (tableCell ? -4 : 12)}
          rx={tableCell ? 0 : isRoot ? 18 : 12}
          fill="none"
          stroke={t.primary}
          strokeWidth="2"
          strokeDasharray="4 3"
          opacity="0.6"
        />
      )}

      {/* [협업 UI 숨김 — MVP] 협업자가 편집 중인 노드의 색상 잠금 테두리 링.
          협업 기능(V2) 개발 시 featureFlags.ts의 COLLAB_PRESENCE_UI를 true로
          바꾸면 다시 표시된다. 코드는 삭제하지 않고 보존. */}
      {COLLAB_PRESENCE_UI && lockedBy && (
        <rect
          x={n.x - n.w / 2 - 3}
          y={n.y - n.h / 2 - 3}
          width={n.w + 6}
          height={n.h + 6}
          rx={isRoot ? 15 : 10}
          fill="none"
          stroke={(t as any)[lockedBy.colorKey]}
          strokeWidth="2.5"
        />
      )}

      <NodeShape
        shape={shape}
        n={n}
        fill={fill}
        stroke={border}
        strokeWidth={strokeWidth}
        dash={dash}
        filter={isRoot ? 'url(#nodeShadow)' : undefined}
      />
      {/* 이중선 테두리 — 같은 도형을 살짝 안쪽에 한 번 더 그린다 (SVG는
          CSS double stroke가 없으므로 도형 이중 렌더로 구현) */}
      {innerStrokeWidth !== undefined && (
        <NodeShape
          shape={shape}
          n={{ ...n, w: Math.max(10, n.w - 9), h: Math.max(8, n.h - 9) }}
          fill="none"
          stroke={border}
          strokeWidth={innerStrokeWidth}
        />
      )}
      {/* 도형 없음 — markmap·ThinkWise 처럼 노드 아래에 밑줄을 긋고 연결선이 그 끝에
          붙는다 (noShapeNode.ts, 2026-10-23). 글자가 떠 보이지 않고 선이 내용 아래까지
          이어져 맵이 안정적으로 보인다. 색·굵기 = 들어오는 연결선과 같음(테두리색을
          직접 고른 노드는 그 색) */}
      {shape === 'none' && !n._media && (
        <line
          data-testid="node-underline"
          x1={n.x - n.w / 2}
          y1={n.y + n.h / 2}
          x2={n.x + n.w / 2}
          y2={n.y + n.h / 2}
          stroke={style.borderColor ?? t.edge}
          strokeWidth={noShapeUnderlineWidth(n.depth)}
          // 끝을 둥글게 하면 굵기 절반만큼 글자 밖으로 나간다 — 글자 폭에서 딱 끊는다
          // (연결선은 둥근 끝이라 이음새는 그쪽이 덮는다)
          strokeLinecap="butt"
          pointerEvents="none"
        />
      )}
      {/* 도형 없음 — 누를 자리 (2026-11-14 사용자 보고). 도형을 그리지 않으면 글자만
          눌리므로 **글이 빈 노드는 눌러 고를 곳도, 두 번 눌러 입력할 곳도 없었다**
          (도형을 주면 그제야 입력됐다). 노드 박스만큼 투명한 자리를 깔고, 너무 작으면
          최소 48×28 로 넓힌다. 보이지 않으니 모양은 그대로다. */}
      {shape === 'none' && !editing && (() => {
        const hw = Math.max(n.w, 48) / 2;
        const hh = Math.max(n.h, 28) / 2;
        return (
          <rect data-testid="node-hit" x={n.x - hw} y={n.y - hh} width={hw * 2} height={hh * 2}
                fill="transparent" pointerEvents="all" />
        );
      })()}
      {/* 편집 오버레이 위치 측정용 투명 rect (노드 박스와 동일 좌표) */}
      <rect ref={boxRef} x={n.x - n.w / 2} y={n.y - n.h / 2}
            width={n.w} height={n.h} fill="none" pointerEvents="none" />

      <g transform={tableBottomReserve ? `translate(0, ${-tableBottomReserve / 2})` : undefined}>
      {hasIcon && !editing && (
        <text
          x={iconX}
          y={n.y + capShift + 5}
          fontSize={fontSize + 2}
          textAnchor={iconSide === 'right' ? 'middle' : 'start'}
          style={{ fontFamily: 'inherit' }}
        >
          {n.icon}
        </text>
      )}

      {!editing && (() => {
        // 텍스트 줄(+중간 인라인 사진) + (Markdown 표) + (레거시 사진)을
        // 세로로 쌓아 박스 안 가운데 정렬 (sizeNodeForText와 동일한 배치)
        const padX = nodePadX(n.depth, noShape, contentPadding);
        const manualStarts = n._manualStarts;
        // 텍스트 중간 인라인 사진 — afterLine(논리 줄)을 래핑 줄 자리로
        // 바꿔 각 줄·사진의 세로 위치를 구한다 (뷰어와 같은 규칙)
        const inlineImgs = n.images ?? [];
        const inlineScaled = inlineImgs.map((im) => scaleNodeImage(im, n.w, padX));
        const flow = layoutInlineImages(
          inlineImgs, inlineScaled, lines.length, manualStarts, lineHeight,
        );
        const img = n.image && inlineImgs.length === 0
          ? scaleNodeImage(n.image, n.w, padX)
          : null;
        // 표·코드 블록이 끼어드는 줄 위치 — 블록 앞 텍스트는 위, 뒤 텍스트는 아래
        // (sizeNodeForText 와 같은 규칙: 각 블록은 자기 앞 텍스트의 누적 줄 수로
        // 자리를 잡고, 앞선 블록들의 높이만큼 더 내려간다. 2026-09-22 여러 블록)
        const ms = manualStarts && manualStarts.length ? manualStarts : [0];
        const blocksAt = (nodeBlocks?.blocks ?? []).map((b) => ({
          ...b,
          at: b.beforeLines < ms.length ? ms[b.beforeLines] : lines.length,
        }));
        let blkAcc = 0;
        let tableOrd = 0, codeOrd = 0;
        const blockLayouts = blocksAt.map((b, i) => {
          const g = blockGaps(blocksAt, i, lines.length);
          const fullH = b.blockH + g.total;
          // 블록 상단: 텍스트 중간이면 그 줄 경계, 끝이면 모든 텍스트 아래
          const base = b.at >= lines.length ? flow.totalH : b.at > 0 ? flow.lineTops[b.at - 1] + lineHeight : 0;
          const boundaryY = base + blkAcc;
          blkAcc += fullH;
          // 같은 종류 안의 순번 — 팝업 편집(index)·복사 피드백용
          const ordinal = b.kind === 'table' ? tableOrd++ : codeOrd++;
          return { ...b, gapAbove: g.above, gapBelow: g.below, fullH, boundaryY, ordinal };
        });
        const blocksH = blockLayouts.reduce((a2, b) => a2 + b.fullH, 0);
        const hasBlocks = blockLayouts.length > 0;
        // i 번째 줄이 그 위 블록들 때문에 아래로 밀리는 양
        const blockShiftAt = (i: number) => blockLayouts.reduce((a2, b) => a2 + (i >= b.at ? b.fullH : 0), 0);
        const imgGap = img && (lines.length > 0 || hasBlocks) ? 6 : 0;
        const contentH =
          flow.totalH +
          blocksH +
          (img ? img.h + imgGap : 0);
        const contentTop = n.y + capShift - contentH / 2;
        const imgTop = contentTop + contentH - (img ? img.h : 0);

        // 인라인 마커 상태를 자동 줄바꿈 사이로 이월한다 — 마커 구간이
        // 줄 경계에 걸치면 다음 줄에서 여는 마커로 재해석되어 강조
        // 위치가 밀리던 버그 수정. 수동 줄바꿈(\n) 세그먼트가 시작하는
        // 줄(_manualStarts)에서만 상태를 리셋한다 (기존 줄 단위 규칙 유지).
        // 짝 없는 마커는 서식이 아니라 글자로 남기므로(2026-12-23), 같은 수동 줄에
        // 속한 뒷 줄들(rest)을 함께 넘겨 짝이 뒤 줄에 있는지 알게 한다.
        let markSt: MarkState | undefined;
        const lineSegs = lines.map((ln, li2) => {
          if (!manualStarts || manualStarts.includes(li2)) markSt = undefined;
          let rest = '';
          if (manualStarts) {
            for (let lj = li2 + 1; lj < lines.length && !manualStarts.includes(lj); lj++) rest += lines[lj];
          }
          const r = parseInlineMarksWithState(ln, markSt, rest);
          markSt = r.end;
          return r.segs;
        });

        return (
          <g>
            {lines.map((line, i) => {
              // 인라인 사진 밴드만큼 아래로 밀린 줄 위치 (flow.lineTops)
              // + 코드 패널 뒤(codeAt 이후) 줄은 패널 높이만큼 아래로
              const lineCenter =
                contentTop + flow.lineTops[i] +
                blockShiftAt(i) + lineHeight / 2;
              // 인라인 강조(부분 텍스트) — **굵게** *기울임* ~~취소선~~
              // __밑줄__ ==하이라이트== 마커를 구간(tspan)으로 그린다.
              // 마커 문자는 표시에서 제거되고, 노드 전체 강조(스타일 탭)와
              // 결합된다. (구간은 위 lineSegs — 줄 간 상태 이월 반영)
              // [&변수] 는 칩처럼 — 등록된 것 파랑, 등록 안 된 것 주황 (2026-10-29)
              const segs = varSegs(lineSegs[i], knownVars);
              // 표시 좌표는 근사 폭이 아니라 캔버스 실측 폭 — 근사로 놓으면
              // 인접 구간(tspan)의 x가 실제 렌더 폭과 어긋나 글자가 겹친다.
              const segWs = segs.map((sg) =>
                measureTextPx(sg.text, fontSize, {
                  weight: sg.b ? 700 : fontWeight,
                  italic: sg.i || fontStyle === 'italic',
                  family: sg.c ? CODE_FONT : fontFamily,
                }),
              );
              // 체크리스트 항목(- [x] …) — 이 줄이 속한 항목과 글리프 폭
              // (마커는 sizeNodeForText가 떼었고, 항목의 모든 줄이 글리프
              // 폭만큼 들여쓰기된다. 첫 줄에만 체크박스를 그린다)
              const chkHere = nodeChecks.find((c) => i >= c.at && i < c.end);
              const chkW = chkHere ? glyphW : 0;
              const lineW = segWs.reduce((a, b) => a + b, 0) + chkW;
              const startX =
                textAlign === 'right'
                  ? textX - lineW
                  : textAlign === 'center'
                    ? textX - lineW / 2
                    : textX;
              // 구간별 시작 x (하이라이트 띠와 tspan이 같은 좌표를 쓴다)
              const segXs: number[] = [];
              let acc = startX + chkW;
              for (const w of segWs) { segXs.push(acc); acc += w; }
              return (
                <g key={i}>
                  {chkHere && i === chkHere.at && (() => {
                    // 체크박스 글리프 — 클릭 = 원문 [ ]/[x] 토글
                    const s = Math.round(fontSize * 0.95);
                    const bx = startX;
                    const by = lineCenter - s / 2;
                    return (
                      <g
                        data-node-check
                        data-checked={chkHere.checked ? '1' : '0'}
                        style={{ cursor: 'pointer' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          updateNodeText(
                            n.id,
                            toggleCheckInText(String(srcText || ''), chkHere.seq),
                          );
                        }}
                        onDoubleClick={(e) => e.stopPropagation()}
                        onPointerDown={(e) => e.stopPropagation()}
                      >
                        <title>
                          {chkHere.checked ? tr('editor.node.checkUndone') : tr('editor.node.checkDone')}
                        </title>
                        {/* 클릭 판정 영역 — 보이는 사각형(약 13px)만 노리면
                            빗나가서 노드가 선택돼 버린다. 위·아래·왼쪽 6px,
                            오른쪽 3px(글자와의 간격 7px 안쪽)까지 넓힌다.
                            (docs/05-implementation/coding-conventions.md §5-1-5) */}
                        <rect
                          x={bx - 6} y={by - 6} width={s + 9} height={s + 12}
                          fill="rgba(0,0,0,0.001)"
                        />
                        <rect
                          x={bx} y={by} width={s} height={s} rx={3}
                          fill={chkHere.checked ? '#22A06B' : 'rgba(0,0,0,0.001)'}
                          stroke={chkHere.checked ? '#22A06B' : '#8B94A3'}
                          strokeWidth={1.5}
                        />
                        {chkHere.checked && (
                          <path
                            d={`M ${bx + s * 0.24} ${by + s * 0.54} L ${bx + s * 0.44} ${by + s * 0.72} L ${bx + s * 0.78} ${by + s * 0.3}`}
                            fill="none" stroke="#fff" strokeWidth={1.8}
                            strokeLinecap="round" strokeLinejoin="round"
                          />
                        )}
                      </g>
                    );
                  })()}
                  {segs.map((sg, k) =>
                    (highlight || sg.h) && sg.text.trim() !== '' ? (
                      // 형광펜 — 해당 구간 뒤에 노란 띠
                      <rect
                        key={`h${k}`}
                        x={segXs[k] - 2}
                        y={lineCenter - fontSize * 0.72}
                        width={segWs[k] + 4}
                        height={fontSize * 1.44}
                        rx={2}
                        fill="#FFE066"
                      />
                    ) : (sg as VarSeg).v ? (
                      <rect
                        key={`v${k}`}
                        data-var-chip={(sg as VarSeg).v}
                        x={segXs[k] - 2}
                        y={lineCenter - fontSize * 0.7}
                        width={segWs[k] + 4}
                        height={fontSize * 1.4}
                        rx={fontSize * 0.35}
                        fill={(sg as VarSeg).v === 'k' ? '#DBEAFE' : '#FFEDD5'}
                        stroke={(sg as VarSeg).v === 'k' ? '#93C5FD' : '#FDBA74'}
                        strokeWidth={0.8}
                      />
                    ) : sg.c && sg.text.trim() !== '' ? (
                      // 인라인 코드 — 회색 배경 띠 (모노스페이스와 세트)
                      <rect
                        key={`c${k}`}
                        x={segXs[k] - 2}
                        y={lineCenter - fontSize * 0.72}
                        width={segWs[k] + 4}
                        height={fontSize * 1.44}
                        rx={3}
                        fill={CODE_BG}
                      />
                    ) : null,
                  )}
                  <text
                    y={lineCenter + fontSize * 0.34}
                    textAnchor="start"
                    fontSize={fontSize}
                    fill={textColor}
                    style={{ fontFamily }}
                  >
                    {segs.map((sg, k) => {
                      const deco = [
                        strike || sg.s ? 'line-through' : '',
                        underline || sg.u ? 'underline' : '',
                      ].filter(Boolean).join(' ');
                      // 형광펜(노란 띠) 위 글자는 진한 고정색 — 다크
                      // 모드에서 밝은 글자가 노란 배경에 묻혀 안 보이던
                      // 문제 (검색 강조와 동일 규칙). 단, 사용자가
                      // 글자색을 직접 지정했으면 그 색이 우선한다 —
                      // 하이라이트 노드에서 지정 글자색이 무시되던 버그.
                      // 띠가 없는 구간은 노드 글자색(textColor) 상속.
                      const onHighlight = highlight || sg.h;
                      const hlColor = style.textColor ?? '#1F1B16';
                      return (
                        <tspan
                          key={k}
                          x={segXs[k]}
                          fontWeight={sg.b ? 700 : fontWeight}
                          fontStyle={sg.i ? 'italic' : fontStyle}
                          fill={onHighlight ? hlColor : sg.c ? CODE_TEXT : (sg as VarSeg).v ? ((sg as VarSeg).v === 'k' ? '#1D4ED8' : '#C2410C') : inlineColor(sg.color)}
                          style={{
                            textDecoration: deco || undefined,
                            fontFamily: sg.c ? CODE_FONT : undefined,
                          }}
                        >
                          {sg.text}
                        </tspan>
                      );
                    })}
                  </text>
                </g>
              );
            })}

            {blockLayouts.map((blk) => blk.kind === 'table' ? (() => {
              const tbl = blk; const ti = blk.ordinal;
              // Markdown 표 그리기 — 헤더 행 배경 + 격자선 + 셀 텍스트
              // (원문 위치: 표 앞 텍스트 아래, 표 뒤 텍스트 위)
              const tX = n.x - n.w / 2 + padX;
              // 블록 맨 위 = 복사(⧉) 스트립, 격자는 그 아래 — 아이콘이
              // 머리글 셀 내용과 겹치지 않는다 (2026-07-31)
              const stripY = contentTop + tbl.boundaryY + tbl.gapAbove;
              const tY = stripY + MD_TABLE_COPY_STRIP;
              const { colWs, rowHs, cellFs, headers, rows, aligns, w: tW, h: tH } = tbl;
              const colX: number[] = [];
              let acc = tX;
              for (const cw of colWs) { colX.push(acc); acc += cw; }
              const gridColor = border;
              const allRows = [headers, ...rows];
              return (
                <g
                  key={`tbl${ti}`}
                  data-node-table
                  onDoubleClick={(e) => {
                    // 표 더블클릭 = 팝업 편집기 (코드 패널과 같은 규칙)
                    e.stopPropagation();
                    if (!readOnly) setTableDlg({ mode: 'edit', inDraft: false, index: ti });
                  }}
                >
                  <title>{readOnly ? undefined : tr('editor.node.tableDblClick')}</title>
                  {/* 히트 영역 — 격자선·글자 사이 빈 곳도 더블클릭이 표에 닿게
                      (없으면 아래 노드 박스가 받아 텍스트 편집으로 들어간다) */}
                  <rect x={tX} y={tY} width={tW} height={tH} fill="transparent" />
                  <rect x={tX} y={tY} width={tW} height={rowHs[0]}
                        fill={border} opacity={0.16} />
                  <rect x={tX} y={tY} width={tW} height={tH}
                        fill="none" stroke={gridColor} strokeWidth={1} opacity={0.75} />
                  {/* 행 높이가 행마다 다르다 (셀 `<br>` 줄바꿈) — 가로선은
                      누적 오프셋 rowTop() 으로 긋는다 (2026-10-15) */}
                  {allRows.slice(1).map((_, r) => (
                    <line key={`h${r}`} x1={tX} y1={tY + rowTop(tbl, r + 1)}
                          x2={tX + tW} y2={tY + rowTop(tbl, r + 1)}
                          stroke={gridColor} strokeWidth={0.7} opacity={0.55} />
                  ))}
                  {colX.slice(1).map((x, c) => (
                    <line key={`v${c}`} x1={x} y1={tY} x2={x} y2={tY + tH}
                          stroke={gridColor} strokeWidth={0.7} opacity={0.55} />
                  ))}
                  {/* 표 복사 (⧉) — 표 바깥 오른쪽 위 스트립 (내용과 겹치지
                      않음). 엑셀(TSV)·웹 에디터(HTML 표) 두 형식 동시 복사 */}
                  <g
                    data-node-table-copy
                    transform={`translate(${tX + tW}, ${stripY + MD_TABLE_COPY_STRIP / 2})`}
                    style={{ cursor: 'pointer' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      void copyTable(headers, rows).then(() => {
                        setTableCopied(ti);
                        window.setTimeout(() => setTableCopied(null), 1500);
                      });
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => e.stopPropagation()}
                  >
                    <title>{tr('editor.note.copyTable')}</title>
                    <rect
                      x={-(tableCopied === ti ? cellFs * 4.6 : cellFs * 2.2)}
                      y={-MD_TABLE_COPY_STRIP / 2}
                      width={tableCopied === ti ? cellFs * 4.6 : cellFs * 2.2}
                      height={MD_TABLE_COPY_STRIP}
                      fill="transparent"
                    />
                    <text
                      textAnchor="end"
                      y={cellFs * 0.34}
                      fontSize={Math.max(8, cellFs - 1)}
                      fontWeight={700}
                      fill={tableCopied === ti ? '#15803D' : '#475569'}
                    >
                      {tableCopied === ti ? tr('common.copied') : '⧉'}
                    </text>
                  </g>
                  {allRows.map((cells, r) =>
                    // 셀 안 `<br>` = 줄바꿈 (2026-10-15) — 줄마다 <text> 하나,
                    // 행 안에서 세로 가운데로 모은다 (cellLineY)
                    cells.map((cell, c) => cellLines(cell).map((line, k, lns) => {
                      // 셀 안 인라인 마커(**굵게** 등) — 마커 문자는 숨기고
                      // 서식만 적용 (tspan 구간, 실측 오프셋)
                      const cSegs = parseInlineMarks(line);
                      // GFM 열 정렬(구분선 콜론) — 구간 폭을 먼저 재고 시작 x 를 정한다
                      const segWs = cSegs.map((sg) => measureTextPx(sg.text, cellFs, {
                        weight: r === 0 || sg.b ? 700 : 400,
                        italic: sg.i,
                        family: fontFamily,
                      }));
                      const textW = segWs.reduce((a, b) => a + b, 0);
                      const al = aligns[c] ?? 'left';
                      let cx2 = al === 'center'
                        ? colX[c] + colWs[c] / 2 - textW / 2
                        : al === 'right'
                          ? colX[c] + colWs[c] - MD_TABLE_CELL_PAD_X - textW
                          : colX[c] + MD_TABLE_CELL_PAD_X;
                      return (
                        <text key={`c${r}-${c}-${k}`}
                              y={tY + rowTop(tbl, r) + cellLineY(tbl, rowHs[r], lns.length, k)}
                              fontSize={cellFs}
                              fill={textColor}
                              style={{ fontFamily }}>
                          {cSegs.map((sg, si) => {
                            const x2 = cx2;
                            cx2 += segWs[si];
                            const deco = [
                              sg.s ? 'line-through' : '',
                              sg.u ? 'underline' : '',
                            ].filter(Boolean).join(' ');
                            return (
                              <tspan key={si} x={x2}
                                     fill={inlineColor(sg.color)}
                                     fontWeight={r === 0 || sg.b ? 700 : 400}
                                     fontStyle={sg.i ? 'italic' : 'normal'}
                                     style={{ textDecoration: deco || undefined }}>
                                {sg.text}
                              </tspan>
                            );
                          })}
                        </text>
                      );
                    })),
                  )}
                </g>
              );
            })() : (() => {
              const mdCode = blk; const ci0 = blk.ordinal;
              const codeTop = contentTop + blk.boundaryY + blk.gapAbove;
              // 노드 속 코드 블록 — 노트 코드와 같은 구성: 헤더(언어 라벨 +
              // ⧉ 복사) + 모노스페이스 코드 줄. 인라인 마크·자동 줄바꿈 없음.
              const cX = n.x - mdCode.w / 2;
              const headFs = Math.max(9, mdCode.codeFs - 2);
              const headBase = codeTop + mdCode.headH / 2 + headFs * 0.34;
              const bodyTop = codeTop + mdCode.headH;
              return (
                <g
                  key={`code${ci0}`}
                  data-node-code
                  onDoubleClick={(e) => {
                    // 패널 더블클릭 = 팝업 편집기 (노드 텍스트 편집 대신)
                    e.stopPropagation();
                    if (!readOnly) setCodeDlg({ mode: 'edit', index: ci0 });
                  }}
                >
                  <title>{tr('editor.node.codeDblClick')}</title>
                  <rect
                    x={cX}
                    y={codeTop}
                    width={mdCode.w}
                    height={mdCode.h}
                    rx={5}
                    fill={CODE_BG}
                    stroke="#D8DDE4"
                    strokeWidth={1}
                  />
                  {/* 헤더 구분선 */}
                  <line
                    x1={cX} x2={cX + mdCode.w}
                    y1={codeTop + mdCode.headH} y2={codeTop + mdCode.headH}
                    stroke="#D8DDE4" strokeWidth={1}
                  />
                  {/* 언어 라벨 — 클릭하면 팝업 편집기 (언어·코드 함께 수정) */}
                  <text
                    data-code-lang
                    x={cX + MD_CODE_PAD_X}
                    y={headBase}
                    textAnchor="start"
                    fontSize={headFs}
                    fill="#64748B"
                    style={{ fontFamily: CODE_FONT, cursor: readOnly ? 'default' : 'pointer', userSelect: 'none' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!readOnly) setCodeDlg({ mode: 'edit', index: ci0 });
                    }}
                  >
                    {(mdCode.lang || 'code') + (readOnly ? '' : ' ✎')}
                  </text>
                  {/* ⧉ 복사 버튼 — 클릭 시 코드 원문 복사 */}
                  <text
                    data-code-copy
                    x={cX + mdCode.w - MD_CODE_PAD_X}
                    y={headBase}
                    textAnchor="end"
                    fontSize={headFs}
                    fill={codeCopied === ci0 ? '#15803D' : '#475569'}
                    style={{ cursor: 'pointer', userSelect: 'none' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      const textToCopy = mdCode.code.join('\n');
                      const done = () => {
                        setCodeCopied(ci0);
                        window.setTimeout(() => setCodeCopied(null), 1500);
                      };
                      if (navigator.clipboard?.writeText) {
                        navigator.clipboard.writeText(textToCopy).then(done, done);
                      } else done();
                    }}
                  >
                    <title>{tr('editor.note.copyCode')}</title>
                    {codeCopied === ci0 ? tr('common.copied') : '⧉'}
                  </text>
                  {mdCode.render && (() => {
                    // Mermaid·HTML — 그린 결과 (2026-10-28). 코드 원문은 ✎ 편집 창에서 본다
                    const r = mdCode.render;
                    const rx = cX + (mdCode.w - r.w) / 2;
                    const ry = bodyTop + MD_CODE_PAD_Y;
                    return r.kind === 'mermaid' ? (
                      <image data-code-render="mermaid" clipPath={clipAttr} href={r.src} x={rx} y={ry} width={r.w} height={r.h}
                        preserveAspectRatio="xMidYMid meet" style={{ pointerEvents: 'none' }} />
                    ) : (
                      <foreignObject data-code-render="html" x={rx} y={ry} width={r.w} height={r.h} style={{ pointerEvents: 'none' }}>
                        <iframe title="html" sandbox="" srcDoc={htmlBlockDoc(mdCode.code.join('\n'))} tabIndex={-1}
                          width={r.nw} height={r.nh}
                          style={{ border: 0, display: 'block', background: '#fff', pointerEvents: 'none',
                            transform: r.w !== r.nw ? `scale(${r.w / r.nw})` : undefined, transformOrigin: '0 0' }} />
                      </foreignObject>
                    );
                  })()}
                  {!mdCode.render && mdCode.code.map((ln, ci) => {
                    // \uAE00\uC790\uB9C8\uB2E4 x \uB97C \uC9C1\uC811 \uC9C0\uC815\uD574 **\uACA9\uC790\uC5D0 \uC549\uD78C\uB2E4** \u2014 \uD3F0\uD2B8\uAC00
                    // \uBB34\uC5C7\uC774\uB4E0(\uD55C\uAE00 \uD3F4\uBC31\uC774 \uBB34\uC5C7\uC774\uB4E0) \uCE78\uC774 \uBC00\uB9AC\uC9C0 \uC54A\uC544
                    // \uC0C1\uC790 \uB3C4\uC2DD\uC774 \uADF8\uB300\uB85C \uC720\uC9C0\uB41C\uB2E4 (2026-08-05, monoGrid).
                    const line = ln.replace(/ /g, '\u00A0'); // \uACF5\uBC31 \uCD95\uC57D \uBC29\uC9C0
                    return (
                      <text
                        key={ci}
                        x={gridXAttr(line, mdCode.codeFs, cX + MD_CODE_PAD_X)}
                        y={bodyTop + MD_CODE_PAD_Y + ci * mdCode.lineH +
                          mdCode.lineH / 2 + mdCode.codeFs * 0.34}
                        textAnchor="start"
                        fontSize={mdCode.codeFs}
                        fill={CODE_TEXT}
                        style={{ fontFamily: CODE_FONT, whiteSpace: 'pre' }}
                      >
                        {line}
                      </text>
                    );
                  })}
                </g>
              );
            })())}

            {flow.bands.map((band) => {
              // 텍스트 중간 인라인 사진 — 원문 위치(afterLine)의 밴드에
              const sc = inlineScaled[band.idx];
              const im = inlineImgs[band.idx];
              const top = contentTop + band.top;
              return (
                <g key={`inimg${band.idx}`}>
                  <image
                    clipPath={clipAttr}
                    href={resolveImgSrc(im.src)}
                    x={n.x - sc.w / 2}
                    y={top}
                    width={sc.w}
                    height={sc.h}
                    preserveAspectRatio="xMidYMid meet"
                  />
                  {selected && (
                    // 선택 상태에서 사진 우상단 ✕ = 그 사진만 제거
                    <g
                      transform={`translate(${n.x + sc.w / 2 - 9}, ${top + 9})`}
                      style={{ cursor: 'pointer' }}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setNodeImages(
                          n.id,
                          inlineImgs.filter((_, k) => k !== band.idx),
                        );
                      }}
                    >
                      <title>{tr('editor.node.removeImage')}</title>
                      <circle r={8} fill="#FFFFFF" stroke={t.border} strokeWidth={1}
                              opacity={0.92} />
                      <line x1={-3.2} y1={-3.2} x2={3.2} y2={3.2}
                            stroke="#7A6A50" strokeWidth={1.6} strokeLinecap="round" />
                      <line x1={3.2} y1={-3.2} x2={-3.2} y2={3.2}
                            stroke="#7A6A50" strokeWidth={1.6} strokeLinecap="round" />
                    </g>
                  )}
                </g>
              );
            })}

            {clipId && (img || inlineImgs.length > 0 || blockLayouts.some((b) => b.kind !== 'table')) && (
              <defs>
                <clipPath id={clipId}>
                  <NodeShape shape={shape} n={n} fill="#000" stroke="none" strokeWidth={0} />
                </clipPath>
              </defs>
            )}
            {img && n.image && (
              // 붙여넣은 사진 — 노드 폭에 맞춰 축소, 가운데 정렬
              <g>
                <image
                  clipPath={clipAttr}
                  href={resolveImgSrc(n.image.src)}
                  x={n.x - img.w / 2}
                  y={imgTop}
                  width={img.w}
                  height={img.h}
                  preserveAspectRatio="xMidYMid meet"
                />
                {selected && (
                  // 선택 상태에서 사진 우상단 ✕ = 사진 제거
                  <g
                    transform={`translate(${n.x + img.w / 2 - 9}, ${imgTop + 9})`}
                    style={{ cursor: 'pointer' }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setNodeImage(n.id, undefined);
                    }}
                  >
                    <title>{tr('editor.node.removeImage')}</title>
                    <circle r={8} fill="#FFFFFF" stroke={t.border} strokeWidth={1}
                            opacity={0.92} />
                    <line x1={-3.2} y1={-3.2} x2={3.2} y2={3.2}
                          stroke="#7A6A50" strokeWidth={1.6} strokeLinecap="round" />
                    <line x1={3.2} y1={-3.2} x2={-3.2} y2={3.2}
                          stroke="#7A6A50" strokeWidth={1.6} strokeLinecap="round" />
                  </g>
                )}
              </g>
            )}
          </g>
        );
      })()}

      </g>
      {/* 우하단 크기 조절 핸들 — 드래그: 수동 크기, 더블클릭: 자동 크기 복귀.
          (노트 뷰어 창의 모서리 크기 조절과 같은 조작감) */}
      {!basic && !tableCell && selected && !editing && (
        <g
          // 도형 없음은 박스가 글자에 딱 맞아 작다("내용" = 24×24). 핸들을 박스 안 모서리에
          // 두면 노드 대부분을 덮어 더블클릭이 편집 대신 '자동 크기'로 간다 — 밖으로 뻐다
          transform={noShape
            ? `translate(${n.x + n.w / 2 + 12}, ${n.y + n.h / 2 + 10})`
            : `translate(${n.x + n.w / 2 - 3}, ${n.y + n.h / 2 - 3})`}
          style={{ cursor: 'nwse-resize' }}
          onPointerDown={(e) => {
            e.stopPropagation();
            resizeRef.current = {
              pointerId: e.pointerId,
              x: e.clientX, y: e.clientY,
              w: n.w, h: n.h, moved: false,
            };
            (e.currentTarget as SVGGElement).setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const d = resizeRef.current;
            if (!d || d.pointerId !== e.pointerId) return;
            const scale = Math.max(0.1, zoom / 100);
            const w = d.w + (e.clientX - d.x) / scale;
            const h = d.h + (e.clientY - d.y) / scale;
            if (!d.moved) {
              // 첫 이동만 undo 히스토리에 기록하고, 드래그 중 연속 갱신은
              // 히스토리를 잠가 1회 드래그 = 1개 undo 단계로 만든다
              d.moved = true;
              updateNodesSize(resizeTargets(), { w, h });
              setHistoryPaused(true);
            } else {
              updateNodesSize(resizeTargets(), { w, h });
            }
          }}
          onPointerUp={(e) => {
            if (resizeRef.current?.pointerId === e.pointerId) {
              resizeRef.current = null;
              setHistoryPaused(false);
            }
          }}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => {
            e.stopPropagation();
            updateNodesSize(resizeTargets(), null); // 자동 크기로 복귀 — 다중 선택이면 전부
          }}
        >
          <title>{tr('editor.node.resizeHint')}</title>
          <rect x={-11} y={-11} width={16} height={16} fill="transparent" />
          <path d="M0,-7 L-7,0 M0,-2.5 L-2.5,0" fill="none"
                stroke={t.primary} strokeWidth={1.8} strokeLinecap="round" />
        </g>
      )}

      {editing && ovr && createPortal(
        // ── 노드 텍스트 편집 오버레이 (SVG 밖 HTML) ──
        // foreignObject 안 textarea는 줌/팬 변환 때문에 Chromium이 선택
        // 좌표를 잘못 계산해 선택이 새는 버그가 있어, 노드의 화면 좌표를
        // 재서 문서 최상위에 HTML로 띄운다. 선택·드래그가 네이티브로
        // 완벽하게 동작한다. 크기·글자는 현재 줌 배율(k)로 스케일.
        <div
          data-testid="node-edit-overlay"
          style={{
            position: 'fixed',
            left: ovr.left - editShift,
            top: ovr.top,
            width: ovr.width + editExtra,
            // 입력이 늘면 **편집창도 늘어난다** — 저장 후 노드가 될 높이를
            // 그대로 쓴다. 노드 박스보다 커진 부분은 뒤에 SVG 도형이 없으
            // 므로, 아래 배경/테두리로 노드가 자란 것처럼 이어 그린다.
            height: Math.max(ovr.height, liveH * ovr.k),
            zIndex: 1000,
            background: noShape ? 'transparent' : fill,
            border: noShape ? 'none' : tableCell
              ? `${innerStrokeWidth ? Math.max(3, strokeWidth * 3 * ovr.k) : strokeWidth * ovr.k}px ${style.borderStyle ?? 'solid'} ${border}`
              : `${ovr.k}px solid ${border}`,
            borderRadius: tableCell ? 0 : (isRoot ? 14 : 10) * ovr.k,
            boxSizing: 'border-box',
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {/* 부분 강조 툴바 (공용 MarkToolbar) — 선택 구간에 마커 토글.
              코드 블록 창이 떠 있는 동안에는 감춘다: 창 밖(노드 위)에
              떠 있어 창을 가리고, 그때는 쓸 수도 없다 (2026-08-09 보고) */}
          {pasteMessage && <div role="status" data-testid="node-edit-paste-message" style={{
            position: 'absolute', top: '100%', left: 0, zIndex: 2, color: t.text, background: t.surface,
            border: '1px solid ' + t.border, borderRadius: 6, padding: '6px 9px', width: 'max-content',
            maxWidth: 'min(360px, 80vw)', fontSize: 12, pointerEvents: 'none',
          }}>{pasteMessage}</div>}
          {!readOnly && !basic && !codeDlg && !tableDlg && editTools?.kind !== 'characters' && <MarkToolbar
            t={t}
            onApply={wrapSelection}
            style={isPhoneLayoutNow() ? {
              // 폰 폭 — 노드 위(-46px)에 두면 화면 밖으로 잘리거나 노드를 가린다.
              // 보이는 화면(visualViewport) 맨 위 가운데에 고정하고, 노드는 그 아래로
              // 옮겨 둔다(위 키보드 피하기 효과의 TOOLBAR_SPACE).
              position: 'fixed',
              left: '50%',
              transform: 'translateX(-50%)',
              top: vvTop + 8,
            } : {
              position: 'absolute',
              left: '50%',
              transform: 'translateX(-50%)',
              top: -46,
            }}
          />}

          {/* 라이브 미리보기 (B6) — textarea 글자는 투명(캐럿만), 뒤의
              같은 메트릭 레이어가 마커 흐림·형광 띠·코드 띠·가짜 굵게를
              즉시 보여준다. 폭이 변하는 스타일은 금지 (캐럿 정렬). */}
          <EditPreviewBackdrop
            ref={previewRef}
            text={draftText}
            hlTextColor={style.textColor ?? '#1F1B16'}
            style={{
              position: 'absolute',
              inset: 0,
              boxSizing: 'border-box',
              color: textColor,
              fontSize: fontSize * ovr.k,
              fontWeight,
              fontStyle,
              lineHeight: `${lineHeight * ovr.k}px`,
              fontFamily,
              textAlign,
              overflow: 'hidden',
              padding: editPad,
              margin: 0,
            }}
          />
          <textarea
            readOnly={readOnly}
            aria-haspopup={!readOnly && !basic ? 'menu' : undefined}
            maxLength={basic ? 2000 : undefined}
            ref={textareaRef}
            value={draftText}
            onChange={(e) => {
              setDraftText(e.target.value);
              {
                const caret = e.target.selectionStart ?? e.target.value.length;
                const q = knownVars.size ? varQueryAt(e.target.value, caret) : null;
                const list = q ? varSuggestions([...knownVars], q.q) : [];
                setVarAc(q && list.length ? { start: q.start, end: caret, list, sel: 0 } : null);
              }
              // **한글 조합 중에는 비추지 않는다** — 조합 중인 자모가
              // 상대 화면에 그대로 가면 글자가 튄다. 조합이 끝나면
              // 아래 onCompositionEnd 가 그때의 값을 비춘다.
              if (!(e.nativeEvent as InputEvent).isComposing) {
                setEditingDraft({ nodeId: n.id, text: e.target.value });
              }
            }}
            onCompositionEnd={(e) => {
              setEditingDraft({ nodeId: n.id, text: e.currentTarget.value });
            }}
            onScroll={(e) => {
              // 내용이 박스를 넘쳐 내부 스크롤될 때 미리보기 레이어 동기화
              const ta2 = e.currentTarget;
              const pv = previewRef.current;
              if (pv) { pv.scrollTop = ta2.scrollTop; pv.scrollLeft = ta2.scrollLeft; }
            }}
            onPaste={(e) => {
              if (readOnly) { e.preventDefault(); return; }
              if (!basic && !e.clipboardData.files.length && !e.clipboardData.getData('text/html')
                && nodeEditPasteSource(e.clipboardData, true).text === e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n')) return;
              e.preventDefault();
              applyNodePaste(editTarget(e.currentTarget), e.clipboardData, basic);
            }}
            onContextMenu={(e) => {
              if (readOnly || basic) return;
              e.preventDefault();
              e.stopPropagation();
              const r = e.currentTarget.getBoundingClientRect();
              const keyboard = e.clientX === 0 && e.clientY === 0;
              openEditMenu(e.currentTarget, keyboard ? r.left : e.clientX, keyboard ? r.bottom : e.clientY);
            }}
            onMouseDown={(e) => {
              if (e.button !== 0) return;
              // 기존 선택 위를 누르면 브라우저가 '선택 끌기'를 준비하느라
              // 새 드래그 선택이 시작되지 않는다(끌기는 차단됨 → 선택 붕괴).
              // Shift+클릭(선택 확장)이 아니면 누르는 순간 선택을 접어
              // 항상 새로 드래그 선택이 되게 한다.
              const ta2 = e.currentTarget as HTMLTextAreaElement;
              if (!e.shiftKey && ta2.selectionStart !== ta2.selectionEnd) {
                ta2.setSelectionRange(ta2.selectionStart, ta2.selectionStart);
              }
            }}
            onDragStart={(e) => e.preventDefault()}
            onKeyDown={(e) => {
              if (readOnly) {
                if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); }
                return;
              }
              if (!basic && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) {
                e.preventDefault(); e.stopPropagation();
                const r = e.currentTarget.getBoundingClientRect();
                openEditMenu(e.currentTarget, r.left, r.bottom);
                return;
              }
              // [& 자동완성 목록이 떠 있으면 화살표·Enter·Tab·Esc 는 목록 조작
              if (varAc && !(e.nativeEvent as KeyboardEvent).isComposing) {
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  const d = e.key === 'ArrowDown' ? 1 : -1;
                  setVarAc({ ...varAc, sel: (varAc.sel + d + varAc.list.length) % varAc.list.length });
                  return;
                }
                if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pickVar(varAc.list[varAc.sel]); return; }
                if (e.key === 'Escape') { e.preventDefault(); setVarAc(null); return; }
              }
              // 부분 강조 단축키 — 선택한 텍스트를 마커로 감싼다
              if ((e.ctrlKey || e.metaKey) && !e.altKey) {
                const k2 = e.key.toLowerCase();
                if (k2 === 'b') { e.preventDefault(); wrapSelection('**'); return; }
                if (k2 === 'i') { e.preventDefault(); wrapSelection('*'); return; }
                if (k2 === 'u') { e.preventDefault(); wrapSelection('__'); return; }
              }
              if (e.key === 'Enter' && !e.shiftKey) {
                // 스마트 Enter — 열린(닫히지 않은) 코드 펜스 안에서는
                // 커밋이 아니라 줄바꿈 (여러 줄 코드를 타이핑으로 입력 가능)
                const ta2 = e.currentTarget;
                if (isInsideOpenFence(draftText, ta2.selectionStart ?? draftText.length)) {
                  return; // 기본 동작(줄바꿈) 허용
                }
                e.preventDefault();
                saveEdit();
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                cancelEdit();
              }
            }}
            onBlur={() => {
              // 코드 블록 팝업이 열리며 생기는 blur는 커밋이 아니다 —
              // 팝업을 닫으면 편집으로 돌아온다 (삽입 흐름 유지)
              if (codeDlgRef.current || tableDlgRef.current || editToolsRef.current) return;
              setVarAc(null);
              saveEdit();
            }}
            style={{
              position: 'absolute',
              inset: 0,
              boxSizing: 'border-box',
              width: '100%',
              height: '100%',
              border: 'none',
              outline: 'none',
              resize: 'none',
              background: 'transparent',
              // 글자는 미리보기 레이어가 그린다 — textarea는 캐럿·선택만
              color: 'transparent',
              caretColor: textColor,
              fontSize: fontSize * ovr.k,
              fontWeight,
              fontStyle,
              lineHeight: `${lineHeight * ovr.k}px`,
              fontFamily,
              textAlign,
              overflow: 'hidden',
              padding: editPad,
              margin: 0,
            }}
          />
          {varAc && (
            <div role="listbox" data-testid="var-autocomplete"
              style={{ position: 'absolute', left: 0, top: '100%', marginTop: 4, minWidth: 160, maxHeight: 220, overflowY: 'auto', zIndex: 2,
                background: t.surface, border: '1px solid ' + t.border, borderRadius: 8, boxShadow: '0 6px 18px rgba(0,0,0,.16)', padding: 4 }}>
              {varAc.list.map((name, i) => (
                <div key={name} role="option" aria-selected={i === varAc.sel}
                  onMouseDown={(e) => { e.preventDefault(); pickVar(name); }}
                  style={{ padding: '4px 8px', borderRadius: 6, cursor: 'pointer', fontSize: 12.5, fontFamily: CODE_FONT,
                    background: i === varAc.sel ? '#DBEAFE' : 'transparent', color: i === varAc.sel ? '#1D4ED8' : t.text }}>
                  [&amp;{name}]
                </div>
              ))}
            </div>
          )}
        </div>,
        document.body,
      )}

      {hasTags && showTags && !editing && (
        <NodeTagChips
          n={n}
          tagList={tagList}
          t={t}
          onRemove={(tag) => removeNodeTag(n.id, tag)}
          // 숨긴 태그가 있어도 맞는 자리로 — 보이는 목록의 위치를 전체 목록의 위치로 바꾼다
          onMove={readOnly ? undefined : (tag, to) => moveNodeTag(n.id, tag, allTags.indexOf(tagList[to]))}
          fixed={projChips}
          contentInset={nodePadX(n.depth, noShape, contentPadding) + (noShape && n.icon ? 24 : 0)}
          bottomPad={tableCell ? tableBottomReserve : noShape ? NO_SHAPE_PAD_Y : 0}
          onFixedRemove={readOnly ? undefined : (kind) => updateNodeProject(n.id,
            kind === 'date' ? { dateOn: false } : kind === 'assignee' ? { assigneeOn: false } : { progressOn: false })}
          onFixedClick={(kind) => {
            onSelect(n.id);
            useEditorUiStore.getState().setInspectorTab('tag'); // 프로젝트 태그는 '태그' 메뉴에 (2026-10-31)
            // 노트·태그 탭의 해당 입력란으로 (ProjectTagsSection 이 듣는다)
            setTimeout(() => window.dispatchEvent(new CustomEvent('emm:project-focus', { detail: kind })), 50);
          }}
        />
      )}

      {/* Content indicators: leading-icon-sized icons INSIDE the node, right
          of the text (note / link / file / media). sizeNodeForText reserved
          `indicators` width so they all fit within the border. 1 item → opens
          directly; multiple → chooser popover (top overlay, Canvas). */}
      {!editing && contentIcons.length > 0 && (
        <g>
          {contentIcons.map((ic, i) => {
            const icSize = fontSize + 2; // same scale as the node's leading icon
            // right-aligned row inside the box, matching the reserve
            // (indicators * (fontSize + 5) + 4) in sizeNodeForText
            const cx =
              n.x + n.w / 2 - 9 -
              (contentIcons.length - 1 - i) * (fontSize + 5) -
              icSize / 2;
            const cy = n.y + capShift - tableBottomReserve / 2;
            const single = ic.items[0];
            return (
              <g
                key={ic.kind}
                data-node-ind={ic.kind}
                transform={`translate(${cx}, ${cy})`}
                style={{ cursor: 'pointer' }}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  // 인디케이터를 눌러도 노드 자체는 항상 선택된다 —
                  // 노드 오른쪽(아이콘 영역) 클릭이 무반응이던 문제 방지.
                  onSelect(n.id);
                  if (basic) return;
                  // 노트(종류별): 그 종류의 노트만 담은 읽기 전용 뷰어
                  // 팝업을 연다 (Canvas의 NoteViewerPopover).
                  if (isNoteKind(ic.kind)) { onOpenPopover?.(n.id, ic.kind); return; }
                  if (ic.count > 1) { onOpenPopover?.(n.id, ic.kind); return; }
                  // 링크는 외부 URL 그대로. 첨부(파일/미디어)는 반드시
                  // openAttachment 로 — 서버 첨부 저장소(B9)의 URL 은 인증
                  // 토큰을 붙여야 열린다 (2026-08-03 dev 보고: 단수 첨부
                  // 클릭만 window.open 직행이라 401 로 조회가 안 됐다.
                  // 복수는 ChooserPopover→openAttachment 라 정상이었다).
                  if (ic.kind === 'link') {
                    if (single?.url) window.open(single.url, '_blank', 'noopener');
                    return;
                  }
                  // 연결 맵 — 그 맵을 새 탭에서 연다 (2026-10-14)
                  if (ic.kind === 'linkmap') {
                    if (single?.url) openMapInNewTab(single.url);
                    return;
                  }
                  if (single) openAttachment(single.label, single.url, single.id ? { nodeId: n.id, attachmentId: single.id } : undefined);
                }}
                onDoubleClick={(e) => e.stopPropagation()}
              >
                <title>{ic.title}</title>
                {ic.kind === 'linkmap' ? (
                  // 연결 맵 배지 — 고칠 수 있으면 청록, 보기만이면 회색, 없는 맵이면 빨강
                  <LinkMapGlyph size={icSize + 2} state={useLinkedMapStore.getState().entries[n.linkMapId ?? '']?.state} />
                ) : isNoteKind(ic.kind) ? (
                  // 노트 종류별 배지 글리프 — 문단 T / 코드 C / 표 ⊞ / 체크 ✓
                  <NoteTypeGlyph kind={ic.kind} size={icSize + 2} />
                ) : ic.kind === 'file' && ic.items.length > 0 && ic.items.every((it) => isMarkdownName(it.label)) ? (
                  // 마크다운 첨부만 있으면 클립 대신 MD 문서 아이콘 (2026-10-31)
                  <MarkdownFileGlyph size={icSize + 2} />
                ) : ic.kind === 'link' || ic.kind === 'file' ? (
                  // 이모지 대신 진한 SVG 글리프(지구본+체인 / 클립) —
                  // OS에 따라 흐리게 렌더링되는 문제 해소
                  <IndicatorGlyph kind={ic.kind} size={icSize + 2} />
                ) : (
                  <text y={icSize * 0.36} fontSize={icSize} textAnchor="middle">{ic.icon}</text>
                )}
                {ic.count > 1 && (
                  <text x={icSize / 2 + 2} y={-icSize / 2 + 3} fontSize="8" fontWeight="700" fill={t.primary} textAnchor="middle">
                    {ic.count}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      )}

      {openKind && !editing && <OpenBadge n={n} kind={openKind} active={clickToOpen} />}

      {/* [협업 UI 숨김 — MVP] 노드 아래 "○○○ 편집 중" 배지(협업자 수정위치 표시).
          협업 기능(V2) 개발 시 featureFlags.ts의 COLLAB_PRESENCE_UI를 true로
          바꾸면 다시 표시된다. 코드는 삭제하지 않고 보존. */}
      {COLLAB_PRESENCE_UI && lockedBy && !editing && (
        <g transform={`translate(${n.x}, ${n.y + n.h / 2 + 14 - tableBottomReserve})`}>
          <rect x={-46} y={-9} width={92} height={18} rx={9} fill={(t as any)[lockedBy.colorKey]} />
          <text x="-32" y="4" fontSize="10" fill="#fff" fontWeight="600">
            ✏
          </text>
          <text x="-16" y="4" fontSize="10" fill="#fff" fontWeight="600" textAnchor="start">
            {tr('editor.node.editingBy', { name: lockedBy.name })}
          </text>
        </g>
      )}

      {editing && !readOnly && !basic && editTools?.kind === 'menu' && <NodeEditContextMenu
        t={t} x={editTools.x} y={editTools.y} onClose={closeEditTools} onPaste={(plain) => void pasteFromMenu(editTools, plain)}
        onCharacters={() => { clipboardRequest.current = null; updateEditTools({ ...editTools, kind: 'characters' }); }} />}
      {editing && !readOnly && !basic && editTools?.kind === 'characters' && <NodeCharacterDialog t={t}
        onClose={closeEditTools} onInsert={(text) => {
          closeEditTools();
          if (validEditTarget(editTools) && text) insertEditText(editTools, text);
        }} />}

      {/* 코드 블록 팝업 편집기 — { } 버튼(삽입) / 패널 더블클릭·언어 라벨(수정) */}
      {!readOnly && codeDlg && (
        <CodeBlockDialog
          t={t}
          initialLang={codeDlg.mode === 'edit' ? parseMdCodes(String(srcText || ''))[codeDlg.index]?.lang : undefined}
          initialCode={codeDlg.mode === 'edit' ? parseMdCodes(String(srcText || ''))[codeDlg.index]?.code.join('\n') : undefined}
          onCancel={() => {
            setCodeDlg(null);
            if (editing) window.setTimeout(() => textareaRef.current?.focus(), 0);
          }}
          onSave={(lang, code) => {
            if (n._mediaFolded) { useDocumentStore.getState().setContentFolded(n.id, false); setCodeDlg(null); return; }
            if (codeDlg.mode === 'insert') {
              // 편집 중 커서 위치에 새 블록 삽입 — 편집은 계속
              const next = spliceCodeBlock(draftText, codeDlg.cursor, lang, code);
              setDraftText(next);
              window.setTimeout(() => textareaRef.current?.focus(), 0);
            } else {
              // 그 블록(index 번째 펜스)을 통째로 교체하고 바로 저장
              updateNodeText(n.id, replaceCodeBlock(String(srcText || ''), lang, code, codeDlg.index));
            }
            setCodeDlg(null);
          }}
        />
      )}

      {/* 표 팝업 편집기 — ⊞ 버튼(격자 크기 → 삽입) / 표 더블클릭(수정) */}
      {!readOnly && tableDlg && (() => {
        const src = tableDlg.mode === 'edit' ? (tableDlg.inDraft ? draftText : String(srcText || '')) : '';
        const parsed = tableDlg.mode === 'edit' ? (parseMdTables(src)[tableDlg.index] ?? null) : null;
        const initialMd = parsed ? buildMdTable(parsed.headers, parsed.rows, parsed.aligns) : undefined;
        const size = tableDlg.mode === 'insert' ? { rows: tableDlg.rows, cols: tableDlg.cols } : undefined;
        return (
          <TableDialog
            t={t}
            initialMd={initialMd}
            initialSize={size}
            onCancel={() => {
              setTableDlg(null);
              if (editing) window.setTimeout(() => textareaRef.current?.focus(), 0);
            }}
            onSave={(md) => {
              if (n._mediaFolded) { useDocumentStore.getState().setContentFolded(n.id, false); setTableDlg(null); return; }
              if (tableDlg.mode === 'insert') {
                setDraftText(spliceMdTable(draftText, tableDlg.cursor, md));
                window.setTimeout(() => textareaRef.current?.focus(), 0);
              } else if (tableDlg.inDraft) {
                setDraftText(replaceMdTable(draftText, md, tableDlg.index));
                window.setTimeout(() => textareaRef.current?.focus(), 0);
              } else {
                updateNodeText(n.id, replaceMdTable(String(srcText || ''), md, tableDlg.index));
              }
              setTableDlg(null);
            }}
          />
        );
      })()}

      <defs>
        <filter id="nodeShadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow
            dx="0"
            dy="2"
            stdDeviation="3"
            floodColor={(t.name as ThemeName) === 'dark' ? '#000' : '#6B4A1A'}
            floodOpacity={(t.name as ThemeName) === 'dark' ? 0.6 : 0.18}
          />
        </filter>
      </defs>
    </g>
  );
}

/**
 * Site·Login 표식 (2027-01-02) — 노드 오른쪽 위 모서리에 걸친다. 태그가 아니라 바로 열기 설정에서
 * 저절로 생기므로 노드 크기·배치에는 넣지 않는다(켜고 꺼도 맵이 움직이지 않는다). 연결 번호는
 * DOM 에 적지 않는다 — 화면을 떠 가는 그림·인쇄에 남지 않게. 뷰어(exportHtml drawNode)와 같은 자리.
 */
function OpenBadge({ n, kind, active }: { n: RenderableNode; kind: 'site' | 'login'; active: boolean }) {
  const tr = useTr();
  const label = kind === 'login' ? 'Login' : 'Site';
  const w = kind === 'login' ? 36 : 30;
  const x = n.x + n.w / 2 + 4 - w, y = n.y - n.h / 2 - 8;
  return (
    <g data-open-badge={kind} opacity={active ? 1 : 0.45}>
      <title>{!active ? tr('editor.open.tipOff') : kind === 'login' ? tr('editor.open.tipLogin') : tr('editor.open.tipSite', { url: firstHttpLink(n.links) ?? '' })}</title>
      <rect x={x} y={y} width={w} height={15} rx={7.5} fill={kind === 'login' ? '#0F766E' : '#1D4ED8'} stroke="#FFFFFF" strokeWidth="1" />
      <text x={x + w / 2} y={y + 11} textAnchor="middle" fontSize="9.5" fontWeight={700} fill="#FFFFFF">{label}</text>
    </g>
  );
}

/** 연결 맵 배지 (2026-10-14) — 둥근 사각 + 작은 맵(가지 셋) + 바깥 화살표 */
function LinkMapGlyph({ size, state }: { size: number; state?: string }) {
  const s = size / 24;
  const fill = state === 'missing' || state === 'skipped' ? '#B91C1C'
    : state === 'readonly' ? '#64748B' : '#0F766E';
  return (
    <g transform={`scale(${s}) translate(-12,-12)`} data-link-state={state ?? 'editable'}>
      <rect x="2" y="2" width="20" height="20" rx="5" fill={fill} />
      <g stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" fill="none">
        <path d="M7 12 H11 M11 12 L15 8 M11 12 L15 16" />
      </g>
      <circle cx="7" cy="12" r="2.2" fill="#FFFFFF" />
      <circle cx="16" cy="8" r="1.6" fill="#FFFFFF" />
      <circle cx="16" cy="16" r="1.6" fill="#FFFFFF" />
    </g>
  );
}

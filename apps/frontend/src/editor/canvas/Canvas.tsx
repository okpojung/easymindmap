import { flushSync } from 'react-dom';
import { computeCenterAlignmentGuides } from './centerAlignmentGuides';
import { canvasBackgroundStyle } from './canvasBackground';
// File: src/editor/canvas/Canvas.tsx
// Version: MVP-Layout-Canvas-Viewport-v2
// - Layout (incl. per-node overrides) comes from computeLayout().
// - Viewport controls:
//   · mouse wheel / trackpad pinch → zoom anchored at the cursor
//   · Pan(Hand) mode or middle button drag → pan (Pan 모드 배지·테두리 표시)
//   · drag on empty canvas (normal mode) → rubber-band multi-select
//   · +, - → zoom step · 0 → reset view · H → toggle Hand(pan) mode
//   · Fit button → fit the whole map into the view

import {
  useCallback,
  useEffect,
  useMemo,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type MouseEvent,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { ThemeTokens } from '@/components/design-tokens/theme';
import { useCodeRenderEpoch } from '@/editor/node-renderer/useCodeRenderEpoch';
import type { LayoutType, SampleMap, Collaborator } from '@/editor/__samples__/types';
import { computeLayout } from '@/layout/LayoutEngine';
import { normalizeLayoutType } from '@/layout/normalizeLayoutType';
import { setLevelFontConfig, setLevelShapeConfig } from '@/editor/node-renderer/sizeNodeForText';
import { NodeRenderer } from '@/editor/node-renderer/NodeRenderer';
import { I } from '@/components/icons';
import { NodeIndicators } from '@/editor/node-renderer/NodeIndicators';
import type { LaidOutNode } from '@/layout/types';
import {
  nodeContentIndicators,
  isNoteKind,
  notesOfKind,
  NOTE_KIND_META,
  type ContentKind,
} from '@/editor/node-renderer/nodeContent';
import { NoteViewerPopover } from './NoteViewerPopover';
import { EdgeRenderer } from '@/editor/edge-renderer/EdgeRenderer';
import { collectTableFrames } from './tableFrameGeometry';
import { TableGridLayer } from './TableGridLayer';
import { hasUnderline } from '@/editor/node-renderer/noShapeNode';
import { applyMediaView } from '@/editor/node-renderer/mediaView';
import { applyVariableView, variableResults } from '@/utils/variables/mapVariables';
import { useVarDbStore } from '@/stores/varDbStore';
import { useCloudStore } from '@/stores/cloudStore';
import { treeEdgePath } from '@/editor/edge-renderer/edgePaths';
import { collapseAnchor, type FallbackDir } from '@/editor/canvas/collapseAnchor';
import { CanvasCursorLayer } from './CanvasCursorLayer';
import { Minimap } from './Minimap';
import { canvasWheelScroll, canvasWheelZoomFactor } from './canvasWheel';
import { readableTextOn } from '@/editor/node-renderer/resolveNodeColors';
import { zoneAxesFor, zoneAt } from './dropGeometry';
import { isViewerLocked, useDocumentStore } from '@/stores/documentStore';
import { useViewportStore, logViewport, readViewportLog } from '@/stores/viewportStore';
import { useEditorUiStore } from '@/stores/editorUiStore';
import { useInteractionStore } from '@/stores/interactionStore';
import { CanvasFloatingToolbar } from './CanvasFloatingToolbar';
import { ConnectorLayer } from './ConnectorLayer';
import { completeConnection } from '@/stores/completeConnection';
import { buildBranchTargets } from './branchConnectorGeometry';
import { ChooserPopover } from './ChooserPopover';
import { extractClipboardImage } from '@/utils/clipboardImage';
import { clipboardImageName, pasteIntent } from '@/utils/pasteIntent';
import { attachmentKindFor } from '@/utils/attachmentKind';
import { hasForeignMapMarker, stripForeignMapMarkers } from '@/utils/foreignClipboard';
import {
  collectSubtrees, isNodeClipToken, stashNodes, takeStashed,
} from '@/utils/nodeClipboard';
import { reassignIds } from '@/utils/aiProjectContext';
import { beginAttachBatch } from '@/components/attachments/attachTarget';
import { captureDropHandles } from '@/utils/localAttachments';
import { pickHandles, splitDroppedFiles, urlFromDrop } from '@/utils/droppedLinks';
import { extractArticleContent, probeArticleImages } from '@/utils/articleContent';
import { tr, useLang } from '@/i18n';
import { usePhoneLayout, isCoarseNow } from '@/hooks/useViewport';
import { primeTouchKeyboard } from './touchKeyboard';
import { NodeActionMenu, type NodeActionItem } from './NodeActionMenu';
import { canDirectOpen, directOpenKind, openNodeTarget, shouldDirectOpen } from '@/utils/directOpen';
import { openLoginSite, useLoginLockerEnabled } from '@pro';
import { createLatestFrameQueue, type LatestFrameQueue } from './panFrame';
import { cameraTransform, usePanRenderSnapshot, type PanPoint } from './usePanRenderSnapshot';

export interface CanvasEditingPolicy { mode: 'basic' | 'full'; readOnly: boolean; nodeIndicators?: boolean; stylePainter?: boolean }

interface Props {
  editingPolicy?: CanvasEditingPolicy;
  t: ThemeTokens;
  sample: SampleMap;
  layoutType: LayoutType;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  collabs: Collaborator[];
}

// 첫 화면에서 중심 주제를 위쪽에 두는 레이아웃(아래로 자란다)과 그 위 여백 — homeArmed 효과
const HOME_TOP_LAYOUTS = new Set(['tree-right', 'tree-left', 'tree-down', 'process-tree-right', 'process-tree-left']);
const HOME_TOP_GAP = 72;
// 뷰포트 컬링 — 이 노드 수부터 화면 근처만 그린다 (작은 맵은 예전처럼 전부)
const CULL_MIN_NODES = 400;
// 화면 크기의 이 배율만큼 사방으로 더 그린다 (0.5 = 화면 절반씩)
const CULL_MARGIN = 0.5;

// 큰 맵(수백 노드)도 '맵 전체 맞추기'가 전부 담을 수 있게 최소 2%
// (viewportStore의 하한과 반드시 같아야 한다 — 다르면 fit이 잘린다)
const ZOOM_MIN = 2;
const ZOOM_MAX = 400;

// ── 손가락 조작 (모바일 웹, 2026-10-05) ──
// 길게 누르기 = 노드 메뉴 · 누른 채 이만큼 움직이면 톡이 아니다(화면 px)
const LONG_PRESS_MS = 500;
const TAP_SLOP = 8;
// 손가락으로 노드를 끌기 시작하는 거리 — 마우스(4)보다 크게: 톡이 떨려도 끌리지 않게
const TOUCH_DRAG_START = 10;
// 폰 폭에서 맞추기 여백 — 위는 캔버스 도구 모음 높이만큼 더 비운다 (화면 px)
const COMPACT_FIT_MARGIN = { top: 64, side: 16, bottom: 20 };

function clampZoom(v: number) {
  return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, v));
}

/** Pan 모드 안내가 떠 있는 시간 — 마지막 0.6초에 흐려진다(global.css `mm-pan-hint`) */
const PAN_HINT_MS = 4000;

export function Canvas({
  t,
  sample,
  layoutType,
  selectedId,
  onSelect,
  collabs,
  editingPolicy,
}: Props) {
  const storedReadOnly = useCloudStore((s) => !!s.readOnlyInfo);
  const effectivePolicy = useMemo<CanvasEditingPolicy | undefined>(() => editingPolicy
    ? { ...editingPolicy, readOnly: editingPolicy.readOnly || storedReadOnly }
    : storedReadOnly ? { mode: 'full', readOnly: true } : undefined, [editingPolicy, storedReadOnly]);
  const policyRef = useRef(effectivePolicy);
  policyRef.current = effectivePolicy;
  const basic = effectivePolicy?.mode === 'basic';
  const isReadOnly = () => policyRef.current?.readOnly === true;
  const isBasic = () => policyRef.current?.mode === 'basic';
  // 언어가 바뀌면 다시 그린다 — 화면 문자열은 tr() 로 (콜백 안에서도 부르는 순간의 언어)
  useLang();
  // 폰 폭 — 첫 화면은 맵 전체 맞추기, 도구 모음·안내 칩은 좁게 (모바일 웹, 2026-10-05)
  const compact = usePhoneLayout();
  // 캔버스 viewBox를 "실제 컨테이너 픽셀 크기"로 맞춘다 — 예전 고정
  // 1400×760 viewBox는 화면 폭에 맞춰 통째로 축소되어, 줌 100%인데도
  // 글자가 실제 px보다 작게 보였다 (HTML 뷰어와 크기가 달라 보이던 원인).
  // 이제 100% = 1 world unit = 1 CSS px — 뷰어와 동일 배율.
  const [vpSize, setVpSize] = useState({ w: 1400, h: 760 });
  const W = vpSize.w;
  const H = vpSize.h;
  const CX = W / 2;
  const CY = H / 2;

  const canvasStyle = useDocumentStore((state) => state.map.settings?.canvas);
  const addChildNode = useDocumentStore((state) => state.addChildNode);
  const appendChildren = useDocumentStore((state) => state.appendChildren);
  const addSiblingNode = useDocumentStore((state) => state.addSiblingNode);
  const addParentNode = useDocumentStore((state) => state.addParentNode);
  const deleteNode = useDocumentStore((state) => state.deleteNode);
  const deleteNodesBulk = useDocumentStore((state) => state.deleteNodesBulk);
  const applyStyleSnapshot = useDocumentStore((state) => state.applyStyleSnapshot);
  const moveNodeRelative = useDocumentStore((state) => state.moveNodeRelative);
  const moveNodesRelative = useDocumentStore((state) => state.moveNodesRelative);
  const expandSubtree = useDocumentStore((state) => state.expandSubtree);
  const collapseSubtree = useDocumentStore((state) => state.collapseSubtree);
  const toggleCollapse = useDocumentStore((state) => state.toggleCollapse);
  const addNodeLink = useDocumentStore((state) => state.addNodeLink);
  const addNodeAttachment = useDocumentStore((state) => state.addNodeAttachment);
  const setNodeImage = useDocumentStore((state) => state.setNodeImage);
  const setNodeImages = useDocumentStore((state) => state.setNodeImages);
  const undo = useDocumentStore((state) => state.undo);
  const redo = useDocumentStore((state) => state.redo);
  const setBranchSide = useDocumentStore((state) => state.setBranchSide);
  const setCenterPos = useDocumentStore((state) => state.setCenterPos);
  const setMultiAddOpen = useEditorUiStore((state) => state.setMultiAddOpen);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const worldRef = useRef<SVGGElement | null>(null);
  const endPanRef = useRef<(flush?: boolean, clientX?: number, clientY?: number) => void>(() => {});
  const cancelCameraRef = useRef<(flush?: boolean) => void>(() => {});
  const ownCameraWrite = useRef(false);
  const zoom = useViewportStore((s) => s.zoom);
  const panRender = usePanRenderSnapshot(W, H, (x, y, z) => {
    const value = cameraTransform(CX, CY, x, y, z);
    if (worldRef.current?.getAttribute('transform') !== value) worldRef.current?.setAttribute('transform', value);
    if (containerRef.current) containerRef.current.style.backgroundPosition = `${x}px ${y}px`;
  });
  const storePanX = panRender.panX;
  const storePanY = panRender.panY;
  const panMode = useViewportStore((s) => s.panMode);
  /**
   * Pan 모드 안내는 **켜는 순간 4초만** 보인다 (2026-10-05 사용자 요청 — 폰
   * 화면 위쪽을 늘 크게 차지했다). 그 뒤에도 Pan 모드인 것은 주황 테두리와
   * 강조된 ✋ 단추(데스크톱은 정보 칩의 '· Pan 모드')로 남는다.
   */
  const [panHintVisible, setPanHintVisible] = useState(false);
  useEffect(() => {
    if (!panMode) { setPanHintVisible(false); return; }
    setPanHintVisible(true);
    const id = window.setTimeout(() => setPanHintVisible(false), PAN_HINT_MS);
    return () => window.clearTimeout(id);
  }, [panMode]);
  // 새 중심주제 배치 모드 (2026-10-02) — 툴바 [새 중심주제] 가 켜고, 빈 캔버스
  // 클릭이 그 자리에 중심을 만들며 끈다. 전에는 누르는 즉시 맨 오른쪽에 자동
  // 배치돼 "원하는 위치에 추가할 수 없다"(사용자 보고).
  const placingCenter = useViewportStore((s) => s.placingCenter);
  const setPlacingCenter = useViewportStore((s) => s.setPlacingCenter);
  const addCenter = useDocumentStore((state) => state.addCenter);
  const fitRequestId = useViewportStore((s) => s.fitRequestId);
  const centerRequest = useViewportStore((s) => s.centerRequest);
  const homeArmed = useViewportStore((s) => s.homeArmed);
  const homeSeq = useViewportStore((s) => s.homeSeq);
  // ★ **첫 화면 보호** (2026-10-01 사용자 보고: 새로고침해도 중심 주제가 화면 아래쪽에 —
  // 제 환경에선 재현되지 않았다). 문서를 연 뒤 사용자가 **아무 조작도 하기 전**(캔버스
  // 포인터·휠·키 — document 수준에서 듣는다)에는, 스토어의 pan 이 어떤 경로로 어떻게
  // 바뀌어 있든 **렌더 단계에서 첫 화면 pan 을 쓴다**. 효과(아래 homeArmed)가 스토어를
  // 맞추지만 그것이 어떤 이유로 비껴가도 화면은 맞는다. 첫 조작 뒤에는 스토어 그대로.
  const [gestureSinceHome, setGestureSinceHome] = useState(false);
  useEffect(() => { setGestureSinceHome(false); }, [homeSeq]);
  useEffect(() => {
    const mark = (e: Event) => {
      const tg = e.target as Element | null;
      logViewport('gesture', [e.type, tg?.tagName, (tg as HTMLElement | null)?.getAttribute?.('data-testid') ?? (tg as HTMLElement | null)?.id ?? '', (e as KeyboardEvent).key ?? '']);
      setGestureSinceHome(true);
    };
    document.addEventListener('pointerdown', mark, true);
    document.addEventListener('wheel', mark, true);
    document.addEventListener('keydown', mark, true);
    return () => {
      document.removeEventListener('pointerdown', mark, true);
      document.removeEventListener('wheel', mark, true);
      document.removeEventListener('keydown', mark, true);
    };
  }, []);
  const setZoom = useViewportStore((s) => s.setZoom);
  const setPan = useViewportStore((s) => s.setPan);
  const zoomIn = useViewportStore((s) => s.zoomIn);
  const zoomOut = useViewportStore((s) => s.zoomOut);
  const togglePanMode = useViewportStore((s) => s.togglePanMode);
  const requestFit = useViewportStore((s) => s.requestFit);
  const resetView = useViewportStore((s) => s.reset);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      if (r.width > 50 && r.height > 50) {
        cancelCameraRef.current();
        setVpSize({ w: Math.round(r.width), h: Math.round(r.height) });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    panX0: number;
    panY0: number;
    moved: boolean;
    viewScale?: number;
    buttonMask?: number;
    /** 아직 포인터를 잡지 않았다 — 움직이기 시작하면 그때 잡는다 (Pan 모드에서
     *  노드를 눌렀을 때. 바로 잡으면 click 이 노드가 아니라 svg 로 간다) */
    needsCapture: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);
  // 지금(또는 방금) 누른 제스처 (2027-01-02) — 바로 열기가 끌기·길게 누르기·편집 마치기를
  // 열기로 오인하지 않게 하고, 끌지 않은 우클릭만 노드 메뉴로 잇는다.
  const pressRef = useRef({ x: 0, y: 0, button: 0, nodeId: null as string | null, moved: false, long: false, editing: false });
  const [nodeMenu, setNodeMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  // Consume the release click before it reaches node/tool click handlers.
  const centerDragClickRef = useRef(false);

  // Node drag-and-drop (reparent) state
  const nodeDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    id: string;
    dragging: boolean;
    /**
     * 두 번째 이후의 **중심주제 루트**를 끄는 중 (2026-09-15). 다른 노드처럼
     * 부모를 바꾸는 것이 아니라 **자리를 옮긴다** — 드롭존 없이 놓은 자리를
     * 첫 중심 루트 기준 상대 좌표로 저장한다(setCenterPos). 첫 중심('root')
     * 은 원점이라 끌 수 없다.
     */
    center?: boolean;
    geometry?: { x: number; y: number; startX: number; startY: number; w: number; h: number };
  } | null>(null);
  const [centerGuides, setCenterGuides] = useState<ReturnType<typeof computeCenterAlignmentGuides>>([]);
  const cancelNodeDrag = () => { nodeDragRef.current = null; dropZoneRef.current = null; setDropZone(null); setDragGhost(null); setCenterGuides([]); };
  useEffect(() => {
    const cancel = (e: KeyboardEvent) => { if (e.key === 'Escape') cancelNodeDrag(); };
    window.addEventListener('keydown', cancel);
    const unsubscribe = useDocumentStore.subscribe((state, prev) => { if (state.docOrigin !== prev.docOrigin || state.docEpoch !== prev.docEpoch || state.past.length < prev.past.length) cancelNodeDrag(); });
    return () => { window.removeEventListener('keydown', cancel); unsubscribe(); nodeDragRef.current = null; };
  }, []);
  type DropPosition = 'child' | 'parent' | 'before' | 'after';
  const [dropZone, setDropZone] = useState<{ targetId: string; position: DropPosition } | null>(null);
  // 렌더 타이밍과 무관하게 항상 "마지막 move에서 계산한" 드롭존 —
  // 상태(dropZone)를 폴백으로 쓰면 렌더가 늦을 때 낡은 값이 드롭을
  // 가로채(제자리 재삽입 = 이동 안 된 것처럼 보임) 버그가 된다.
  const dropZoneRef = useRef<typeof dropZone>(null);

  // Visible ghost of the node being dragged (world coords).
  // flip: 방사형·양쪽에서 반대쪽 빈 공간 위 — 놓으면 좌/우 이동됨을 안내
  // count: 다중 선택 드래그면 함께 옮겨지는 노드 수 (2 이상일 때 배지)
  const [dragGhost, setDragGhost] = useState<{
    x: number; y: number; w: number; h: number; flip?: 'left' | 'right' | null;
    count?: number;
  } | null>(null);

  // 러버밴드(드래그 사각형) 다중 선택 — Pan 모드가 아닐 때 빈 캔버스 드래그.
  // 사각형에 걸친 노드 전체가 multiSelectedIds가 되어 스타일 일괄 적용 대상.
  const marqueeRef = useRef<{
    pointerId: number; x0: number; y0: number; moved: boolean;
  } | null>(null);
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  // Pan 드래그 중 여부 — 커서 grab → grabbing 전환용
  const [panning, setPanning] = useState(false);
  const [panMoved, setPanMoved] = useState(false);
  const panFrames = useRef<LatestFrameQueue<PanPoint> | null>(null);
  if (!panFrames.current) panFrames.current = createLatestFrameQueue<PanPoint>({
    requestFrame: cb => window.requestAnimationFrame(cb),
    cancelFrame: id => window.cancelAnimationFrame(id),
    apply: p => {
      if (!dragRef.current) return;
      ownCameraWrite.current = true;
      try { useViewportStore.getState().setPan(p.panX, p.panY, false); }
      finally { ownCameraWrite.current = false; }
    },
  });
  const endPan = useCallback((flush = true, clientX?: number, clientY?: number) => {
    const d = dragRef.current;
    if (!d) { panFrames.current?.cancel(); panRender.end(); setPanning(false); setPanMoved(false); return; }
    if (flush) {
      if (clientX !== undefined && clientY !== undefined) {
        const k = d.viewScale || 1;
        const dx = (clientX - d.startX) / k, dy = (clientY - d.startY) / k;
        if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
        if (dx || dy || d.moved) panFrames.current?.push({ panX: d.panX0 + dx, panY: d.panY0 + dy });
      }
      panFrames.current?.flush();
    } else panFrames.current?.cancel();
    dragRef.current = null;
    panRender.end();
    setPanning(false);
    setPanMoved(false);
    if (d.moved) {
      suppressClickRef.current = true;
      logViewport('panEnd', [useViewportStore.getState().panX, useViewportStore.getState().panY]);
    }
  }, [panRender.end]);
  endPanRef.current = endPan;
  useLayoutEffect(() => {
    const blur = () => cancelCameraRef.current();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') cancelCameraRef.current(); };
    const up = (e: globalThis.MouseEvent) => {
      const mask = dragRef.current?.buttonMask;
      if (mask === (e.button === 2 ? 2 : e.button === 1 ? 4 : 1)) endPanRef.current(true, e.clientX, e.clientY);
    };
    window.addEventListener('blur', blur);
    window.addEventListener('keydown', key);
    window.addEventListener('mouseup', up);
    const docOff = useDocumentStore.subscribe((s, old) => {
      if (s.docEpoch !== old.docEpoch || s.docOrigin !== old.docOrigin) cancelCameraRef.current(false);
    });
    const viewOff = useViewportStore.subscribe((s, old) => {
      if (ownCameraWrite.current) return;
      if (s.zoom !== old.zoom || s.panX !== old.panX || s.panY !== old.panY
          || s.homeSeq !== old.homeSeq || s.fitRequestId !== old.fitRequestId || s.centerRequest !== old.centerRequest) cancelCameraRef.current(false);
    });
    return () => {
      window.removeEventListener('blur', blur);
      window.removeEventListener('keydown', key);
      window.removeEventListener('mouseup', up);
      docOff(); viewOff();
      panFrames.current?.cancel();
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = undefined;
      touchTapRef.current = null;
      pinchRef.current = null;
      touchPtsRef.current.clear();
      dragRef.current = null;
    };
  }, []);

  // Multi-item content chooser popover (link/file/media), rendered on the TOP
  // overlay so other nodes never cover it.
  const [popover, setPopover] = useState<{ nodeId: string; kind: ContentKind } | null>(null);
  // NodeRenderer(memo)에 넘기는 **안정된 콜백** — 노드마다 새 클로저를 만들면 memo 가
  // 죽어 렌더마다 노드 전부를 다시 그린다 (2026-09-30). selectOne 은 렌더마다 새로
  // 만들어지는 함수라 ref 로 최신 것을 가리킨다.
  const selectOneRef = useRef<(id: string | null) => void>(() => {});
  const onSelectNode = useCallback((id: string) => selectOneRef.current(id), []);
  const onOpenPopover = useCallback((nodeId: string, kind: ContentKind) =>
    setPopover((p) => (p && p.nodeId === nodeId && p.kind === kind ? null : { nodeId, kind })), []);
  // 붙여넣기 안내 — 붙일 것이 없거나(다른 앱의 자리표시 텍스트) 이 탭에
  // 원본이 없을 때 "아무 반응 없음"으로 보이지 않게 한 줄 띄운다.
  const [pasteNotice, setPasteNotice] = useState<string | null>(null);
  const noticeTimer = useRef<number | undefined>(undefined);
  const notifyPaste = useCallback((msg: string) => {
    setPasteNotice(msg);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setPasteNotice(null), 7000);
  }, []);

  // "Focus selected" mode — when set, the viewport is zoomed to a node's subtree.
  const [focusedId, setFocusedId] = useState<string | null>(null);

  // Node currently hovered — reveals the collapse affordance (● dot) on the
  // node's children-connector start.
  const [hoverNodeId, setHoverNodeId] = useState<string | null>(null);

  const spacingX = useEditorUiStore((s) => s.spacingX);
  // 미니맵 — 상태바 버튼 · Alt+H
  const minimapOpen = useEditorUiStore((s) => s.minimapOpen);
  const toggleMinimap = useEditorUiStore((s) => s.toggleMinimap);
  const setMinimapOpen = useEditorUiStore((s) => s.setMinimapOpen);
  // 미니맵을 **여는 순간 배율을 100% 로** 맞춘다 (2026-09-21 사용자 요청:
  // "열 때는 기본적으로 100% 로 맞추어 열어 달라"). 화면 중앙의 world 점은
  // 그대로 두고 배율만 바꾼다 — pan 을 그대로 두면 중심이 밀린다
  // (viewBox = (w − C)·s + C + pan). 열린 뒤 배율 조정은 자유.
  const minimapWasOpen = useRef(minimapOpen);
  useEffect(() => {
    const was = minimapWasOpen.current;
    minimapWasOpen.current = minimapOpen;
    if (!minimapOpen || was) return;
    const vp = useViewportStore.getState();
    if (vp.zoom === 100) return;
    const s = vp.zoom / 100;
    const wx = CX - vp.panX / s; // viewBox 중앙의 world 점 (clientToWorld 와 같은 식)
    const wy = CY - vp.panY / s;
    setZoom(100);
    setPan(-(wx - CX), -(wy - CY)); // panForCenter(wx, wy, 100)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [minimapOpen]);
  const spacingY = useEditorUiStore((s) => s.spacingY);
  // 편집 중인 노드 — +/− 추가 인디케이터를 숨겨 편집창·미니 툴바와
  // 겹치지 않게 한다.
  const editingNodeId = useInteractionStore((s) => s.editingNodeId);
  const multiSelectedIds = useInteractionStore((s) => s.multiSelectedIds);
  const searchHitId = useInteractionStore((s) => s.searchHitId);
  const setSearchHitId = useInteractionStore((s) => s.setSearchHitId);
  // 스타일 복사(붓) 모드 (2026-09-19) — 우상단 툴바 붓 버튼이 켠다.
  // 켜져 있는 동안 커서 오른쪽 아래에 붓 아이콘이 따라다닌다(brushPos 는
  // 캔버스 컨테이너 기준 px). 노드 클릭·러버밴드 = 칠하기, ESC·빈 캔버스
  // 클릭·버튼 재클릭 = 해제. 규칙: docs/03-editor-core/node/05-node-style.md §20
  const stylePainter = useInteractionStore((s) => s.stylePainter);
  const setStylePainter = useInteractionStore((s) => s.setStylePainter);
  // 태그 붙이기(붓) 모드 (2026-11-11) — 태그 탭에서 이 맵의 태그를 고르면 켜진다. 노드 클릭·러버밴드 = 붙이기, ESC·빈 곳 클릭 = 해제
  const tagPainter = useInteractionStore((s) => s.tagPainter);
  const setTagPainter = useInteractionStore((s) => s.setTagPainter);
  const addTagToNodes = useDocumentStore((s) => s.addTagToNodes);
  const [brushPos, setBrushPos] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!stylePainter && !tagPainter) { setBrushPos(null); return; }
    const onMove = (e: PointerEvent) => {
      const el = containerRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      setBrushPos(inside ? { x: e.clientX - r.left, y: e.clientY - r.top } : null);
    };
    window.addEventListener('pointermove', onMove);
    return () => window.removeEventListener('pointermove', onMove);
  }, [stylePainter, tagPainter]);
  // 태그 붙이기 모드는 왼쪽 태그 탭에서 켜므로 키보드 초점이 캔버스 밖일 수 있다 — Esc 는 어디서 눌러도 끈다
  useEffect(() => {
    if (!tagPainter) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setTagPainter(null); };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [tagPainter, setTagPainter]);
  const setMultiSelectedIds = useInteractionStore((s) => s.setMultiSelectedIds);
  const multiSet = useMemo(() => new Set(multiSelectedIds), [multiSelectedIds]);

  // 연결선 (2026-09-22) — 툴바 [연결] 이 connectMode 를 켜면 다음에 누르는 노드가
  // 끝점이 된다. 연결선을 고르면 노드 선택은 풀리고 속성 패널(스타일 탭)에
  // 연결선 패널이 뜬다. Delete = 삭제 · Esc = 모드 취소/선택 해제.
  // 규칙: docs/03-editor-core/canvas/10-canvas.md §31
  const selectedConnectorId = useInteractionStore((s) => s.selectedConnectorId);
  const setSelectedConnectorId = useInteractionStore((s) => s.setSelectedConnectorId);
  const connectMode = useInteractionStore((s) => s.connectMode);
  const setConnectMode = useInteractionStore((s) => s.setConnectMode);
  const removeConnector = useDocumentStore((s) => s.removeConnector);
  const setInspectorTab = useEditorUiStore((s) => s.setInspectorTab);
  const selectConnector = (id: string) => {
    // 연결 모드에서 다른 연결선(라벨·선)을 누르면 — 그 선에 닿는 새 연결선을 만든다
    // (2026-10-23 사용자 보고: 노드 → [연결선] → 라벨을 누르면 그 선만 선택되고 새 선이 안 생겼다)
    if (!isBasic() && !isReadOnly()) {
      id = completeConnection(id) ?? id;
    }
    if (multiSelectedIds.length) setMultiSelectedIds([]);
    onSelect(null);
    setSelectedConnectorId(id);
    setInspectorTab('style');
  };

  // 단일 선택은 항상 다중 선택을 해제한다 (러버밴드만이 다중 선택을 만든다)
  const selectOne = (id: string | null, activateClickTools = true) => {
    if (multiSelectedIds.length) setMultiSelectedIds([]);
    // 캔버스에서 직접 조작하면 검색 강조는 해제
    if (searchHitId && id !== searchHitId) setSearchHitId(null);
    // 스타일 복사(붓) 모드 — 노드를 누르면 선택과 함께 붓에 든 겉모습을
    // 입힌다. 모드는 그대로 남아 다음 노드도 이어서 칠할 수 있다
    // (2026-09-19). 빈 곳 클릭(id=null)은 모드 해제.
    if (activateClickTools && (!isBasic() || policyRef.current?.stylePainter === true) && !isReadOnly() && stylePainter) {
      if (id) applyStyleSnapshot([id], stylePainter.snap);
      else setStylePainter(null);
    }
    if (activateClickTools && !isBasic() && !isReadOnly() && tagPainter) {
      if (id) addTagToNodes([id], tagPainter);
      else setTagPainter(null);
    }
    // 연결 모드 — 시작 노드가 아닌 노드를 누르면 연결선이 생기고 모드는 끝난다.
    // 빈 곳을 누르면 취소. 시작 노드를 다시 누른 것은 무시(모드 유지).
    if (activateClickTools && !isBasic() && !isReadOnly() && connectMode) {
      if (id && (id !== connectMode.fromId || connectMode.fromBranch != null)) {
        const cid = completeConnection(id);
        if (cid) { selectConnector(cid); return; }
      } else if (!id) {
        setConnectMode(null);
      } else {
        return;
      }
    }
    if (selectedConnectorId) setSelectedConnectorId(null);
    onSelect(id);
  };
  selectOneRef.current = selectOne;

  // ── 바로 열기 (2027-01-02) ─────────────────────────────────────────
  // 누르면 **선택하고 연다**. 선택만 하려면 Ctrl(⌘)·Shift·Alt 를 누른 채 누르거나 우클릭 메뉴를 쓴다.
  const clickToOpen = useEditorUiStore((s) => s.clickToOpen);
  const loginLockerOn = useLoginLockerEnabled();
  const setNodesDirectOpen = useDocumentStore((s) => s.setNodesDirectOpen);
  const toolActive = !!(connectMode || stylePainter || tagPainter || placingCenter);
  const openNode = (id: string) => {
    const node = nodesRef.current.find((nd) => nd.id === id);
    if (node && !openNodeTarget(node, openLoginSite)) notifyPaste(tr('editor.open.none'));
  };
  const directOpenRef = useRef<(id: string, e: MouseEvent) => boolean>(() => false);
  directOpenRef.current = (id, e) => {
    const press = pressRef.current;
    if (!shouldDirectOpen({
      kind: directOpenKind(nodesRef.current.find((nd) => nd.id === id)),
      enabled: clickToOpen, button: e.button, detail: e.detail,
      modifier: e.ctrlKey || e.metaKey || e.shiftKey || e.altKey,
      moved: press.moved, longPressed: press.long, wasEditing: press.editing,
      toolActive, multiSelected: multiSelectedIds.length > 1, basic: isBasic(),
    })) return false;
    openNode(id); // 누른 처리 안에서 바로 — 늦추면 팝업으로 막힌다
    selectOne(id, false);
    return true;
  };
  const onDirectOpen = useCallback((id: string, e: MouseEvent) => directOpenRef.current(id, e), []);
  const showNodeMenu = (id: string, x: number, y: number) => {
    if (isBasic() || toolActive) return;
    const node = nodesRef.current.find((nd) => nd.id === id);
    // 보기 권한으로 연 맵(isViewerLocked)도 고칠 수 없다 — 쓸 수 없는 항목을 보여 주지 않는다
    if (!node || ((isReadOnly() || isViewerLocked()) && !canDirectOpen(node))) return;
    if (!multiSelectedIds.includes(id)) selectOne(id, false); // 고른 여러 노드 위의 우클릭은 그 묶음에 건다
    setPopover(null);
    setNodeMenu({ id, x, y });
  };
  const nodeMenuItems = (id: string): NodeActionItem[] => {
    const node = nodesRef.current.find((nd) => nd.id === id);
    if (!node) return [];
    const open: NodeActionItem = { key: 'open', label: tr('editor.nodeMenu.open'), disabled: !canDirectOpen(node), onClick: () => openNode(id) };
    if (isReadOnly() || isViewerLocked()) return [open];
    const ids = multiSelectedIds.length > 1 && multiSelectedIds.includes(id) ? multiSelectedIds : [id];
    const targets = nodesRef.current.filter((nd) => ids.includes(nd.id) && canDirectOpen(nd));
    const allOn = targets.length > 0 && targets.every((nd) => nd.clickAction === 'open');
    const toLinkTab = () => { selectOne(id, false); setInspectorTab('link'); };
    return [
      open,
      { key: 'edit', label: tr('editor.nodeMenu.edit'), disabled: ids.length > 1, onClick: () => requestEdit(id) },
      { key: 'link', label: tr('editor.nodeMenu.link'), onClick: toLinkTab },
      ...(loginLockerOn ? [{ key: 'login', label: tr(node.loginSiteId ? 'editor.nodeMenu.loginEdit' : 'editor.nodeMenu.loginAdd'), onClick: toLinkTab }] : []),
      { key: 'direct', label: tr('editor.nodeMenu.direct'), checked: allOn, disabled: targets.length === 0,
        onClick: () => setNodesDirectOpen(targets.map((nd) => nd.id), !allOn) },
      { key: 'delete', label: tr('editor.nodeMenu.delete'), danger: true, disabled: ids.length === 1 && id === 'root',
        onClick: () => { if (ids.length > 1) deleteNodesBulk(ids); else deleteNode(id); selectOne(null, false); } },
    ];
  };

  // Tree branches are real connection targets, not a second node selection.
  const connectBranch = (id: string, ratio: number) => {
    if (suppressClickRef.current) { suppressClickRef.current = false; return; }
    if (isBasic() || isReadOnly() || panMode || placingCenter || stylePainter || tagPainter) return;
    const live = useInteractionStore.getState().connectMode;
    if (live) {
      const cid = completeConnection(id, ratio);
      if (cid) selectConnector(cid);
    } else {
      if (multiSelectedIds.length) setMultiSelectedIds([]);
      onSelect(null);
      setSelectedConnectorId(null);
      setConnectMode({ fromId: id, fromBranch: ratio });
    }
  };

  // 드래그로 옮길 노드들 — 다중 선택된 노드 중 하나를 끌면 **고른 전부**가
  // 함께 간다 (2026-09-08). 아니면 끈 노드 하나.
  const dragIdsFor = (id: string): string[] =>
    multiSelectedIds.length > 1 && multiSelectedIds.includes(id) ? multiSelectedIds : [id];

  // 레이아웃 방향 — 루트 +버튼 위치와 방사형·양쪽 좌/우 이동에 사용
  const normalizedLayout = normalizeLayoutType(layoutType);
  const bothSided = normalizedLayout === 'radial-bidirectional';
  // Mermaid·HTML 코드 블록 그림이 새로 그려지면 노드 크기가 바뀐다 — 다시 배치 (2026-10-28)
  const codeEpoch = useCodeRenderEpoch();
  // 변수 '값으로 보기' (2026-10-29) — 대시보드맵은 늘 값으로
  const varValueView = useEditorUiStore((s) => s.varValueView);
  const dashView = useCloudStore((s) => !!s.readOnlyInfo?.dashboard);
  // DB 값(유료 모듈 dashboard_vars) — 일반맵의 값으로 보기도 DB 값을 쓴다 (2026-10-30 사용자 보고 ②)
  const openMapId = useCloudStore((s) => s.cloudMapId ?? s.readOnlyInfo?.mapId ?? null);
  const varDbRows = useVarDbStore((s) => (s.status === 'ok' ? s.rows : null));
  const varDbMapId = useVarDbStore((s) => s.mapId);
  useEffect(() => {
    if ((varValueView || dashView) && openMapId) void useVarDbStore.getState().load(openMapId);
  }, [varValueView, dashView, openMapId]);
  const varDb = useMemo(
    () => (varDbRows && varDbMapId === openMapId ? Object.fromEntries(Object.values(varDbRows).map((r) => [r.name, r.value])) : undefined),
    [varDbRows, varDbMapId, openMapId],
  );
  // ★ 캔버스 크기별 배치 기억 (2026-11-06 성능) — 아웃라인 분할을 열고 닫으면 캔버스 폭이 바뀌어
  //   (중심 CX 가 바뀌어) 5,000 노드 배치를 통째로 다시 계산했다. 내용이 같으면 크기마다 한 번만 계산하고
  //   다시 그 크기로 돌아오면 기억한 배치를 쓴다. 내용(맵·배치 종류·간격·보기)이 바뀌면 기억을 버린다.
  const layoutBySize = useMemo(
    () => new Map<string, ReturnType<typeof computeLayout>>(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sample, layoutType, spacingX, spacingY, codeEpoch, varValueView, dashView, varDb],
  );
  const nodes = useMemo(() => {
    const sizeKey = `${CX},${CY}`;
    const hit = layoutBySize.get(sizeKey);
    if (hit) return hit;
    // 맵 설정(레벨별 폰트)을 측정기에 주입 — 모든 레이아웃 전략의
    // sizeNodeForText()와 NodeRenderer가 같은 크기·글꼴을 쓴다.
    // sample(map)이 의존성이므로 설정 변경 시 레이아웃도 다시 계산된다.
    setLevelFontConfig(sample.settings?.levelFonts);
    setLevelShapeConfig(sample.settings?.levelShapes);
    // 그림만 담은 노드: 자동 태그·내용 접기를 화면용 사본으로 (mediaView, 2026-10-28 — 문서는 그대로)
    const viewMap = varValueView || dashView ? applyVariableView(sample, variableResults(sample, varDb)) : sample;
    const laid = computeLayout(applyMediaView(viewMap), layoutType, CX, CY, { x: spacingX, y: spacingY });
    if (layoutBySize.size >= 4) layoutBySize.clear();
    layoutBySize.set(sizeKey, laid);
    return laid;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutBySize, CX, CY]);

  // 첫 화면 pan — 트리·진행트리는 중심 주제 위 변이 HOME_TOP_GAP, 나머지는 원점 (homeArmed 효과·보호가 같이 쓴다)
  const homeWantY = useMemo(() => {
    const lt = normalizeLayoutType(layoutType);
    const root = nodes.find((n) => n.depth === 0) ?? nodes[0];
    if (!root) return null;
    if (lt === 'tree-up') return H - HOME_TOP_GAP - (root.y + root.h / 2);
    return HOME_TOP_LAYOUTS.has(lt) ? HOME_TOP_GAP - (root.y - root.h / 2) : 0;
  }, [nodes, layoutType, H]);
  // 폰 폭에서는 첫 화면이 '맵 전체 맞추기'라(아래 homeArmed 효과) 100% 원점 보호를 쓰지 않는다
  const homeGuard = homeArmed && !gestureSinceHome && zoom === 100 && homeWantY !== null && !compact;
  const panX = homeGuard ? 0 : storePanX;
  const panY = homeGuard ? (homeWantY as number) : storePanY;


  // In focus mode, render only the focused node and its descendants — keeping
  // their existing layout positions (the layout is NOT recomputed/re-rooted).
  const subtreeOf = (rootId: string, list: typeof nodes) => {
    const byId = new Map(list.map((x) => [x.id, x]));
    return list.filter((n) => {
      let cur: (typeof list)[number] | undefined = n;
      while (cur) {
        if (cur.id === rootId) return true;
        cur = cur.parent ? byId.get(cur.parent) : undefined;
      }
      return false;
    });
  };
  const visibleNodes = useMemo(() => focusedId ? subtreeOf(focusedId, nodes) : nodes, [focusedId, nodes]);
  // 연결선이 끝점을 찾는 표 — 접히거나 Focus 밖이면 없다 → 선도 안 그린다
  const visibleById = useMemo(() => new Map(visibleNodes.map((n) => [n.id, n])), [visibleNodes]);
  const needsBranchTargets = !!sample.connectors?.length;
  const branchTargets = useMemo(() => needsBranchTargets ? buildBranchTargets(visibleById, layoutType) : new Map(), [needsBranchTargets, visibleById, layoutType]);
  const tableFrames = useMemo(() => collectTableFrames(visibleNodes), [visibleNodes]);
  // 부모 → 자식 목록 — 렌더마다 `visibleNodes.find/for` 로 부모·자식을 찾으면 O(n²) 다
  // (4,629노드 맵에서 렌더 한 번에 1천만 번 비교, 2026-09-30 계측)
  const childrenOf = useMemo(() => {
    const m = new Map<string, typeof visibleNodes>();
    for (const n of visibleNodes) {
      if (!n.parent) continue;
      const list = m.get(n.parent);
      if (list) list.push(n); else m.set(n.parent, [n]);
    }
    return m;
  }, [visibleNodes]);

  // ★ **뷰포트 컬링** (2026-09-30 사용자 보고: 2,847노드 맵을 불러온 뒤 한참 편집이
  // 안 된다). 노드 4,629개를 전부 DOM 에 두면 SVG 요소 2만여 개라, 클릭 한 번의
  // 렌더에 프로덕션 빌드로 1.7초(JS 가 아니라 브라우저 레이아웃·페인트)가 걸렸다.
  // 큰 맵(CULL_MIN_NODES 이상)에서는 **화면 근처의 노드·엣지·접힘 칩만** 그린다 —
  // 화면 밖 노드는 배치(`nodes`)에는 있으므로 맞추기·검색·드롭·연결선 계산은
  // 그대로다. 여백은 화면의 절반씩 — 웬만한 이동에는 노드가 톡 튀어나오지 않는다.
  // 선택·편집·검색 강조·드롭 대상 노드는 화면 밖이어도 늘 그린다(툴바·편집창이
  // 그 노드에 붙는다). 작은 맵은 예전 그대로 전부 그린다.
  const cullActive = visibleNodes.length >= CULL_MIN_NODES;
  const drawn = useMemo(() => {
    if (!cullActive) return null;
    const s = (zoom || 100) / 100;
    const vw = W / s; const vh = H / s;
    const vx = (0 - CX - panX) / s + CX; const vy = (0 - CY - panY) / s + CY;
    const mx = vw * CULL_MARGIN; const my = vh * CULL_MARGIN;
    const x0 = vx - mx; const y0 = vy - my; const x1 = vx + vw + mx; const y1 = vy + vh + my;
    const set = new Set<string>();
    for (const n of visibleNodes) {
      if (n.x + n.w / 2 < x0 || n.x - n.w / 2 > x1 || n.y + n.h / 2 < y0 || n.y - n.h / 2 > y1) continue;
      set.add(n.id);
    }
    for (const id of [selectedId, editingNodeId, searchHitId, dropZone?.targetId, ...multiSelectedIds]) {
      if (id) set.add(id);
    }
    return set;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cullActive, visibleNodes, zoom, panX, panY, W, H, CX, CY, selectedId, editingNodeId, searchHitId, dropZone?.targetId, multiSelectedIds]);
  const isDrawn = (id: string) => !drawn || drawn.has(id);
  const drawnNodes = useMemo(
    () => (drawn ? visibleNodes.filter((n) => drawn.has(n.id)) : visibleNodes),
    [drawn, visibleNodes],
  );

  // 노드별 "자식 배치에 쓰이는 실효 레이아웃" — 접기 토글 위치를
  // 레이아웃 종류로 결정하기 위해 오버라이드 체인을 한 번 걸어 둔다.
  // (레벨별 레이아웃 정책은 setLevelLayout이 노드 layoutType에 직접
  // 기록하므로 노드 체인만 보면 된다)
  const effByNode = useMemo(() => {
    const m = new Map<string, string>();
    const base = normalizeLayoutType(
      sample.root.layoutType ?? layoutType,
    ) as string;
    m.set(sample.root.id, base);
    const walk = (list: { id: string; layoutType?: LayoutType; children?: unknown[] }[], inherited: string) => {
      for (const n of list) {
        const eff = n.layoutType
          ? (normalizeLayoutType(n.layoutType) as string)
          : inherited;
        m.set(n.id, eff);
        walk((n.children ?? []) as typeof list, eff);
      }
    };
    walk(sample.branches, base);
    // 두 번째 이후의 중심주제 — 자기 루트의 레이아웃(없으면 맵 레이아웃)
    for (const c of sample.centers ?? []) {
      const cbase = normalizeLayoutType(c.root.layoutType ?? layoutType) as string;
      m.set(c.root.id, cbase);
      walk(c.branches, cbase);
    }
    // 표 내부의 저장된 오버라이드는 유지하되, 드래그·조작은 실제 그려진 표를 따른다.
    for (const n of nodes) if (n._tableCell || n._tableRoot) m.set(n.id, 'table');
    return m;
  }, [sample, layoutType, nodes]);

  // 노드별 전체 자손 수 — 접힌 노드의 +N 칩에 "숨은 노드 수"를 표시
  // (HTML 뷰어 countDescendants와 동일 의미)
  const descCount = useMemo(() => {
    const m = new Map<string, number>();
    const walk = (n: { id: string; children?: unknown[] }): number => {
      let c = 0;
      for (const ch of (n.children ?? []) as { id: string; children?: unknown[] }[]) {
        c += 1 + walk(ch);
      }
      m.set(n.id, c);
      return c;
    };
    const countCenter = (rootId: string, branches: typeof sample.branches) => {
      let count = 0;
      for (const branch of branches) count += 1 + walk(branch);
      m.set(rootId, count);
    };
    countCenter(sample.root.id, sample.branches);
    for (const center of sample.centers ?? []) countCenter(center.root.id, center.branches);
    return m;
  }, [sample]);

  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;

  // 진단 훅 — 재현 안 되는 첫 화면 보고를 받을 때 DevTools 콘솔에서 `__emm.viewport()`
  useEffect(() => {
    (window as unknown as { __emm?: Record<string, unknown> }).__emm = {
      ...((window as unknown as { __emm?: Record<string, unknown> }).__emm ?? {}),
      viewportLog: () => readViewportLog(),
      viewport: () => {
        const vp = useViewportStore.getState();
        const root = nodesRef.current.find((n) => n.depth === 0) ?? nodesRef.current[0];
        const rootEl = containerRef.current?.querySelector('[data-node-id="root"]:not([data-testid="collapse-toggle"]) rect');
        const sr = containerRef.current?.getBoundingClientRect();
        const rr = rootEl?.getBoundingClientRect();
        return {
          store: { zoom: vp.zoom, panX: vp.panX, panY: vp.panY, homeArmed: vp.homeArmed, homeSeq: vp.homeSeq },
          effective: { panX: panRender.active.current ? vp.panX : panX, panY: panRender.active.current ? vp.panY : panY, homeGuard, gestureSinceHome, homeWantY },
          canvas: { W, H, CX, CY, rect: sr ? [Math.round(sr.width), Math.round(sr.height)] : null },
          layoutType, root: root ? { id: root.id, x: root.x, y: root.y, w: root.w, h: root.h } : null,
          rootScreenTop: rr && sr ? Math.round(rr.top - sr.top) : null,
          nodes: nodesRef.current.length,
        };
      },
    };
  });

  const selectedNode = nodes.find((n) => n.id === selectedId);
  const selectedLayout = selectedNode?.layoutType ?? (selectedId ? effByNode.get(selectedId) : undefined) ?? normalizedLayout;
  const rootChildSides: FallbackDir[] = selectedLayout === 'radial-bidirectional' ? ['right', 'left']
    : selectedLayout === 'tree-up' ? ['up']
    : selectedLayout === 'table' || selectedLayout === 'tree-down' || selectedLayout.startsWith('process-tree') ? ['down']
    : selectedLayout === 'radial-left' || selectedLayout === 'hierarchy-left' || selectedLayout === 'tree-left'
      ? ['left'] : ['right'];
  const scale = (zoom || 100) / 100;
  const editingCollab = collabs.find((c) => c.editing === 'b2-1');

  // viewBox units per client pixel (preserveAspectRatio="xMidYMid meet")
  const getViewScale = () => {
    const svgEl = svgRef.current;
    if (!svgEl) return 1;
    const rect = svgEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return 1;
    return Math.min(rect.width / W, rect.height / H);
  };

  const clientToViewBox = (clientX: number, clientY: number) => {
    const svgEl = svgRef.current;
    if (!svgEl) return { x: CX, y: CY };
    const rect = svgEl.getBoundingClientRect();
    const k = Math.min(rect.width / W, rect.height / H) || 1;
    return {
      x: (clientX - rect.left - (rect.width - W * k) / 2) / k,
      y: (clientY - rect.top - (rect.height - H * k) / 2) / k,
    };
  };

  // Client pixel → layout (world) coordinate, undoing the inner <g> transform.
  const clientToWorld = (clientX: number, clientY: number) => {
    const v = clientToViewBox(clientX, clientY);
    const vp = useViewportStore.getState();
    const s = (vp.zoom || 100) / 100;
    return {
      x: (v.x - CX - (panRender.active.current ? vp.panX : panX)) / s + CX,
      y: (v.y - CY - (panRender.active.current ? vp.panY : panY)) / s + CY,
    };
  };

  // Finds the drop target (within an expanded hit box) and which of the four
  // drop zones the cursor is in, excluding the dragged nodes and their subtrees.
  const findDropZone = (
    wx: number,
    wy: number,
    draggingIds: string[],
  ): { targetId: string; position: DropPosition } | null => {
    const ns = nodesRef.current;
    const dragSet = new Set(draggingIds);
    const M = 30; // expanded margin so child/parent zones reach outside the box

    let hit: (typeof ns)[number] | null = null;
    let bestDist = Infinity;
    for (const node of ns) {
      if (dragSet.has(node.id)) continue;
      const insideX = Math.abs(wx - node.x) <= node.w / 2 + M;
      const insideY = Math.abs(wy - node.y) <= node.h / 2 + M;
      if (insideX && insideY) {
        const d = Math.abs(wx - node.x) + Math.abs(wy - node.y);
        if (d < bestDist) {
          bestDist = d;
          hit = node;
        }
      }
    }
    if (!hit) return null;

    // exclude the dragged nodes' own subtrees
    const byId = new Map(ns.map((x) => [x.id, x]));
    let cur: (typeof ns)[number] | undefined = hit;
    while (cur) {
      if (dragSet.has(cur.id)) return null;
      cur = cur.parent ? byId.get(cur.parent) : undefined;
    }

    // ── 존 판정은 **실제 배치 기하**로 (2026-09-08, dropGeometry.ts) ──
    // 형제가 늘어선 축·자식이 놓인 쪽·부모가 있는 쪽을 laid-out 좌표에서
    // 읽는다. 예전에는 실효 레이아웃 이름 → 축 표 하나로 정해, 개요형
    // (트리 오른쪽: 자식이 **아래**로 들여쓰기)을 "오른쪽"으로 적고 있었고
    // 진행트리 줄이 섞인 맵에서 왼쪽에 놓으면 하위로 붙었다(실사용 보고).
    // 박스 안 = 하위(2026-08-05), 박스 밖 = 가장 많이 벗어난 변의 뜻,
    // 루트는 어디든 하위.
    const axes = zoneAxesFor(hit, ns, (id) => effByNode.get(id) ?? '');
    const position = zoneAt(hit, axes, wx, wy);
    return { targetId: hit.id, position };
  };

  // Node whose box contains a world point (topmost match).
  const nodeAt = (wx: number, wy: number) => {
    const ns = nodesRef.current;
    let hit: (typeof ns)[number] | null = null;
    for (const node of ns) {
      if (Math.abs(wx - node.x) <= node.w / 2 && Math.abs(wy - node.y) <= node.h / 2) hit = node;
    }
    return hit;
  };

  // Drop a link (URL) or file(s) from outside the app directly onto a node.
  const handleExternalDrop = (e: ReactDragEvent) => {
    if (isBasic() || isReadOnly()) { e.preventDefault(); return; }
    const dt = e.dataTransfer;
    if (!dt) return;
    const files = Array.from(dt.files ?? []);
    const url = urlFromDrop(dt);

    if (files.length === 0 && !url) return;

    e.preventDefault();
    const w = clientToWorld(e.clientX, e.clientY);
    const target = nodeAt(w.x, w.y);
    if (!target) return;

    if (files.length) {
      // 같은 문서인지 — 업로드 중에 다른 맵을 열면 붙이지 않는다 (2026-10-01)
      const epoch = useDocumentStore.getState().docEpoch;
      // 폴더 안 파일 판별용 핸들 — 드롭 이벤트 안에서 동기로 (2026-11-25)
      const handles = captureDropHandles(dt);
      void (async () => {
        // 주소창 아이콘을 끌면 주소와 함께 오는 바로가기 파일(제목.download) — 첨부가 아니라 링크다 (2027-01-01)
        const split = await splitDroppedFiles(files);
        if (split.links.length) {
          if (useDocumentStore.getState().docEpoch !== epoch) return;
          for (const l of split.links) addNodeLink(target.id, l.url, l.label || undefined);
        }
        if (!split.files.length) return;
        // Cloud / 이 PC 폴더 — PC 폴더가 연결돼 있을 때만 묻는다
        const one = await beginAttachBatch(split.files, pickHandles(handles, split.index));
        if (!one) return;
        for (const [i, f] of split.files.entries()) {
          const kind = attachmentKindFor(f);
          try {
            // ≤2MB 는 data URL 내장, 초과는 서버 업로드 — 저장 후에도 유지.
            // 8MB 초과는 **청크 업로드**로 가고 진행률 줄이 뜬다 (§12).
            const { url, name } = await one(f, i);
            if (useDocumentStore.getState().docEpoch !== epoch) {
              notifyPaste(tr('editor.canvas.attachSkippedOtherMap', { name: f.name }));
              return;
            }
            addNodeAttachment(target.id, {
              // 크기도 함께 (하단 상태바의 첨부 용량 집계용, 2026-08-07)
              name, kind, size: f.size, url,
            });
          } catch (err) {
            // 사용자가 [취소]를 누른 것은 오류가 아니다 — 조용히 넘어간다.
            if ((err as Error)?.name === 'UploadAborted') continue;
            // **실패를 삼키지 않는다** (2026-08-06 보고).
            //
            // 예전에는 빈 catch 로 조용히 건너뛰었다 — "상세 안내는 첨부
            // 탭에서 표시된다"고 적어 두었지만, **노드에 끌어다 놓은
            // 사용자는 그 탭을 열지 않는다.** 20MB 를 넘는 파일을 노드에
            // 드롭하면 서버가 거절하는데도 화면에는 아무 일도 일어나지
            // 않아, 사용자에게는 "무반응"으로 보였다.
            const why = err instanceof Error ? err.message : tr('editor.canvas.unknownError');
            notifyPaste(tr('editor.canvas.attachFailed', { name: f.name, why }));
          }
        }
      })();
    } else if (url) {
      addNodeLink(target.id, url);
    }
    selectOne(target.id);
  };

  // 휠 처리기는 한 번만 붙으므로 **최신** 화면 크기·변환을 ref 로 본다 (2026-10-05) —
  // 예전에는 첫 렌더의 W·H(1400×760 기본값)가 닫혀 들어가, 실제 캔버스 크기가 다르면
  // 확대 기준점이 커서에서 조금씩 미끄러졌다(1400×860 창에서 휠 두 번에 맵 좌표 ~2 어긋남).
  const wheelGeomRef = useRef({ clientToViewBox, CX, CY });
  wheelGeomRef.current = { clientToViewBox, CX, CY };

  // Wheel zoom anchored at the cursor. Attached manually with passive:false
  // so preventDefault() blocks the browser page zoom/scroll.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      endPanRef.current();
      e.preventDefault();

      const state = useViewportStore.getState();
      const { clientToViewBox: toVB, CX, CY } = wheelGeomRef.current;

      // 2026-11-25 user request: plain wheel scrolls, Shift+wheel scrolls sideways,
      // only Ctrl/Cmd+wheel (and trackpad pinch, which sets ctrlKey) zooms.
      if (!e.ctrlKey && !e.metaKey) {
        const rect = el.getBoundingClientRect();
        const { dx, dy } = canvasWheelScroll(e, rect.width, rect.height);
        if (!dx && !dy) return;
        const a = toVB(e.clientX, e.clientY), b = toVB(e.clientX + dx, e.clientY + dy);
        state.setPan(state.panX - (b.x - a.x), state.panY - (b.y - a.y));
        return;
      }

      const cursor = toVB(e.clientX, e.clientY);
      const s1 = state.zoom / 100;
      const factor = canvasWheelZoomFactor(e);
      const zoomNext = clampZoom(Math.round(state.zoom * factor));
      const s2 = zoomNext / 100;

      if (zoomNext === state.zoom) return;

      // Keep the world point under the cursor fixed:
      // screen = (p - C) * s + C + pan  ⇒  pan' = cursor - C - (cursor - C - pan) * s2/s1
      const panXNext = cursor.x - CX - ((cursor.x - CX - state.panX) / s1) * s2;
      const panYNext = cursor.y - CY - ((cursor.y - CY - state.panY) / s1) * s2;

      state.setZoom(zoomNext);
      state.setPan(panXNext, panYNext);
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Zoom + pan so the given laid-out nodes all fit in the viewport.
  // 폰 폭(compact)은 여백을 좁히고, 위는 캔버스 도구 모음 높이만큼 더 비운다 —
  // 데스크톱 여백 70 을 390px 화면에 그대로 쓰면 맵이 가운데 점처럼 작아진다.
  const computeFit = (list: typeof nodes, margin = 70, maxScale = 2) => {
    if (!list.length) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of list) {
      minX = Math.min(minX, n.x - n.w / 2);
      maxX = Math.max(maxX, n.x + n.w / 2);
      minY = Math.min(minY, n.y - n.h / 2);
      maxY = Math.max(maxY, n.y + n.h / 2);
    }
    const bw = Math.max(1, maxX - minX);
    const bh = Math.max(1, maxY - minY);
    const mTop = compact ? COMPACT_FIT_MARGIN.top : margin;
    const mSide = compact ? COMPACT_FIT_MARGIN.side : margin;
    const mBottom = compact ? COMPACT_FIT_MARGIN.bottom : margin;
    const fitScale = Math.min(
      Math.max(1, W - mSide * 2) / bw,
      Math.max(1, H - mTop - mBottom) / bh,
      maxScale,
    );
    const zoomNext = clampZoom(Math.round(fitScale * 100));
    const s2 = zoomNext / 100;
    const bcx = (minX + maxX) / 2;
    const bcy = (minY + maxY) / 2;
    // 위·아래 여백이 다르면(폰) 그 차이의 절반만큼 아래로 — 데스크톱은 0
    return { zoom: zoomNext, panX: -(bcx - CX) * s2, panY: -(bcy - CY) * s2 + (mTop - mBottom) / 2 };
  };
  const fitToNodes = (list: typeof nodes, margin = 70) => {
    const f = computeFit(list, margin);
    if (!f) return;
    setZoom(f.zoom);
    setPan(f.panX, f.panY);
  };

  // Fit the currently-laid-out nodes when requested. In focus mode the laid-out
  // set is already just the focused subtree, so this fits the subtree; otherwise
  // it fits the whole map. (toolbar / status bar / focus toggle)
  //
  // handledFitRef: 마운트 시점의 요청 번호로 초기화 — 아웃라인 전체 모드나
  // 칸반에 다녀와 Canvas가 다시 마운트될 때, "과거의" 맞추기 요청이 다시
  // 실행되어 사용자가 그 뒤에 맞춰 둔 줌/이동(예: 100% 보기)을 잃는 것을
  // 막는다. 뷰포트는 viewportStore에 있으므로 아무것도 안 하면 그대로다.
  const handledFitRef = useRef(fitRequestId);
  useEffect(() => {
    if (fitRequestId === handledFitRef.current) return;
    handledFitRef.current = fitRequestId;
    const list = focusedId ? subtreeOf(focusedId, nodesRef.current) : nodesRef.current;
    fitToNodes(list, focusedId ? 90 : 70);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitRequestId]);

  // **첫 화면(원위치)을 레이아웃에 맞춘다** (2026-09-29 사용자 지적: "맵 위부분에 왜
  // 공간이 많이 생기나"). 문서를 새로 열면(`asDocumentSwap` → `viewportStore.reset`)
  // 원점이 화면 가운데에 오는데, 트리·진행트리는 중심 주제가 원점 위 235~250px 에
  // 놓이고 나무는 아래로만 자라 **위 1/5 이 빈 채**로 열렸다. 그런 레이아웃은 중심
  // 주제 위 변이 HOME_TOP_GAP 에 오도록 세로만 옮긴다. 방사형처럼 사방으로 자라는
  // 것은 예전처럼 가운데.
  //
  // ★ **한 번 잡고 끝내지 않는다** (2026-09-29 보강). 처음엔 reset 직후 한 tick 뒤에
  // 그때의 배치로 한 번만 잡았는데, 그 뒤에 배치가 바뀌면(큰 맵의 늦은 렌더·글꼴
  // 로드·노드 크기 측정·열기 흐름의 setLayoutType) 그 값이 낡는다 — 2847 노드
  // 맵이 중심 주제 없이 빈 화면으로 열린 실사용 보고가 있었다(로컬 재현은 안 됐다).
  // 지금은 `homeArmed`(reset 이 켜고 사용자의 첫 이동·배율 변경이 끈다)가 켜져 있는
  // 동안 **배치(nodes)·레이아웃이 바뀔 때마다** 현재 배치로 다시 잡는다. 사용자가
  // 화면을 옮긴 뒤에는 손대지 않는다. 같은 값이면 store 를 건드리지 않는다.
  useEffect(() => {
    if (!homeArmed || !useViewportStore.getState().homeArmed) return;
    // ★ **폰 폭의 첫 화면 = 맵 전체** (모바일 웹, 2026-10-05). 390px 화면에서 100% 로
    // 열면 맵의 한 귀퉁이만 보여 "어디가 어딘지" 모른다. 맵 전체가 들어오게 맞추되
    // 작은 맵을 100% 넘게 키우지는 않는다. homeArmed 는 끄지 않는다(setState 직접) —
    // 늦게 바뀐 배치(글꼴·크기 측정)에도 다시 맞춘다. 첫 손가락 조작이 끈다.
    if (compact) {
      // 사용자가 무엇이든 만진 뒤에는(톡 하나로 노드를 더해도) 다시 맞추지 않는다 —
      // 맵이 자랄 때마다 화면이 움찔하면 안 된다
      if (gestureSinceHome) return;
      const f = computeFit(nodes, 70, 1);
      if (!f) return;
      const vp0 = useViewportStore.getState();
      if (Math.abs(vp0.zoom - f.zoom) < 0.5 && Math.abs(vp0.panX - f.panX) < 0.5 && Math.abs(vp0.panY - f.panY) < 0.5) return;
      logViewport('compactHome', [f.zoom, f.panX, f.panY]);
      useViewportStore.setState({ zoom: f.zoom, panX: f.panX, panY: f.panY });
      return;
    }
    const wantY = homeWantY;
    if (wantY === null) return;
    const vp = useViewportStore.getState();
    if (vp.zoom !== 100) return; // 배율이 바뀌었으면 이미 첫 화면이 아니다
    if (Math.abs(vp.panY - wantY) < 0.5 && Math.abs(vp.panX) < 0.5) return;
    vp.setHomePan(0, wantY);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [homeArmed, nodes, layoutType, compact, W, H, gestureSinceHome]);

  // 특정 노드를 화면 중앙 + 지정 배율로 보기 (검색 결과 클릭 —
  // requestCenterNode). 접힌 조상 때문에 아직 배치에 없으면 무시.
  // handledCenterRef: 위 handledFitRef와 같은 재마운트 가드.
  const handledCenterRef = useRef(centerRequest?.seq ?? 0);
  useEffect(() => {
    if (!centerRequest || centerRequest.seq === handledCenterRef.current) return;
    handledCenterRef.current = centerRequest.seq;
    const node = nodesRef.current.find((n) => n.id === centerRequest.id);
    if (!node) return;
    const s2 = clampZoom(centerRequest.zoom) / 100;
    setZoom(centerRequest.zoom);
    setPan(-(node.x - CX) * s2, -(node.y - CY) * s2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [centerRequest?.seq]);

  // side: 루트의 좌/우 +버튼(방사형·양쪽)이 누른 쪽으로 새 브랜치를 배치.
  // 키보드(Space/Tab) 등 side 없이 부르면 기존 좌우 교대 배치 그대로.
  const handleAddChild = (side?: 'left' | 'right') => {
    if (isReadOnly()) return;
    // 선택된 노드가 없으면 아무것도 하지 않는다 — 미선택 상태에서
    // Enter/Space/Tab이 메인 노드 밑에 노드를 만들어 버리는 것을 방지.
    if (!selectedId) return;
    const id = addChildNode(selectedId);
    if (id) {
      if (side && selectedId === 'root') setBranchSide(id, side);
      selectOne(id);
    }
  };

  const handleAddSibling = (position: 'before' | 'after' = 'after') => {
    if (isReadOnly()) return;
    if (!selectedId) return;
    if (selectedId === 'root') {
      // 루트의 형제는 없으므로 루트가 '선택된' 상태에서만 자식 추가로 대체
      handleAddChild();
      return;
    }
    const id = addSiblingNode(selectedId, position);
    if (id) selectOne(id);
  };

  const handleAddParent = () => {
    if (isReadOnly()) return;
    if (!selectedId || selectedId === 'root') return;
    const id = addParentNode(selectedId);
    if (id) selectOne(id);
  };

  // Focus selected (toggle): re-root the view at the selected node so ONLY that
  // node (as the main node) and its descendants are shown — the parent, siblings
  // and everything else are hidden. Clicking again returns to the whole map.
  // (Focus button / Alt+F)
  const focusSelected = () => {
    if (focusedId) {
      setFocusedId(null);
      requestFit();
      return;
    }
    if (!selectedId || selectedId === 'root') return;
    setFocusedId(selectedId);
    requestFit();
  };

  // "맵 전체 맞추기" — always exit focus and fit the whole map.
  const handleFitWhole = () => {
    setFocusedId(null);
    requestFit();
  };

  // ThinkWise식 붙여넣기 — 노드를 '선택만' 한 상태(편집 아님)에서 Ctrl+V
  // 하면 선택 노드의 "하위 노드"를 만들고 클립보드 내용을 **모두 그 노드에
  // 직접** 넣는다 (노트로 나누지 않는다 — 2026-07 사용자 피드백).
  //   · 텍스트(한 줄/여러 줄) → 하위 노드 텍스트에 줄바꿈 포함 전체 저장
  //   · 웹 기사 등 text/html → 텍스트 전체 = 노드 텍스트, 사진들은
  //     **원문 위치 그대로 텍스트 중간에**(인라인 이미지, afterLine 앵커)
  //   · 이미지 파일(스크린샷·복사한 그림) → "이미지" 하위 노드 + 사진
  // (노드 텍스트 편집 중 붙여넣기는 NodeRenderer의 textarea onPaste가 처리)
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (isBasic() || isReadOnly()) return;
      const target = e.target as HTMLElement | null;
      const isEditingText =
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'INPUT' ||
        target?.isContentEditable;
      if (isEditingText) return; // 입력창 붙여넣기는 각 입력창이 처리
      if (!selectedId) return;
      const dt = e.clipboardData;
      if (!dt) return;

      // 노드 복사(Ctrl+C, 아래 keydown) 붙여넣기 — 내부 클립보드의
      // 서브트리들을 **선택 노드의 하위로** 붙인다 (2026-08-04 보고:
      // 멀티선택 복사가 텍스트 경로로 빠져 이상한 내용이 붙던 버그).
      const plainRaw = dt.getData('text/plain') ?? '';
      const maybeToken = plainRaw.trim();
      if (isNodeClipToken(maybeToken)) {
        e.preventDefault();
        const copied = takeStashed(maybeToken, useDocumentStore.getState().docEpoch);
        if (copied?.length) {
          appendChildren(selectedId, reassignIds(copied as never) as never);
          selectOne(selectedId);
          return;
        }
        // 토큰만 오고 내용이 없다 — 다른 탭에서 복사했는데 그 서브트리가
        // 너무 커서 클립보드에 싣지 못했거나, 복사한 탭을 새로고침한 뒤다.
        notifyPaste(tr('editor.canvas.copiedNodesMissing'));
        return;
      }

      // 다른 마인드맵 앱의 **자기 앱 표시**를 걷어낸다. ThinkWise 는
      // 노드를 복사하면 text/plain 첫머리에 '[--iThinkWise--]' 를 넣어,
      // 그대로 붙이면 그 글자가 노드 본문에 남는다 (2026-08-05 보고 —
      // 하위 노드가 있으면 맨 윗줄에, 없으면 텍스트 앞에).
      const foreign = hasForeignMapMarker(maybeToken);
      if (foreign) {
        const stripped = stripForeignMapMarkers(maybeToken);
        if (!stripped) {
          // 표시만 왔다 = 그림을 복사한 경우. ThinkWise 는 클립보드에
          // 표준 이미지를 넣지 않아 브라우저가 그림을 읽을 수 없다.
          e.preventDefault();
          notifyPaste(tr('editor.canvas.thinkwiseNoImage'));
          return;
        }
      }

      const hasImgFile = Array.from(dt.files ?? []).some((f) =>
        f.type.startsWith('image/'),
      );
      const rawHtmlAll = dt.getData('text/html') ?? '';
      // **표가 있으면 그림보다 표를 우선한다** (2026-08-06 보고).
      //
      // 엑셀·스프레드시트는 표를 복사할 때 클립보드에 **표를 찍은 비트맵**
      // 도 함께 넣는다. 그림 파일이 있다는 이유만으로 HTML 을 통째로
      // 버리면(예전 `hasImgFile ? '' : ...`), 편집할 수 있는 표 대신
      // **노드 텍스트는 탭 구분 문자열 + 표 그림**이 붙는다. 사용자에게는
      // "표가 보이는데 더블클릭해도 아무 내용이 없고 지울 수도 없는"
      // 상태로 보인다 — 실제로는 표가 아니라 사진이었다.
      // (MD 내보내기에서 `![거래일시\t적요 …](files/img-1.png)` 로 확인)
      const htmlHasTable = /<table[\s>]/i.test(rawHtmlAll);
      const rawHtml = (hasImgFile && !htmlHasTable) ? '' : rawHtmlAll;
      // 기사(html)는 텍스트와 사진 위치를 "같은 줄 규칙"으로 함께 뽑는다 —
      // text/plain과 줄을 맞추면 사진 앵커가 어긋나기 쉽다
      const art = rawHtml
        ? extractArticleContent(rawHtml)
        : { text: '', images: [] };
      const plain = stripForeignMapMarkers(
        (dt.getData('text/plain') ?? '').replace(/\r\n?/g, '\n'),
      );
      // 표로 변환됐다면 클립보드의 비트맵 사본은 붙이지 않는다 (중복)
      const usedTable = htmlHasTable && /^\|/m.test(art.text);
      const text = art.text || plain;
      const intent = pasteIntent({
        hasImageFile: hasImgFile, text, htmlHasTable, htmlImageCount: art.images.length,
      });
      if (intent === 'nothing') return; // 붙일 내용 없음

      if (intent === 'attach-image') {
        // **그림만** 붙여넣었다(화면 캡처 등) → 선택 노드의 **첨부**(📎)로.
        // 드래그앤드롭(handleExternalDrop)과 같은 길 — 저장 규칙도 같다
        // (≤2MB 내장, 초과는 서버, 8MB 초과는 청크). 하위 노드를 만들지
        // 않는다 (2026-10-01 사용자 요청). 노드 **사진**으로 넣고 싶으면
        // 노드를 편집 중에 붙여넣는다 (NodeRenderer onPaste).
        const f = Array.from(dt.files).find((x) => x.type.startsWith('image/'));
        if (!f) return;
        e.preventDefault();
        const targetId = selectedId;
        const name = clipboardImageName(f, new Date());
        // 업로드가 끝났을 때 **아직 같은 문서인지** 본다 — 그 사이 다른 맵을
        // 열었으면 중심 노드 id 가 같아(`root`) 엉뚱한 맵에 붙는다 (Codex #603).
        const epoch = useDocumentStore.getState().docEpoch;
        void (async () => {
          try {
            const named = new File([f], name, { type: f.type });
            const one = await beginAttachBatch([named]);
            if (!one) return;
            const r = await one(named, 0);
            if (useDocumentStore.getState().docEpoch !== epoch) {
              notifyPaste(tr('editor.canvas.attachSkippedOtherMap', { name }));
              return;
            }
            addNodeAttachment(targetId, { name: r.name, kind: 'file', size: f.size, url: r.url });
            notifyPaste(tr('editor.canvas.attachedPasted', { name: r.name }));
          } catch (err) {
            if ((err as Error)?.name === 'UploadAborted') return;
            const why = err instanceof Error ? err.message : tr('editor.canvas.unknownError');
            notifyPaste(tr('editor.canvas.attachFailed', { name, why }));
          }
        })();
        return;
      }

      e.preventDefault();
      // 텍스트 전체(줄바꿈 포함)를 노드에 그대로 — 없으면 "이미지"
      const childId = addChildNode(selectedId, (text || tr('editor.canvas.imageFallback')).trim());
      if (!childId) return;
      if (art.images.length) {
        // 사진들을 원문 위치(afterLine)째 노드 텍스트 중간에 — 우선 기본
        // 크기로 배치하고, 실측이 끝나면 실제 비율로 갱신한다
        const initial = probeArticleImages(art.images, (resolved) =>
          setNodeImages(childId, resolved),
        );
        setNodeImages(childId, initial);
      } else if (!usedTable) {
        // 이미지 파일(스크린샷 등) → 노드 사진.
        // **표를 붙인 경우는 건너뛴다** — 그 그림은 방금 붙인 표의 사본이다.
        extractClipboardImage(dt, (img) => setNodeImage(childId, img), {
          allowHtml: false,
        });
      }
      // 만든 하위 노드를 바로 선택
      selectOne(childId);
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, setNodeImage, setNodeImages, addChildNode, notifyPaste, addNodeAttachment]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;

      const isEditingText =
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'INPUT' ||
        target?.isContentEditable;

      if (isEditingText || (isBasic() && target?.closest('button,[role="button"],select,input,textarea,[contenteditable="true"]'))) return;

      const mod = e.ctrlKey || e.metaKey;
      // Host-owned basic chrome never invokes import, clipboard or multi-add actions.
      if (isBasic() && ((mod && /^[cxv]$/i.test(e.key)) || (e.code === 'Space' && mod && !e.shiftKey))) { e.preventDefault(); return; }
      if (isReadOnly() && (['Delete', 'Backspace', 'Enter', 'Tab', 'ArrowLeft'].includes(e.key) || e.code === 'Space' || (mod && /^[zyx]$/i.test(e.key)))) { e.preventDefault(); return; }

      // ── 노드 복사 (Ctrl+C) — 러버밴드 다중 선택/단일 선택의 서브트리를
      // 내부 클립보드에 담고, 시스템 클립보드에는 토큰만 쓴다. 붙여넣기
      // (Ctrl+V)는 위 handlePaste 가 토큰을 알아보고 선택 노드의 하위로
      // 붙인다 (2026-08-04 보고 수정).
      if (mod && (e.key === 'c' || e.key === 'C')) {
        const ids = multiSelectedIds.length > 1
          ? multiSelectedIds
          : selectedId && selectedId !== 'root' ? [selectedId] : [];
        if (!ids.length) return; // 복사할 노드 없음 — 브라우저 기본 동작
        // 캔버스에서 텍스트를 드래그 선택한 상태면 텍스트 복사를 우선
        if ((window.getSelection()?.toString() ?? '').trim()) return;
        e.preventDefault();
        const subtrees = collectSubtrees(useDocumentStore.getState().map, ids);
        if (!subtrees.length) return;
        const token = stashNodes(subtrees, useDocumentStore.getState().docEpoch);
        void navigator.clipboard?.writeText?.(token).catch(() => { /* http 등 */ });
        return;
      }

      // ── 노드 잘라내기 (Ctrl+X) — 복사와 같은 방식으로 담고 원본을
      // 지운다. 붙여넣기(Ctrl+V)는 복사와 동일 경로 (2026-08-05 보고:
      // 복사·붙여넣기는 되는데 잘라내기가 없었다). 중심 주제는 지울 수
      // 없으므로 복사와 마찬가지로 대상에서 빠진다.
      if (mod && (e.key === 'x' || e.key === 'X')) {
        const ids = multiSelectedIds.length > 1
          ? multiSelectedIds
          : selectedId && selectedId !== 'root' ? [selectedId] : [];
        if (!ids.length) return;
        if ((window.getSelection()?.toString() ?? '').trim()) return;
        e.preventDefault();
        const subtrees = collectSubtrees(useDocumentStore.getState().map, ids);
        if (!subtrees.length) return;
        const token = stashNodes(subtrees, useDocumentStore.getState().docEpoch);
        void navigator.clipboard?.writeText?.(token).catch(() => { /* http 등 */ });
        // 담은 뒤 원본 삭제 — Ctrl+Z 한 번으로 되돌아온다
        if (ids.length > 1) deleteNodesBulk(ids);
        else deleteNode(ids[0]);
        return;
      }

      // Undo / redo (in-memory, no DB)
      if (mod && (e.key === 'z' || e.key === 'Z') && !e.shiftKey) {
        e.preventDefault();
        undo();
        return;
      }
      if (mod && ((e.key === 'y' || e.key === 'Y') || ((e.key === 'z' || e.key === 'Z') && e.shiftKey))) {
        e.preventDefault();
        redo();
        return;
      }

      // ── Node-add direction shortcuts (spec NODE-13) ──
      // ⬅ 형제 이전: Shift + Ctrl + Space
      if (e.code === 'Space' && e.shiftKey && mod) {
        e.preventDefault();
        handleAddSibling('before');
        return;
      }
      // Ctrl + Space → 다중 노드 추가
      if (e.code === 'Space' && mod) {
        e.preventDefault();
        setMultiAddOpen(true);
        return;
      }
      // ➡ 형제 다음: Shift + Space
      if (e.code === 'Space' && e.shiftKey) {
        e.preventDefault();
        handleAddSibling('after');
        return;
      }
      // ⬇ 자식: Space
      if (e.code === 'Space') {
        e.preventDefault();
        handleAddChild();
        return;
      }
      // ⬆ 부모: Ctrl + ←
      if (e.key === 'ArrowLeft' && mod) {
        e.preventDefault();
        handleAddParent();
        return;
      }

      // Tab → add child, Enter → add sibling (next) — convenience
      if (e.key === 'Tab') {
        e.preventDefault();
        handleAddChild();
        return;
      }

      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleAddSibling();
        return;
      }

      if (e.key === 'Delete') {
        e.preventDefault();

        // 고른 연결선 삭제 (2026-09-22)
        if (selectedConnectorId) {
          removeConnector(selectedConnectorId);
          setSelectedConnectorId(null);
          return;
        }
        // 러버밴드 다중 선택 = 일괄 삭제 (한 번의 undo 단계)
        if (multiSelectedIds.length > 1) {
          deleteNodesBulk(multiSelectedIds);
          selectOne(null);
          return;
        }
        if (!selectedId || selectedId === 'root') return;

        deleteNode(selectedId);
        selectOne(null);
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        // 중심주제 배치 모드 취소 (2026-10-02)
        if (placingCenter) { setPlacingCenter(false); return; }
        // 스타일 복사(붓) 모드면 붓만 내려놓는다 — 선택은 그대로
        if (stylePainter) { setStylePainter(null); return; }
        if (tagPainter) { setTagPainter(null); return; }
        // 연결 모드 취소 · 연결선 선택 해제 (2026-09-22)
        if (connectMode) { setConnectMode(null); return; }
        if (selectedConnectorId) { setSelectedConnectorId(null); return; }
        selectOne(null);
        setPopover(null);
        return;
      }

      // Alt 가 함께면 확대/축소가 아니라 선택 노드 하위 펼치기/접기(아래)
      if (!e.altKey && (e.key === '+' || e.key === '=')) {
        e.preventDefault();
        zoomIn();
        return;
      }

      if (!e.altKey && (e.key === '-' || e.key === '_')) {
        e.preventDefault();
        zoomOut();
        return;
      }

      if (e.key === '0' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        resetView();
        return;
      }

      // 미니맵 토글 — Alt+H만 사용. 다른 Alt 조합은 가로채지 않는다.
      // 한글 자판의 같은 키(ㅗ)도 받는다. Alt 없는 H는 아래 Pan 모드.
      if (e.altKey && ['h', 'H', 'ㅗ'].includes(e.key)) {
        e.preventDefault();
        toggleMinimap();
        return;
      }

      if (!e.altKey && (e.key === 'h' || e.key === 'H' || e.key === 'ㅗ')) {
        e.preventDefault();
        togglePanMode();
        return;
      }

      if (e.key === 'f' && e.altKey) {
        e.preventDefault();
        focusSelected();
      }
      // 선택 노드 하위 모두 펼치기/접기 (2026-09-08) — 다중 선택이면 전부
      if (e.altKey && (e.key === '=' || e.key === '+' || e.key === '-' || e.key === '_')) {
        const targets = multiSelectedIds.length > 1
          ? multiSelectedIds
          : (selectedId && selectedId !== 'root' ? [selectedId] : []);
        if (!targets.length) return;
        e.preventDefault();
        if (e.key === '=' || e.key === '+') expandSubtree(targets);
        else collapseSubtree(targets);
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  });

  // ── 손가락 조작 (모바일 웹, 2026-10-05) ──────────────────────────────
  // 마우스·펜은 아래 예전 길 그대로다. 손가락(pointerType 'touch')만:
  //   · 한 손가락 — 노드 위에서 끌면 노드 이동(10px 넘게 움직인 뒤), 빈 곳·중심
  //     주제에서 끌면 화면 이동(러버밴드 대신). 톡 = 선택, 고른 노드를 다시 톡
  //     (= 두 번 톡) = 글 편집, 길게 누르기 = 선택 + 노드 메뉴.
  //   · 두 손가락 — 벌리고 오므리기 = 두 손가락 가운데를 기준으로 확대/축소(휠과
  //     같은 식·같은 한계), 같이 끌기 = 화면 이동. 두 번째 손가락이 닿는 순간
  //     진행 중이던 노드 끌기·화면 이동은 취소된다.
  // 손가락마다 pointerId 로 따로 따라간다.
  const touchPtsRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{
    a: number; b: number; d0: number;
    mid0: { x: number; y: number }; zoom0: number; panX0: number; panY0: number;
  } | null>(null);
  const touchTapRef = useRef<{
    pointerId: number; x: number; y: number; t0: number;
    nodeId: string | null; wasSelected: boolean; moved: boolean; longFired: boolean;
  } | null>(null);
  const longPressTimer = useRef<number | undefined>(undefined);
  const requestEdit = useInteractionStore((s) => s.requestEdit);
  const openNodeMenu = useInteractionStore((s) => s.openNodeMenu);

  const cancelLongPress = () => {
    window.clearTimeout(longPressTimer.current);
    longPressTimer.current = undefined;
  };

  cancelCameraRef.current = (flush = true) => {
    cancelLongPress();
    pinchRef.current = null;
    touchPtsRef.current.clear();
    touchTapRef.current = null;
    endPanRef.current(flush);
  };

  /** 두 번째 손가락 — 한 손가락 조작을 모두 거두고 핀치를 시작한다 */
  const startPinch = (svg: SVGSVGElement) => {
    cancelLongPress();
    touchTapRef.current = null;
    if (nodeDragRef.current) {
      nodeDragRef.current = null;
      dropZoneRef.current = null;
      setDropZone(null);
      setDragGhost(null);
      setCenterGuides([]);
    }
    if (marqueeRef.current) { marqueeRef.current = null; setMarquee(null); }
    panFrames.current?.flush();
    const livePan = panRender.active.current ? useViewportStore.getState() : { panX, panY };
    dragRef.current = null;
    panRender.end();
    setPanning(false);
    setPanMoved(false);
    const [[a, pa], [b, pb]] = Array.from(touchPtsRef.current.entries());
    for (const id of [a, b]) {
      try { svg.setPointerCapture(id); } catch { /* 이미 떨어진 손가락 */ }
    }
    pinchRef.current = {
      a, b,
      d0: Math.max(1, Math.hypot(pb.x - pa.x, pb.y - pa.y)),
      mid0: clientToViewBox((pa.x + pb.x) / 2, (pa.y + pb.y) / 2),
      zoom0: useViewportStore.getState().zoom,
      // 화면에 실제로 쓰인 pan (첫 화면 보호 중이면 그 값) — 마우스 끌기와 같은 기준
      panX0: livePan.panX, panY0: livePan.panY,
    };
    suppressClickRef.current = true;
  };

  /** 핀치 중 — 휠 확대와 같은 식: 처음 두 손가락 가운데의 맵 점이 지금 가운데에 오게 */
  const movePinch = () => {
    const p = pinchRef.current;
    if (!p) return;
    const pa = touchPtsRef.current.get(p.a);
    const pb = touchPtsRef.current.get(p.b);
    if (!pa || !pb) return;
    const d = Math.max(1, Math.hypot(pb.x - pa.x, pb.y - pa.y));
    const mid = clientToViewBox((pa.x + pb.x) / 2, (pa.y + pb.y) / 2);
    const s1 = p.zoom0 / 100;
    const zoomNext = clampZoom(Math.round(p.zoom0 * (d / p.d0)));
    const s2 = zoomNext / 100;
    // screen = (w − C)·s + C + pan  ⇒  pan' = mid − C − (mid0 − C − pan0)·s2/s1
    const st = useViewportStore.getState();
    ownCameraWrite.current = true;
    try {
      st.setZoom(zoomNext);
      st.setPan(
        mid.x - CX - ((p.mid0.x - CX - p.panX0) / s1) * s2,
        mid.y - CY - ((p.mid0.y - CY - p.panY0) / s1) * s2,
        false,
      );
    } finally { ownCameraWrite.current = false; }
  };

  /** 손가락이 닿았다 — 이 손가락의 처리가 여기서 끝났으면 true */
  const handleTouchDown = (e: ReactPointerEvent<SVGSVGElement>): boolean => {
    // 호환 마우스 이벤트(mousedown 의 포커스 이동·글자 선택)를 막는다 — click 은 그대로 온다.
    // 그래서 편집창의 blur(=저장)도 직접 일으킨다 (데스크톱에서 캔버스를 누르면 저장되듯)
    e.preventDefault();
    const ae = document.activeElement as HTMLElement | null;
    if (ae && (ae.tagName === 'TEXTAREA' || ae.tagName === 'INPUT')) ae.blur();
    const pts = touchPtsRef.current;
    if (e.isPrimary) { pts.clear(); pinchRef.current = null; } // 새 터치 — 놓친 손가락 정리
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) { startPinch(e.currentTarget); return true; }
    if (pts.size > 2) return true; // 세 번째 손가락은 무시
    suppressClickRef.current = false; // 지난 제스처가 남긴 것 — 이번 톡에는 무관
    const nodeEl = (e.target as Element).closest('[data-node-id]');
    const nodeId = nodeEl?.getAttribute('data-node-id') ?? null;
    touchTapRef.current = {
      pointerId: e.pointerId, x: e.clientX, y: e.clientY, t0: Date.now(),
      nodeId,
      wasSelected: !!nodeId && nodeId === selectedId && multiSelectedIds.length <= 1,
      moved: false, longFired: false,
    };
    cancelLongPress();
    if (nodeId) {
      longPressTimer.current = window.setTimeout(() => {
        const tap = touchTapRef.current;
        if (!tap || tap.moved || tap.nodeId !== nodeId) return;
        tap.longFired = true;
        pressRef.current.long = true; // 손을 뗄 때 오는 click 이 바로 열기가 되지 않게
        selectOneRef.current(nodeId);
        if (compact && !isBasic()) openNodeMenu(); else showNodeMenu(nodeId, tap.x, tap.y);
        try { navigator.vibrate?.(12); } catch { /* 지원 안 함 */ }
      }, LONG_PRESS_MS);
    }
    return false;
  };

  /** 손가락을 뗐다 — 핀치였으면 true (나머지 처리는 건너뛴다) */
  const handleTouchUp = (e: ReactPointerEvent<SVGSVGElement>): boolean => {
    const pts = touchPtsRef.current;
    pts.delete(e.pointerId);
    const p = pinchRef.current;
    if (p && (p.a === e.pointerId || p.b === e.pointerId)) {
      pinchRef.current = null;
      // 남은 손가락으로 이어서 화면 이동
      const restId = p.a === e.pointerId ? p.b : p.a;
      const rest = pts.get(restId);
      if (rest) {
        const vp = useViewportStore.getState();
        dragRef.current = {
          pointerId: restId, startX: rest.x, startY: rest.y,
          panX0: vp.panX, panY0: vp.panY, moved: true, needsCapture: false, viewScale: getViewScale(),
        };
        panRender.begin();
        setPanning(true);
        setPanMoved(true);
      }
      return true;
    }
    const tap = touchTapRef.current;
    if (tap && tap.pointerId === e.pointerId) {
      touchTapRef.current = null;
      cancelLongPress();
      const isTap = e.type === 'pointerup' && !tap.moved && !tap.longFired;
      // 고른 노드를 다시 톡 = 편집 (두 번 톡도 이것 — 첫 톡이 고르고 둘째가 편집).
      // 붓·연결 모드에서는 톡이 칠하기·끝점이라 편집하지 않는다.
      if (!isReadOnly() && isTap && tap.nodeId && tap.wasSelected && !stylePainter && !tagPainter && !connectMode
          && editingNodeId !== tap.nodeId
          // 바로 열기 노드의 톡은 열기다 — 편집은 길게 눌러 나오는 메뉴로
          && !(clickToOpen && !isBasic() && directOpenKind(nodesRef.current.find((nd) => nd.id === tap.nodeId)))) {
        primeTouchKeyboard(); // 톡 처리 안에서 — iOS 가 키보드를 띄우게
        requestEdit(tap.nodeId);
      }
    }
    return false;
  };

  const handlePointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    const isTouch = e.pointerType === 'touch';
    if (e.isPrimary) {
      pressRef.current = {
        x: e.clientX, y: e.clientY, button: e.button, moved: false, long: false, editing: !!editingNodeId,
        nodeId: (e.target as Element).closest('[data-node-id]')?.getAttribute('data-node-id') ?? null,
      };
    } else pressRef.current.moved = true; // 두 번째 손가락 = 확대·축소
    if (!isTouch || e.isPrimary) cancelCameraRef.current();
    // A new pointer gesture is intentional, even if the previous browser
    // emitted no native click after capture/release.
    if (centerDragClickRef.current) suppressClickRef.current = false;
    centerDragClickRef.current = false;
    if (isTouch && handleTouchDown(e)) return;
    // 휠 클릭 + 우클릭 드래그 = 임시 Pan (Pan 모드를 켜지 않고도 화면 이동,
    // 버튼을 떼면 자동 해제). 우클릭 컨텍스트 메뉴는 svg에서 차단.
    const isMiddleButton = e.button === 1 || e.button === 2;
    const nodeEl = (e.target as Element).closest('[data-node-id]');
    const onEmptyCanvas = (e.target as Element).tagName === 'svg';

    // 중심주제 배치 모드 — 빈 자리 클릭 = **거기에** 새 중심 (루트가 클릭 지점
    // 가운데에 오도록 pos 는 첫 중심 루트(CX, CY) 기준 상대 좌표). 노드 위를
    // 클릭하면 배치를 접고 평소대로(선택) 간다.
    if (!isBasic() && !isReadOnly() && placingCenter && e.button === 0) {
      setPlacingCenter(false);
      if (onEmptyCanvas) {
        const w = clientToWorld(e.clientX, e.clientY);
        const id = addCenter(undefined, { dx: w.x - CX, dy: w.y - CY });
        selectOne(id);
        // 뒤따르는 svg onClick(빈 캔버스 = 선택 해제)이 방금 만든 중심을 풀지 않게
        suppressClickRef.current = true;
        return;
      }
    }

    // Start a node drag (reparent) when pressing on a non-root node body.
    //
    // ★ **Pan 모드에서는 노드가 움직이지 않는다** (2026-09-21 사용자 결정:
    //   "Pan 모드일 때는 노드 이동이 안 되도록 해줘"). 막는 것은 **끌어
    //   옮기는 것 하나**다 — 고르는 것은 그대로 된다(같은 날 후속 보고:
    //   "노드를 선택하여 이동하여 다른 노드에 붙여넣기만 막아줘").
    //   누르는 즉시 포인터를 잡지 않는 것이 그 열쇠다 (아래 `deferCapture`).
    //
    //   2026-07 에는 **반대로** 정했었다 — "Pan 모드가 노드 드래그를 막으면
    //   좌/우 이동 등 노드 조작이 전부 안 되는 것처럼 보인다"는 이유였다.
    //   그때는 Pan 모드에 든 것을 알려 주는 표시가 없어서 **모드를 켠 줄
    //   모르고** 노드를 끌다가 "고장났다"고 여겼던 것이다. 지금은 상단
    //   배지·테두리 하이라이트·`grab` 커서가 모드를 분명히 말해 주므로,
    //   **모드가 하나의 일만 하는 쪽**이 맞다 — 화면을 옮기려고 켠 모드에서
    //   노드가 딸려 오면 맵이 조용히 망가진다(되돌리기로만 복구된다).
    //
    // Capture happens later, only once it actually moves, so a plain tap
    // still selects via the node's onClick.
    if (!isReadOnly() && !isMiddleButton && !panMode && nodeEl) {
      const id = nodeEl.getAttribute('data-node-id');
      const candidate = nodesRef.current.find((nd) => nd.id === id);
      const isCenter = candidate?.depth === 0;
      if (e.button === 0 && id && (!isCenter || (!isBasic() && (id !== sample.root.id || sample.canvasMode === 'freeform')))) {
        dropZoneRef.current = null; // 이전 드래그의 드롭존 잔류 방지
        nodeDragRef.current = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          id,
          dragging: false,
          // depth 0 이면서 'root' 가 아니다 = 두 번째 이후의 중심주제 루트
          center: isCenter,
          geometry: candidate ? { x: candidate.x, y: candidate.y, w: candidate.w, h: candidate.h, startX: clientToWorld(e.clientX, e.clientY).x, startY: clientToWorld(e.clientX, e.clientY).y } : undefined,
        };
        return;
      }
    }

    if (e.button !== 0 && !isMiddleButton) return;

    // Pan은 Pan 모드(H) 또는 휠 클릭에서만 — Pan 모드가 아닐 때 빈 캔버스
    // 드래그는 러버밴드(사각형) 다중 선택이다.
    if (!isMiddleButton && !panMode && !isTouch) {
      if (onEmptyCanvas) {
        e.currentTarget.setPointerCapture(e.pointerId);
        const w = clientToWorld(e.clientX, e.clientY);
        marqueeRef.current = { pointerId: e.pointerId, x0: w.x, y0: w.y, moved: false };
      }
      return;
    }

    // ★ **Pan 모드에서 노드를 누르면 포인터를 바로 잡지 않는다**
    //   (2026-09-21 사용자 보고: "Pan 모드에서 노드 선택이 안 된다").
    //
    //   `setPointerCapture` 를 누르는 즉시 걸면, 그 뒤의 `click` 이 눌린
    //   노드가 아니라 **캡처한 svg 로 배달된다.** 그러면 노드의 onClick
    //   (선택)은 뜨지 않고 svg 의 onClick(빈 곳 = 선택 해제)이 떠서, Pan
    //   모드에서는 노드를 고를 수도 없고 이미 고른 것도 풀려 버렸다.
    //   그래서 [모두 펼치기]·[모두 접기]의 "선택한 노드만" 도 안 먹었다.
    //
    //   노드 드래그와 같은 방법으로 **움직이기 시작한 뒤에만** 잡는다 —
    //   톡 누른 것은 캡처가 없으니 그대로 노드 선택(→ 아웃라인 동기화)이
    //   되고, 끌면 예전처럼 화면이 따라온다. 막는 것은 **노드를 끌어
    //   옮기는 것** 하나뿐이다 (위 분기).
    // 손가락은 Pan 모드가 아니어도 빈 곳·중심 주제를 끌면 화면 이동이다 — 중심 주제를
    // 톡한 것이 선택되도록 같은 이유로 캡처를 미룬다
    const branchEl = (e.target as Element).closest('[data-branch-target]');
    const deferCapture = !isMiddleButton && (panMode || isTouch) && !!(nodeEl || branchEl);
    if (!deferCapture) e.currentTarget.setPointerCapture(e.pointerId);
    const latestPan = useViewportStore.getState();
    const startPanX = homeGuard ? panX : latestPan.panX;
    const startPanY = homeGuard ? panY : latestPan.panY;
    ownCameraWrite.current = true;
    try { panRender.begin(homeGuard ? panX : undefined, homeGuard ? panY : undefined); }
    finally { ownCameraWrite.current = false; }
    setPanning(true);
    setPanMoved(false);

    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      panX0: startPanX,
      panY0: startPanY,
      moved: false,
      needsCapture: deferCapture,
      viewScale: getViewScale(),
      buttonMask: isTouch ? undefined : e.button === 2 ? 2 : e.button === 1 ? 4 : 1,
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const isTouch = e.pointerType === 'touch';
    const press = pressRef.current;
    if (!press.moved && e.buttons && Math.abs(e.clientX - press.x) + Math.abs(e.clientY - press.y) > (isTouch ? TOUCH_DRAG_START : 4)) press.moved = true;
    if (isTouch) {
      const pts = touchPtsRef.current;
      if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinchRef.current) { movePinch(); return; }
      const tap = touchTapRef.current;
      if (tap && tap.pointerId === e.pointerId && !tap.moved
          && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > TAP_SLOP) {
        tap.moved = true;
        cancelLongPress();
      }
    }
    const nodeDrag = nodeDragRef.current;
    if (nodeDrag && nodeDrag.pointerId === e.pointerId) {
      const dx = e.clientX - nodeDrag.startX;
      const dy = e.clientY - nodeDrag.startY;

      if (!nodeDrag.dragging && Math.abs(dx) + Math.abs(dy) > (isTouch ? TOUCH_DRAG_START : 4)) {
        nodeDrag.dragging = true;
        if (nodeDrag.center && !isReadOnly() && !isBasic()
            && (nodeDrag.id !== sample.root.id || sample.canvasMode === 'freeform')) {
          // Freeze the rendered home pan, not a possibly stale store pan.
          // Only a real center drag disarms auto-home; taps keep it armed.
          useViewportStore.getState().setPan(panX, panY);
        }
        e.currentTarget.setPointerCapture(e.pointerId);
      }

      if (isReadOnly()) { setDropZone(null); setDragGhost(null); return; }
      if (nodeDrag.dragging && nodeDrag.center && !isBasic() && (nodeDrag.id !== sample.root.id || sample.canvasMode === 'freeform')) {
        // 중심주제 옮기기 — 드롭존 없이 그림자만 따라간다
        const w = clientToWorld(e.clientX, e.clientY);
        const dragged = nodesRef.current.find((nd) => nd.id === nodeDrag.id);
        if (dragged) {
          const g = nodeDrag.geometry!;
          const x = g.x + w.x - g.startX, y = g.y + w.y - g.startY;
          setDragGhost({ x, y, w: g.w, h: g.h, flip: null, count: 1 });
          const excludedIds = new Set(subtreeOf(nodeDrag.id, nodesRef.current).map((n) => n.id));
          const a = clientToWorld(0, 0), b = clientToWorld(1, 1);
          const rect = svgRef.current?.getBoundingClientRect();
          if (rect && sample.canvasMode === 'freeform') {
            const k = Math.min(rect.width / W, rect.height / H) || 1;
            const left = rect.left + (rect.width - W * k) / 2, top = rect.top + (rect.height - H * k) / 2;
            const tl = clientToWorld(left, top), br = clientToWorld(left + W * k, top + H * k);
            setCenterGuides(computeCenterAlignmentGuides({
              moving: { id: nodeDrag.id, left: x - g.w / 2, top: y - g.h / 2, width: g.w, height: g.h },
              targets: visibleNodes.map((n) => ({ id: n.id, left: n.x - n.w / 2, top: n.y - n.h / 2, width: n.w, height: n.h })),
              excludedIds, viewport: { left: tl.x, top: tl.y, width: br.x - tl.x, height: br.y - tl.y },
              worldPerScreenPixel: { x: Math.abs(b.x - a.x), y: Math.abs(b.y - a.y) },
            }));
          }
        }
        return;
      }
      if (nodeDrag.dragging) {
        const w = clientToWorld(e.clientX, e.clientY);
        const dragIds = dragIdsFor(nodeDrag.id);
        const zone = findDropZone(w.x, w.y, dragIds);
        dropZoneRef.current = zone; // 동기 갱신 — 드롭 시 낡은 값 방지
        setDropZone(zone);
        const dragged = nodesRef.current.find((nd) => nd.id === nodeDrag.id);
        if (dragged) {
          // 방사형·양쪽에서 반대쪽 빈 공간 위 → "놓으면 좌/우 이동" 안내
          const rootN = nodesRef.current.find((nd) => nd.depth === 0);
          const dropSide = rootN && w.x < rootN.x ? 'left' : 'right';
          const flip =
            bothSided && !zone && rootN && dragged.side !== dropSide ? dropSide : null;
          setDragGhost({ x: w.x, y: w.y, w: dragged.w, h: dragged.h, flip, count: dragIds.length });
        }
      }
      return;
    }

    // 러버밴드 갱신 — 살짝 움직인 뒤부터 사각형을 그린다
    const mq = marqueeRef.current;
    if (mq && mq.pointerId === e.pointerId) {
      const w = clientToWorld(e.clientX, e.clientY);
      if (!mq.moved && Math.abs(w.x - mq.x0) + Math.abs(w.y - mq.y0) > 4) mq.moved = true;
      if (mq.moved) setMarquee({ x0: mq.x0, y0: mq.y0, x1: w.x, y1: w.y });
      return;
    }

    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    if (!isTouch && drag.buttonMask && !(e.buttons & drag.buttonMask)) {
      endPanRef.current(true, e.clientX, e.clientY);
      return;
    }
    const k = drag.viewScale || 1;
    const dx = (e.clientX - drag.startX) / k;
    const dy = (e.clientY - drag.startY) / k;

    if (Math.abs(dx) + Math.abs(dy) > 3) {
      if (!drag.moved) setPanMoved(true);
      drag.moved = true;
      // 진짜 끌기 시작했다 — 이제 잡는다 (노드 밖으로 나가도 놓치지 않게)
      if (drag.needsCapture) {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.needsCapture = false;
      }
    }

    panFrames.current?.push({ panX: drag.panX0 + dx, panY: drag.panY0 + dy });
  };

  const handlePointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'touch' && handleTouchUp(e)) return;
    const press = pressRef.current;
    if (e.button === 2 && press.button === 2 && press.nodeId && !press.moved && !press.editing) showNodeMenu(press.nodeId, e.clientX, e.clientY);
    const nodeDrag = nodeDragRef.current;
    if (nodeDrag && nodeDrag.pointerId === e.pointerId) {
      nodeDragRef.current = null;

      if (isReadOnly()) { setDropZone(null); setDragGhost(null); return; }
      if (nodeDrag.dragging && nodeDrag.center && !isBasic() && (nodeDrag.id !== sample.root.id || sample.canvasMode === 'freeform')) {
        // 중심주제를 놓았다 — 끈 만큼 옮긴 자리를 첫 중심 루트(CX, CY) 기준
        // 상대 좌표로 저장한다. 레이아웃 엔진이 다음 그리기에서 그 자리에 놓는다.
        const w = clientToWorld(e.clientX, e.clientY);
        setCenterGuides([]);
        const dragged = nodesRef.current.find((nd) => nd.id === nodeDrag.id);
        if (dragged) {
          setCenterPos(nodeDrag.id, {
            dx: nodeDrag.geometry!.x + (w.x - nodeDrag.geometry!.startX) - CX,
            dy: nodeDrag.geometry!.y + (w.y - nodeDrag.geometry!.startY) - CY,
          });
          // A move selects only. Keep painter/connector tools armed for the
          // next intentional click, without applying either on release.
          centerDragClickRef.current = true;
          selectOne(nodeDrag.id, false);
        }
        suppressClickRef.current = true;
        setDropZone(null);
        setDragGhost(null);
        return;
      }
      if (nodeDrag.dragging) {
        // Compute the drop zone from the final pointer position directly so we
        // don't depend on render timing of state.
        const w = clientToWorld(e.clientX, e.clientY);
        // 최종 위치에서 새로 계산 — 폴백은 마지막 move에서 동기 저장한 값
        // (같은 좌표이므로 사실상 동일; 좌표가 어긋난 경우만 대비)
        const dragIds = dragIdsFor(nodeDrag.id);
        const zone = findDropZone(w.x, w.y, dragIds) ?? dropZoneRef.current;
        dropZoneRef.current = null;
        const rootN = nodesRef.current.find((nd) => nd.depth === 0);
        if (zone && dragIds.length > 1) {
          // 다중 선택 드래그 — 고른 노드 **전부**를 같은 자리로 (2026-09-08).
          // '하위'·'이전/다음 형제'는 전부 붙이고, '상위(부모)로 붙이기'는
          // 한 개일 때만이라 안내하고 아무것도 옮기지 않는다.
          if (zone.position === 'parent') {
            notifyPaste(tr('editor.canvas.parentMultiBlocked', { n: dragIds.length }));
          } else {
            const r = moveNodesRelative(dragIds, zone.targetId, zone.position);
            if (r.reason === 'ok') {
              // 방사형·양쪽: 루트에 떨어뜨리면 놓은 쪽(좌/우)으로 배치
              if (bothSided && zone.targetId === 'root' && zone.position === 'child' && rootN) {
                const side = w.x < rootN.x ? 'left' : 'right';
                for (const id of dragIds) setBranchSide(id, side);
              }
              // 옮긴 뒤에도 다중 선택은 그대로 — 이어서 크기·스타일을 같이 손볼 수 있게
              if (searchHitId) setSearchHitId(null);
              onSelect(nodeDrag.id);
              setMultiSelectedIds(dragIds);
            } else if (r.reason === 'failed') {
              notifyPaste(tr('editor.canvas.moveFailed'));
            } else if (r.reason === 'into-self') {
              notifyPaste(tr('editor.canvas.moveIntoSelf'));
            }
          }
        } else if (zone) {
          const moved = moveNodeRelative(nodeDrag.id, zone.targetId, zone.position);
          if (moved) {
            // 방사형·양쪽: 루트에 떨어뜨리면 놓은 쪽(좌/우)으로 배치
            if (bothSided && zone.targetId === 'root' && zone.position === 'child' && rootN) {
              setBranchSide(nodeDrag.id, w.x < rootN.x ? 'left' : 'right');
            }
            selectOne(nodeDrag.id);
          }
        } else if (bothSided && rootN && dragIds.length > 1) {
          // 반대쪽 빈 곳에 놓음 — 다중 선택: 고른 것 중 반대쪽에 있는 노드 전부를
          // 그쪽으로 (2레벨은 side 전환, 3레벨 이하는 루트 자식으로 옮긴 뒤 전환)
          const dropSide = w.x < rootN.x ? 'left' : 'right';
          const flipping = dragIds
            .map((id) => nodesRef.current.find((nd) => nd.id === id))
            .filter((nd): nd is NonNullable<typeof nd> => !!nd && nd.side !== dropSide);
          if (flipping.length) {
            const deep = flipping.filter((nd) => nd.depth >= 2).map((nd) => nd.id);
            const r = deep.length ? moveNodesRelative(deep, 'root', 'child') : { reason: 'ok' as const };
            if (r.reason === 'ok') {
              for (const nd of flipping) setBranchSide(nd.id, dropSide);
              onSelect(nodeDrag.id);
              setMultiSelectedIds(dragIds);
            }
          }
        } else if (bothSided && rootN) {
          // 반대쪽 빈 곳에 놓음 (방사형·양쪽) — 좌/우 이동.
          //   · 2레벨(depth 1) 브랜치: side만 전환 (서브트리 그대로)
          //   · 3레벨(depth 2) 이하 노드: 그쪽의 새 2레벨 브랜치가 된다
          //     (반대쪽에는 붙을 부모가 없으므로 루트 자식으로 이동)
          const dragged = nodesRef.current.find((nd) => nd.id === nodeDrag.id);
          const dropSide = w.x < rootN.x ? 'left' : 'right';
          if (dragged && dragged.side !== dropSide) {
            if (dragged.depth === 1) {
              setBranchSide(nodeDrag.id, dropSide);
              selectOne(nodeDrag.id);
            } else {
              const moved = moveNodeRelative(nodeDrag.id, 'root', 'child');
              if (moved) {
                setBranchSide(nodeDrag.id, dropSide);
                selectOne(nodeDrag.id);
              }
            }
          }
        }
        suppressClickRef.current = true;
        setDropZone(null);
        setDragGhost(null);
      }
      return;
    }

    // 러버밴드 확정 — 사각형에 걸친 노드 전체를 다중 선택
    const mq = marqueeRef.current;
    if (mq && mq.pointerId === e.pointerId) {
      marqueeRef.current = null;
      if (mq.moved) {
        const w = clientToWorld(e.clientX, e.clientY);
        const minX = Math.min(mq.x0, w.x), maxX = Math.max(mq.x0, w.x);
        const minY = Math.min(mq.y0, w.y), maxY = Math.max(mq.y0, w.y);
        const hits = nodesRef.current.filter(
          (n) =>
            n.x + n.w / 2 >= minX && n.x - n.w / 2 <= maxX &&
            n.y + n.h / 2 >= minY && n.y - n.h / 2 <= maxY,
        );
        setMultiSelectedIds(hits.map((n) => n.id));
        // 스타일 복사(붓) 모드 — 사각형에 걸린 노드 전부에 한 번에 칠한다
        // (undo 한 단계)
        if (stylePainter && hits.length) applyStyleSnapshot(hits.map((n) => n.id), stylePainter.snap);
        if (tagPainter && hits.length && !isReadOnly()) addTagToNodes(hits.map((n) => n.id), tagPainter);
        // 스타일 탭이 열리도록 첫 노드를 대표 선택으로 지정
        onSelect(hits[0]?.id ?? null);
        suppressClickRef.current = true;
      }
      setMarquee(null);
      return;
    }

    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    endPanRef.current(true, e.clientX, e.clientY);
  };

  // Live edit/popover UI keeps its existing camera-driven React updates.
  panRender.deferAllowed.current = !editingNodeId && !popover;

  return (
    <div
      ref={containerRef}
      data-mm-canvas-root=""
      onDragOver={(e) => {
        // allow dropping external links / files onto a node
        if (e.dataTransfer.types.includes('Files') || e.dataTransfer.types.includes('text/uri-list') || e.dataTransfer.types.includes('text/plain')) {
          e.preventDefault();
        }
      }}
      onDrop={handleExternalDrop}
      style={{
        flex: 1,
        position: 'relative',
        overflow: 'hidden',
        ...canvasBackgroundStyle(t.canvas, canvasStyle, panX, panY, scale),
      }}
    >
      {!basic && !effectivePolicy?.readOnly && <CanvasFloatingToolbar
        t={t}
        hasSelection={!!selectedNode}
        focusActive={!!focusedId}
        onFitView={handleFitWhole}
        onFocusSelected={focusSelected}
      />}

      {/* 연결 모드 안내 (2026-09-22) — 시작 노드가 정해졌고 끝 노드를 기다린다 */}
      {connectMode && (
        <div
          data-testid="connect-hint"
          style={{
            position: 'absolute', top: compact ? 58 : 14, left: '50%',
            transform: 'translateX(-50%)', zIndex: 6,
            display: 'flex', alignItems: 'center', gap: 7,
            padding: '5px 12px', borderRadius: compact ? 14 : 999,
            background: t.primary, color: '#fff',
            fontSize: 12, fontWeight: 600, boxShadow: t.shadowSm,
            pointerEvents: 'none', whiteSpace: compact ? 'normal' : 'nowrap',
            ...(compact ? { width: 'max-content', maxWidth: 'calc(100% - 24px)', textAlign: 'center' as const } : {}),
          }}
        >
          {tr('editor.canvas.connectHint')}
        </div>
      )}

      {/* Pan 모드 표시 — 상단 중앙 배지 + 캔버스 테두리 하이라이트.
          Pan 모드에서는 드래그가 화면 이동이고, 해제하면 드래그가
          다중 선택(러버밴드)이 된다. */}
      {/* 중심주제 배치 모드 배지 (2026-10-02) — Pan 배지와 같은 자리·모양 */}
      {placingCenter && !panMode && (
        <div
          data-testid="center-place-badge"
          style={{
            position: 'absolute', top: compact ? 58 : 14, left: '50%',
            transform: 'translateX(-50%)', zIndex: 6,
            display: 'flex', alignItems: 'center', gap: 7,
            padding: '7px 16px', borderRadius: 20,
            background: t.primary, color: '#FFFFFF',
            fontSize: 12.5, fontWeight: 700,
            boxShadow: '0 4px 14px rgba(60,45,15,0.35)',
            pointerEvents: 'none', whiteSpace: compact ? 'normal' : 'nowrap',
            ...(compact ? { width: 'max-content', maxWidth: 'calc(100% - 24px)', textAlign: 'center' as const } : {}),
          }}
        >
          <span style={{ fontSize: 15 }}>◎</span>
          {tr('editor.canvas.placeCenterHint')}
        </div>
      )}

      {panMode && (
        <>
          {panHintVisible && <div
            data-testid="pan-mode-badge"
            style={{
              position: 'absolute', top: compact ? 58 : 14, left: '50%',
              transform: 'translateX(-50%)', zIndex: 6,
              display: 'flex', alignItems: 'center', gap: compact ? 5 : 7,
              padding: compact ? '4px 11px' : '7px 16px', borderRadius: 20,
              background: t.primary, color: '#FFFFFF',
              fontSize: compact ? 11 : 12.5, fontWeight: compact ? 600 : 700,
              animation: 'mm-pan-hint 4s ease forwards',
              boxShadow: '0 4px 14px rgba(60,45,15,0.35)',
              pointerEvents: 'none', whiteSpace: compact ? 'normal' : 'nowrap',
              ...(compact ? { width: 'max-content', maxWidth: 'calc(100% - 24px)', textAlign: 'center' as const } : {}),
            }}
          >
            <span style={{ fontSize: compact ? 12 : 15 }}>✋</span>
            {tr(compact ? 'editor.canvas.panHintShort' : 'editor.canvas.panHint')}
          </div>}
          <div
            style={{
              position: 'absolute', inset: 0, zIndex: 4,
              border: `2.5px solid ${t.primary}`, borderRadius: 2,
              opacity: 0.55, pointerEvents: 'none',
            }}
          />
        </>
      )}

      {/* 붙여넣기 안내 — 붙일 것이 없을 때 "아무 반응 없음"으로 보이지
          않게 캔버스 위쪽에 잠깐 띄운다 (2026-08-05) */}
      {/* 미니맵 — 우하단 (2026-09-21). 배치된 노드(visibleNodes: 포커스 모드면
          그 하위만)를 작은 사각형으로, 지금 보이는 영역을 끌 수 있는 틀로. */}
      {minimapOpen && (
        <Minimap t={t} nodes={visibleNodes} W={W} H={H} CX={CX} CY={CY} compact={compact} onClose={() => setMinimapOpen(false)} />
      )}

      {/* 스타일 복사(붓) — 커서 오른쪽 아래에 따라다니는 붓 (2026-09-19).
          클릭을 가로채지 않도록 pointer-events 없음. */}
      {stylePainter && brushPos && (
        <div
          data-testid="style-brush-cursor"
          style={{
            position: 'absolute', left: brushPos.x + 14, top: brushPos.y + 10,
            zIndex: 25, pointerEvents: 'none',
            display: 'flex', alignItems: 'center', gap: 4,
            padding: '3px 7px 3px 5px', borderRadius: 12,
            background: t.primary, color: '#fff',
            fontSize: 11, fontWeight: 700, lineHeight: 1,
            boxShadow: '0 3px 10px rgba(60,45,15,0.3)',
          }}
        >
          <I.Brush size={13} strokeWidth={2} />
          {tr('editor.canvas.stylePainter')}
        </div>
      )}
      {tagPainter && !stylePainter && brushPos && (
        <div
          data-testid="tag-brush-cursor"
          style={{
            position: 'absolute', left: brushPos.x + 14, top: brushPos.y + 10,
            zIndex: 25, pointerEvents: 'none', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            padding: '3px 8px', borderRadius: 12,
            background: t.primary, color: '#fff',
            fontSize: 11, fontWeight: 700, lineHeight: 1.2,
            boxShadow: '0 3px 10px rgba(60,45,15,0.3)',
          }}
        >
          {tr('editor.canvas.tagPainter', { tag: tagPainter })}
        </div>
      )}

      {pasteNotice && (
        <div
          data-testid="canvas-notice"
          style={{
            position: 'absolute', top: compact ? 58 : 14, left: '50%',
            transform: 'translateX(-50%)', zIndex: 20,
            maxWidth: compact ? 'calc(100% - 24px)' : 620,
            ...(compact ? { width: 'max-content' } : {}),
            padding: '9px 14px', borderRadius: 8,
            background: t.surface, color: t.text,
            border: `1px solid ${t.warning}`,
            borderLeft: `4px solid ${t.warning}`,
            boxShadow: '0 6px 20px rgba(60,45,15,0.22)',
            fontSize: 12, lineHeight: 1.5,
          }}
        >
          {pasteNotice}
        </div>
      )}

      <style>{'[data-testid="canvas-svg"][data-pan-cursor] * { cursor: inherit !important; }'}</style>
      <svg
        ref={svgRef}
        data-testid="canvas-svg"
        data-pan-cursor={panning ? (panMoved ? 'grabbing' : 'grab') : undefined}
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="xMidYMid meet"
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          cursor: panning ? (panMoved ? 'grabbing' : 'grab') : panMode ? 'grab' : placingCenter ? 'crosshair' : 'default',
          touchAction: 'none',
          // 드래그 시 SVG 글자가 브라우저 '텍스트 선택'으로 잡혀 주황
          // 선택 배경이 그려지는 문제 방지 — 캔버스 글자는 선택 대상이
          // 아니다 (노드 편집창(textarea) 안의 선택은 그대로 동작).
          userSelect: 'none',
          WebkitUserSelect: 'none',
          // iOS 길게 누르기의 '복사·찾아보기' 말풍선을 막는다 — 길게 누르기는 노드 메뉴다
          WebkitTouchCallout: 'none',
        }}
        // 노드 안 사진(SVG image)은 브라우저가 기본 드래그 대상으로 취급해
        // 노드를 끌면 반투명 스냅샷(주황빛 창)이 네이티브 드래그 고스트로
        // 뜬다 — 캔버스 안에서 시작되는 네이티브 드래그를 전부 차단한다.
        // (노드 이동은 포인터 이벤트 기반이라 영향 없고, 외부 파일을
        // 캔버스로 끌어오는 드롭은 밖에서 시작되므로 그대로 동작한다)
        onDragStart={(e) => e.preventDefault()}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={(e) => { handleTouchUp(e); cancelLongPress(); touchTapRef.current = null; pinchRef.current = null; endPanRef.current(false); cancelNodeDrag(); }}
        onLostPointerCapture={(e) => {
          // Capture transferred from a touched descendant is not a lost root
          // gesture. Only react to loss of capture actually held by this SVG.
          if (e.target !== e.currentTarget) return;
          if (dragRef.current?.pointerId === e.pointerId || pinchRef.current?.a === e.pointerId || pinchRef.current?.b === e.pointerId) cancelCameraRef.current();
          if (nodeDragRef.current?.pointerId === e.pointerId) cancelNodeDrag();
        }}
        onClickCapture={(e: MouseEvent<SVGSVGElement>) => {
          if (!centerDragClickRef.current) return;
          centerDragClickRef.current = false;
          suppressClickRef.current = false;
          e.preventDefault();
          e.stopPropagation();
        }}
        onClick={(e: MouseEvent<SVGSVGElement>) => {
          if (suppressClickRef.current) {
            suppressClickRef.current = false;
            return;
          }
          if ((e.target as Element).tagName === 'svg') {
            selectOne(null);
            setPopover(null);
          }
        }}
      >
        <g
          ref={worldRef}
          transform={cameraTransform(CX, CY, panX, panY, zoom)}
        >
          {/* 시간배치 — 수평 시간축 화살표.
              · 타임라인: 시작점 오른쪽 변 → 마지막 주제 너머 한 줄. 주제는
                축에서 위/아래로 떨어져 매달리므로 축이 노드를 가리지 않는다.
              · 중앙노드: **시작점과 축 노드가 모두 축 위에 얹힌다**. 한 줄로
                그으면 선이 노드 글자를 가로지르므로 **사이 빈 칸에만** 토막.

              **축을 무리(그룹)마다 그린다** (2026-08-07 보고 1~3번).
              예전에는 맵 전체 레이아웃이 시간배치일 때만, 그것도 중심
              주제 하나를 시작점으로 삼아 그렸다. 그래서 시간배치를
              **서브트리에 걸면 축도 화살표도 아예 없었다.**
              이제 `_timelineRole === 'axis'` 인 노드를 **부모(=축의 시작점)
              별로 묶어** 그 무리마다 축 한 줄과 화살촉을 그린다. */}
          {!focusedId && (() => {
            const groups = new Map<string, LaidOutNode[]>();
            for (const n of nodes) {
              if (n._timelineRole !== 'axis' || !n.parent) continue;
              const arr = groups.get(n.parent);
              if (arr) arr.push(n); else groups.set(n.parent, [n]);
            }
            if (groups.size === 0) return null;
            const byId = new Map(nodes.map((n) => [n.id, n]));
            const out: React.ReactNode[] = [];
            for (const [anchorId, axisNodes] of groups) {
              const anchor = byId.get(anchorId);
              if (!anchor) continue;
              // 이 무리의 실제 레이아웃 — 중앙노드면 시작점도 축 위에 있다
              const eff = effByNode.get(anchorId) ?? normalizedLayout;
              const centered = eff === 'timeline-center';
              const sorted = [...axisNodes].sort((a, b) => a.x - b.x);
              // 축 끝 = 이 무리(하위 포함)에서 가장 오른쪽 + 46
              const ids = new Set<string>();
              const collect = (id: string) => {
                ids.add(id);
                for (const c of nodes) if (c.parent === id) collect(c.id);
              };
              for (const a of sorted) collect(a.id);
              const maxX = nodes.reduce(
                (m, n) => (ids.has(n.id) ? Math.max(m, n.x + n.w / 2) : m),
                anchor.x + anchor.w / 2,
              );
              // **축 끝이 남의 노드를 침범하지 않게 한다** (2026-08-07 보고 2).
              // 서브트리에 걸면 이 무리 오른쪽에 **다른 가지의 노드**가 서
              // 있다. 그런데 축 끝은 "이 무리의 최대 x + 46" 이라 화살촉이
              // 그 노드 위에 얹혔다. 축 높이와 세로로 겹치면서 축 끝보다
              // 오른쪽에 있는 **가장 가까운 남의 노드** 앞에서 멈춘다.
              const lastRight = Math.max(
                ...[anchor, ...sorted].map((n) => n.x + n.w / 2),
              );
              const blocker = nodes.reduce((m, n) => {
                if (ids.has(n.id) || n.id === anchorId) return m;
                const left = n.x - n.w / 2;
                if (left <= lastRight) return m;              // 축 끝 방향만
                const overlapsY =
                  n.y - n.h / 2 - 6 < anchor.y && anchor.y < n.y + n.h / 2 + 6;
                return overlapsY ? Math.min(m, left) : m;
              }, Number.POSITIVE_INFINITY);
              // 화살촉은 endX 에서 +12 까지 뻗으므로 그만큼 더 물러선다
              const endX = Math.min(maxX + 46, blocker - 18);
              // 축 위에서 선을 비켜야 할 노드들 (중앙노드는 시작점 + 축 노드)
              const onAxis = centered ? [anchor, ...sorted] : [anchor];
              const segs: { x1: number; x2: number }[] = [];
              for (let i = 0; i < onAxis.length - 1; i += 1) {
                segs.push({
                  x1: onAxis[i].x + onAxis[i].w / 2,
                  x2: onAxis[i + 1].x - onAxis[i + 1].w / 2,
                });
              }
              const last = onAxis[onAxis.length - 1];
              const lastEdge = last.x + last.w / 2;
              // 축 끝이 마지막 노드보다 앞서면(자리가 없다) 축도 화살촉도
              // 그리지 않는다 — 억지로 그리면 노드를 뚫고 나간다.
              const hasRoom = endX > lastEdge + 8;
              if (hasRoom) segs.push({ x1: lastEdge, x2: endX });
              out.push(
                <g key={anchorId} data-testid="timeline-axis" pointerEvents="none">
                  {segs.map((s2, i) => (
                    <line key={i} x1={s2.x1} y1={anchor.y} x2={s2.x2} y2={anchor.y}
                          stroke={t.edge} strokeWidth={2.3} strokeLinecap="round" />
                  ))}
                  {/* 축 끝 화살촉 — 시간이 흐르는 방향을 알린다 */}
                  {hasRoom && (
                    <polygon
                      data-testid="timeline-arrow"
                      points={`${endX + 12},${anchor.y} ${endX - 2},${anchor.y - 6} ${endX - 2},${anchor.y + 6}`}
                      fill={t.edge}
                    />
                  )}
                </g>,
              );
            }
            return <>{out}</>;
          })()}

          <TableGridLayer frames={tableFrames} nodesById={visibleById} t={t}
            editable={!basic && !isReadOnly()}
            onCreateCell={(rootId, cell) => {
              if (isBasic() || isReadOnly()) return;
              let id: string | null = null;
              // Mount the newly materialized cells before sending editRequest;
              // NodeRenderer deliberately ignores requests already present on mount.
              flushSync(() => {
                id = useDocumentStore.getState().materializeTableCell(rootId, cell.leafId, cell.steps);
                if (id) onSelectNode(id);
              });
              if (id) useInteractionStore.getState().requestEdit(id);
            }} />
          <g>
            {visibleNodes
              .filter((n) => n.parent && !n._tableCell)
              .map((n) => {
                const p = visibleById.get(n.parent as string);
                if (!p) return null;
                // 컬링 — 양 끝이 다 화면 밖이면 선도 그리지 않는다
                if (drawn && !drawn.has(n.id) && !drawn.has(p.id)) return null;
                // 시간배치(중앙노드): 축 시작점 → 축 노드는 **시간축 자체가
                // 연결선**이다(둘 다 축 위에 있다). 여기서 또 그으면 축과
                // 완전히 겹치고, 먼 노드로 가는 선은 앞 노드들을 관통한다.
                // depth 가 아니라 **역할**로 본다 — 서브트리에 걸면 축 노드의
                // depth 가 1 이 아니다 (2026-08-07).
                if (n._timelineRole === 'axis'
                    && (effByNode.get(p.id) ?? normalizedLayout) === 'timeline-center') {
                  return null;
                }

                return (
                  <EdgeRenderer
                    key={n.id}
                    from={p}
                    to={n}
                    t={t}
                    layoutType={layoutType}
                    onConnect={!basic && !isReadOnly() && !panMode && !placingCenter && !stylePainter && !tagPainter ? connectBranch : undefined}
                  />
                );
              })}
          </g>

          {/* 연결선 — 트리 엣지 뒤·노드 앞 (2026-09-22) */}
          <ConnectorLayer
            part="lines"
            branchTargets={branchTargets}
            connectors={sample.connectors}
            nodesById={visibleById}
            t={t}
            selectedId={basic ? null : selectedConnectorId}
            editable={!basic && !isReadOnly()}
            onSelect={basic ? () => {} : selectConnector}
          />

          <g>
            {drawnNodes.map((n) => (
              <NodeRenderer
                key={n.id}
                n={n}
                t={t}
                selected={n.id === selectedId || multiSet.has(n.id)}
                searchHit={n.id === searchHitId}
                dropTarget={n.id === dropZone?.targetId}
                onSelect={onSelectNode}
                onHover={setHoverNodeId}
                onOpenPopover={onOpenPopover}
                onDirectOpen={onDirectOpen}
                collabs={collabs}
                editingPolicy={effectivePolicy}
              />
            ))}
          </g>

          {/* Drop-zone indicator while dragging (green bar at the target side) */}
          {dropZone && (() => {
            const tgt = nodes.find((n) => n.id === dropZone.targetId);
            if (!tgt) return null;
            const BAR = 6;
            // findDropZone 과 같은 기하(dropGeometry) — 바는 그 존의 변에
            const axes = zoneAxesFor(tgt, nodes, (id) => effByNode.get(id) ?? '');
            const topBar = { x: tgt.x - tgt.w / 2, y: tgt.y - tgt.h / 2 - BAR, w: tgt.w, h: BAR };
            const bottomBar = { x: tgt.x - tgt.w / 2, y: tgt.y + tgt.h / 2, w: tgt.w, h: BAR };
            const leftBar = { x: tgt.x - tgt.w / 2 - BAR, y: tgt.y - tgt.h / 2, w: BAR, h: tgt.h };
            const rightBar = { x: tgt.x + tgt.w / 2, y: tgt.y - tgt.h / 2, w: BAR, h: tgt.h };
            const edgeBar = (dir: 'left' | 'right' | 'down' | 'up') =>
              dir === 'down' ? bottomBar : dir === 'up' ? topBar
                : dir === 'left' ? leftBar : rightBar;
            const bar = dropZone.position === 'before' ? edgeBar(axes.beforeDir)
              : dropZone.position === 'after' ? edgeBar(axes.afterDir)
                : dropZone.position === 'parent' ? edgeBar(axes.parentDir)
                  : edgeBar(axes.childDir); // child — 자식이 놓이는 변
            // 'child' 는 **노드 전체를 초록 테두리로 감싸** "이 노드
            // 안에 넣는다"를 분명히 한다 (2026-08-05) — 변에 붙은 얇은
            // 바만으로는 형제 바와 혼동됐다. 자식이 자라는 변의 바도
            // 함께 그려 어느 쪽에 붙을지 같이 보여 준다.
            const isChild = dropZone.position === 'child';
            // 다중 선택 드래그에서 '상위' 존은 **막힌 자리** — 놓아도 안
            // 옮겨지므로 미리 경고색 바 + 이유를 보여 준다 (2026-09-08)
            const blocked = dropZone.position === 'parent' && (dragGhost?.count ?? 1) > 1;
            const barColor = blocked ? t.warning : t.success;
            return (
              <g pointerEvents="none">
                {isChild && (
                  <rect
                    x={tgt.x - tgt.w / 2 - 3} y={tgt.y - tgt.h / 2 - 3}
                    width={tgt.w + 6} height={tgt.h + 6} rx={10}
                    fill={t.success} fillOpacity="0.12"
                    stroke={t.success} strokeWidth={2} />
                )}
                <rect x={bar.x} y={bar.y} width={bar.w} height={bar.h} rx={3}
                  fill={barColor} opacity="0.95" />
                {blocked && (
                  <g data-testid="drop-parent-blocked"
                     transform={`translate(${tgt.x}, ${tgt.y - tgt.h / 2 - 22})`}>
                    <rect x={-92} y={-11} width={184} height={22} rx={11}
                          fill={t.warning} opacity={0.95} />
                    <text y={4} fontSize={11.5} fontWeight={700} fill="#FFFFFF"
                          textAnchor="middle">
                      {tr('editor.canvas.parentOnlyOne')}
                    </text>
                  </g>
                )}
              </g>
            );
          })()}

          {/* 연결선 라벨 — 노드 위 (2026-09-22) */}
          <ConnectorLayer
            part="labels"
            branchTargets={branchTargets}
            connectors={sample.connectors}
            nodesById={visibleById}
            t={t}
            selectedId={basic ? null : selectedConnectorId}
            editable={!basic && !isReadOnly()}
            onSelect={basic ? () => {} : selectConnector}
          />

          {(!basic || effectivePolicy?.nodeIndicators === true) && !isReadOnly() && selectedNode && !dropZone && editingNodeId !== selectedNode.id &&
            multiSelectedIds.length <= 1 && (
            <g className="mm-overlay-controls">
              <NodeIndicators
                node={selectedNode}
                t={t}
                rootChildSides={rootChildSides}
                rootCollapsible={sample.canvasMode === 'freeform' && (selectedNode._childCount ?? 0) > 0}
                effLayout={selectedLayout}
                parentLayout={selectedNode._tableCell ? 'table' : selectedNode.parent ? effByNode.get(selectedNode.parent) : undefined}
                onAddChild={handleAddChild}
                onAddParent={handleAddParent}
                onAddSiblingBefore={() => handleAddSibling('before')}
                onAddSiblingAfter={() => handleAddSibling('after')}
              />
            </g>
          )}

          {/* 러버밴드(다중 선택) 사각형 */}
          {marquee && (
            <rect
              x={Math.min(marquee.x0, marquee.x1)}
              y={Math.min(marquee.y0, marquee.y1)}
              width={Math.abs(marquee.x1 - marquee.x0)}
              height={Math.abs(marquee.y1 - marquee.y0)}
              fill={t.primary}
              opacity="0.08"
              stroke={t.primary}
              strokeWidth="1.4"
              strokeDasharray="5 3"
              pointerEvents="none"
            />
          )}

          {/* Collapse / expand toggle (top overlay, always clickable). Shown
              only for nodes that have children, and only when the display
              toggle is on. Hidden in print / image export (mm-overlay-controls).
              The add-child "+" is NOT persistent — it appears only on the
              selected node via NodeIndicators (spec NODE-13). */}
          {!dragGhost && (
            <g className="mm-overlay-controls">
              {visibleNodes
                .filter((n) => (n.depth > 0 || sample.canvasMode === 'freeform') && (n._childCount ?? 0) > 0)
                // Hide on the selected node and its parent so it doesn't overlap
                // the selected node's +/- add indicators. **러버밴드 다중 선택
                // 중에는 +/- 가 없으므로 숨기지 않는다** (2026-09-21 보고: 접힌
                // 노드 여럿을 고르면 대표(첫) 노드의 접힘 숫자만 사라졌다).
                .filter((n) => (sample.canvasMode === 'freeform' && n.depth === 0)
                  || multiSelectedIds.length > 1
                  || (n.id !== selectedId && n.id !== (selectedNode?.parent ?? '')))
                .filter((n) => isDrawn(n.id))
                .map((n) => {
                  // 접기 토글 위치 — 레이아웃 종류로 "결정론적으로" 정한다.
                  // 예전의 자식 좌표 평균 방향 방식은 같은 레이아웃에서도
                  // 자식 수·높이에 따라 노드마다 하단/오른쪽이 뒤섞였다
                  // (2026-07). 방사형·양쪽/타임라인처럼 방향이 데이터에
                  // 달린 레이아웃만 자식 좌표 평균으로 판단한다.
                  // (HTML 뷰어 drawNode와 동일 규칙)
                  const eff = n.layoutType ?? effByNode.get(n.id) ?? '';
                  // 자식 좌표 평균 방향 — collapseAnchor 가 레이아웃으로
                  // 방향을 못 정할 때만 쓰는 폴백
                  let sd: FallbackDir = (n.side === 'left' ? 'left' : 'right');
                  if (!n.collapsed) {
                    let adx = 0; let ady = 0; let acnt = 0;
                    for (const c of childrenOf.get(n.id) ?? []) {
                      adx += c.x - n.x; ady += c.y - n.y; acnt++;
                    }
                    if (acnt) {
                      sd = Math.abs(ady) > Math.abs(adx)
                        ? (ady > 0 ? 'down' : 'up')
                        : (adx > 0 ? 'right' : 'left');
                    }
                  }
                  // **연결선이 노드를 떠나는 지점**에 아이콘을 놓는다
                  // (2026-08-05 — 트리·진행트리는 변 한가운데가 아니라
                  //  왼쪽 스파인에서 선이 시작한다. collapseAnchor.ts)
                  // 칩 크기(접힘 +N 은 자릿수만큼 커진다)를 함께 넘겨
                  // 노드 테두리를 파고들지 않게 한다 (CollapseControl 과 같은 식)
                  const cnt = descCount.get(n.id) ?? n._childCount ?? 0;
                  const chipR = !n.collapsed ? 8.5
                    : String(cnt).length >= 3 ? 13
                      : String(cnt).length === 2 ? 10.5 : 8.5;
                  const pos = collapseAnchor(n, eff, sd, chipR, hasUnderline(n));
                  return (
                    <CollapseControl
                      key={`toggle-${n.id}`}
                      t={t}
                      x={pos.x}
                      y={pos.y}
                      nodeId={n.id}
                      collapsed={!!n.collapsed}
                      count={descCount.get(n.id) ?? n._childCount ?? 0}
                      nodeHovered={hoverNodeId === n.id}
                      onToggle={() => toggleCollapse(n.id)}
                    />
                  );
                })}
              {/* 그림만 담은 노드의 **내용 접기** (2026-10-28 사용자 요청) — 들어오는 연결선 끝에서.
                  펼친 상태: 노드나 그 자리에 마우스를 올리면 (−) → 누르면 접는다.
                  접은 상태: 접은 내용 1개 칩 → 마우스를 잠깐 올리거나 누르면 펼친다. */}
              {!isReadOnly() && visibleNodes
                .filter((n) => (n._media || n._mediaFold) && n.parent && isDrawn(n.id))
                .map((n) => {
                  const p = visibleById.get(n.parent as string);
                  if (!p) return null;
                  const end0 = n._tableCell ? { x: n.x - n.w / 2, y: n.y } : pathEnd(treeEdgePath(p, n, layoutType));
                  if (!end0) return null;
                  // 노드 바깥쪽(선이 오는 쪽)으로 조금 비켜 — 칩이 글자 첫 글자를 가리지 않게
                  const vx = end0.x - n.x; const vy = end0.y - n.y; const vl = Math.hypot(vx, vy) || 1;
                  const end = n._tableCell ? end0 : { x: end0.x + (vx / vl) * 11, y: end0.y + (vy / vl) * 11 };
                  return (
                    <ContentFoldControl
                      key={`cfold-${n.id}`}
                      t={t}
                      x={end.x}
                      y={end.y}
                      nodeId={n.id}
                      folded={!!n._mediaFolded}
                      nodeHovered={hoverNodeId === n.id}
                      onSet={(f) => useDocumentStore.getState().setContentFolded(n.id, f)}
                    />
                  );
                })}
            </g>
          )}

          {/* Drag ghost while reparenting */}
          <g pointerEvents="none" aria-hidden="true">{centerGuides.map((g, i) => <line key={i}
            x1={g.axis === 'x' ? g.coordinate : g.from} y1={g.axis === 'y' ? g.coordinate : g.from}
            x2={g.axis === 'x' ? g.coordinate : g.to} y2={g.axis === 'y' ? g.coordinate : g.to}
            stroke={t.primary} strokeWidth={1} vectorEffect="non-scaling-stroke" />)}</g>
          {dragGhost && (
            <g pointerEvents="none">
              <rect
                x={dragGhost.x - dragGhost.w / 2}
                y={dragGhost.y - dragGhost.h / 2}
                width={dragGhost.w}
                height={dragGhost.h}
                rx={10}
                fill={t.primary}
                opacity="0.22"
                stroke={t.primary}
                strokeWidth="1.5"
                strokeDasharray="4 3"
              />
              {/* 다중 선택 드래그 — 함께 옮겨지는 노드 수 배지 (2026-09-08) */}
              {(dragGhost.count ?? 1) > 1 && (
                <g data-testid="multi-drag-badge"
                   transform={`translate(${dragGhost.x + dragGhost.w / 2}, ${dragGhost.y - dragGhost.h / 2})`}>
                  <rect x={-34} y={-11} width={68} height={22} rx={11}
                        fill={t.primary} opacity={0.95} />
                  <text y={4} fontSize={11.5} fontWeight={700} fill="#FFFFFF"
                        textAnchor="middle">
                    {tr('editor.canvas.moveCount', { n: dragGhost.count })}
                  </text>
                </g>
              )}
              {/* 방사형·양쪽: 반대쪽 빈 공간 — 놓으면 좌/우 이동 안내 */}
              {dragGhost.flip && (
                <g data-testid="flip-hint"
                   transform={`translate(${dragGhost.x}, ${dragGhost.y + dragGhost.h / 2 + 18})`}>
                  <rect x={-86} y={-11} width={172} height={22} rx={11}
                        fill={t.primary} opacity={0.95} />
                  <text y={4} fontSize={11.5} fontWeight={700} fill="#FFFFFF"
                        textAnchor="middle">
                    {dragGhost.flip === 'left'
                      ? tr('editor.canvas.flipLeft')
                      : tr('editor.canvas.flipRight')}
                  </text>
                </g>
              )}
            </g>
          )}

          {/* Multi-item chooser popover (link/file/media) — TOP overlay so it's
              never covered by other nodes. (노트는 아래 NoteViewerPopover)
              노드 오른쪽 배치 + 호버 강조 + 첨부 새 탭/다운로드 정책은
              ChooserPopover.tsx / openAttachment.ts 참조. */}
          {!basic && popover && !isNoteKind(popover.kind) && (() => {
            const node = nodes.find((n) => n.id === popover.nodeId);
            if (!node) return null;
            const ind = nodeContentIndicators(node).find((c) => c.kind === popover.kind);
            if (!ind || ind.items.length === 0) return null;
            return (
              <ChooserPopover
                t={t}
                node={node}
                ind={ind}
                onClose={() => setPopover(null)}
              />
            );
          })()}
        </g>
      </svg>

      {/* 노트 뷰어 팝업 — 클릭한 인디케이터의 노트 종류(문단/코드/표/체크)만
          표시 (HTML 오버레이, 내보내기 뷰어와 동일 렌더링). 글자 편집은
          좌측 노트·태그 탭에서 하고, 체크리스트의 ☑/☐만 여기서 바로 토글한다.
          제목 드래그로 이동, 우하단 모서리 드래그로 크기 조절. */}
      {!basic && popover && isNoteKind(popover.kind) && (() => {
        const node = nodes.find((n) => n.id === popover.nodeId);
        if (!node) return null;
        const filtered = notesOfKind(node.notes, popover.kind);
        if (filtered.length === 0) return null;
        return (
          <NoteViewerPopover
            anchorView="canvas"
            key={`${popover.nodeId}:${popover.kind}`}
            t={t}
            nodeId={popover.nodeId}
            title={node.text}
            accent={NOTE_KIND_META[popover.kind].color}
            notes={filtered}
            onClose={() => setPopover(null)}
          />
        );
      })()}

      {nodeMenu && (() => {
        const items = nodeMenuItems(nodeMenu.id);
        return items.length ? <NodeActionMenu t={t} x={nodeMenu.x} y={nodeMenu.y} items={items} onClose={() => setNodeMenu(null)} /> : null;
      })()}

      {/* Presence has its own live camera subscription. Map contents can keep
          the overscanned render snapshot without leaving cursors behind. */}
      <CanvasCursorLayer t={t} collab={editingCollab} W={W} H={H} nodes={nodes}
        CX={CX} CY={CY} basic={basic} homeGuard={homeGuard}
        guardedPanX={panX} guardedPanY={panY} />
    </div>
  );
}

// Collapse / expand affordance shown at a node's children-connector start.
// - collapsed   → persistent "+" expand button (so the hidden subtree is visible)
// - expanded    → nothing by default; hovering the NODE (or this spot) shows
//                 the collapse (−) icon right away — click collapses.
//                 (예전의 "점 → 호버 시 아이콘" 2단계는 클릭까지 두 번
//                 조준해야 해서 제거 — 2026-07. 맵은 여전히 깨끗하다:
//                 호버 전에는 아무것도 그리지 않는다.)
function CollapseControl({
  t, x, y, collapsed, count, nodeHovered, onToggle, nodeId,
}: {
  t: ThemeTokens;
  x: number;
  y: number;
  collapsed: boolean;
  count: number; // 접힘 시 표시할 숨은 노드(전체 자손) 수
  nodeHovered: boolean;
  onToggle: () => void;
  nodeId: string; // 검증용 — 어느 노드의 토글인지 (e2e106 위치 실측)
}) {
  const [h, setH] = useState(false);
  useLang();

  const wrap = (children: ReactNode, title: string) => (
    <g
      data-testid="collapse-toggle"
      data-node-id={nodeId}
      transform={`translate(${x}, ${y})`}
      style={{ cursor: 'pointer' }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => { e.stopPropagation(); onToggle(); }}
      onDoubleClick={(e) => e.stopPropagation()}
      onMouseEnter={() => setH(true)}
      onMouseLeave={() => setH(false)}
    >
      <title>{title}</title>
      {/* larger transparent hit area — 손가락이면 더 넓게 (모바일 웹, 2026-10-05) */}
      <circle r={isCoarseNow() ? 20 : 13} fill="transparent" />
      {children}
    </g>
  );

  if (collapsed) {
    // 숨은 노드 수를 칩 안에 표시 (HTML 뷰어 +N 칩과 동일) —
    // 자릿수에 맞춰 칩 크기 확대
    const label = String(count);
    const r = label.length >= 3 ? 13 : label.length === 2 ? 10.5 : 8.5;
    return wrap(
      <>
        <circle r={r} fill={t.primary} stroke={t.primary} strokeWidth="1.4" />
        {/* 숫자 색은 칩 밝기에 맞춘다 — 다크 테마의 primary(#F59E0B)는 밝은
            주황이라 흰 글자가 묻혔다 (2026-09-21 보고 "다크모드에서 접기
            숫자 시인성이 떨어진다"). 라이트(#D97706)는 그대로 흰 글자. */}
        <text
          y={3.4}
          textAnchor="middle"
          fontSize="9.5"
          fontWeight={700}
          fill={readableTextOn(t.primary)}
        >{label}</text>
      </>,
      tr('editor.canvas.expandHidden', { n: count }),
    );
  }

  // expanded: hidden until the node (or this control) is hovered —
  // 호버 즉시 접기(−) 아이콘을 보여주고 한 번의 클릭으로 접는다
  if (!nodeHovered && !h) return null;

  return wrap(
    <>
      <circle r="8.5" fill={t.surface} stroke={t.primary} strokeWidth="1.4" />
      <line x1={-4} y1={0} x2={4} y2={0} stroke={t.primary} strokeWidth="1.6" strokeLinecap="round" />
    </>,
    tr('editor.canvas.collapse'),
  );
}

/** SVG 경로의 끝점 — 들어오는 연결선이 노드에 닿는 자리 (절대·상대 M L H V C S Q T A) */
export function pathEnd(d: string): { x: number; y: number } | null {
  const cmds = d.match(/[MLHVCSQTAZmlhvcsqtaz][^MLHVCSQTAZmlhvcsqtaz]*/g);
  if (!cmds) return null;
  let x = 0; let y = 0; let sx = 0; let sy = 0;
  for (const c of cmds) {
    const k = c[0]; const rel = k === k.toLowerCase();
    const v = (c.slice(1).match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? []).map(Number);
    const K = k.toUpperCase();
    const step = K === 'M' || K === 'L' || K === 'T' ? 2 : K === 'H' || K === 'V' ? 1 : K === 'C' ? 6 : K === 'S' || K === 'Q' ? 4 : K === 'A' ? 7 : 0;
    if (K === 'Z') { x = sx; y = sy; continue; }
    for (let i = 0; i + step <= v.length; i += step) {
      const g = v.slice(i, i + step);
      if (K === 'H') x = rel ? x + g[0] : g[0];
      else if (K === 'V') y = rel ? y + g[0] : g[0];
      else { const nx = g[step - 2]; const ny = g[step - 1]; x = rel ? x + nx : nx; y = rel ? y + ny : ny; }
      if (K === 'M' && i === 0) { sx = x; sy = y; }
    }
  }
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

// 그림 노드 내용 접기 단추 (2026-10-28). 펼친 상태는 마우스를 올려야 보이고(맵이 깨끗하다),
// 접은 상태는 늘 "1" 칩이 보인다 — 접은 내용이 하나 있다는 뜻. 칩에 잠깐(0.45초) 머물거나 누르면 펼친다.
function ContentFoldControl({
  t, x, y, folded, nodeHovered, onSet, nodeId,
}: {
  t: ThemeTokens; x: number; y: number; folded: boolean; nodeHovered: boolean;
  onSet: (folded: boolean) => void; nodeId: string;
}) {
  const [h, setH] = useState(false);
  const timer = useRef<number | null>(null);
  const clear = () => { if (timer.current !== null) { window.clearTimeout(timer.current); timer.current = null; } };
  useEffect(() => clear, []);
  useLang();
  return (
    <g
      data-testid={folded ? 'content-fold-chip' : 'content-fold-toggle'}
      data-node-id={nodeId}
      transform={`translate(${x}, ${y})`}
      style={{ cursor: 'pointer' }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => { e.stopPropagation(); clear(); onSet(!folded); }}
      onDoubleClick={(e) => e.stopPropagation()}
      onMouseEnter={() => {
        setH(true);
        if (folded) { clear(); timer.current = window.setTimeout(() => { timer.current = null; onSet(false); }, 450); }
      }}
      onMouseLeave={() => { setH(false); clear(); }}
    >
      <title>{folded ? tr('editor.canvas.contentUnfold') : tr('editor.canvas.contentFold')}</title>
      <circle r={isCoarseNow() ? 20 : 13} fill="transparent" />
      {folded ? (
        <>
          <circle r={8.5} fill={t.primary} stroke={t.primary} strokeWidth="1.4" />
          <text y={3.4} textAnchor="middle" fontSize="9.5" fontWeight={700} fill={readableTextOn(t.primary)}>1</text>
        </>
      ) : (h || nodeHovered) ? (
        <>
          <circle r="8.5" fill={t.surface} stroke={t.primary} strokeWidth="1.4" />
          <line x1={-4} y1={0} x2={4} y2={0} stroke={t.primary} strokeWidth="1.6" strokeLinecap="round" />
        </>
      ) : null}
    </g>
  );
}

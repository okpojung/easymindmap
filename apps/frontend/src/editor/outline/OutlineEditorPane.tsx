// OutlineEditorPane — 아웃라인 분할 화면의 왼쪽 페인.
// 좌측 레일의 '아웃라인' 아이콘을 켜면 메인 편집 영역이 좌(이 페인)/우(맵)
// 로 나뉜다. 맵과 실시간 양방향 동기화(같은 documentStore).
//
// 아웃라인에서 가능한 편집 (의도적으로 제한):
//   · 텍스트 수정 — 더블클릭(또는 Enter/F2), Enter 저장 · Esc 취소
//   · 레벨 변경 — Tab 들여쓰기 / Shift+Tab 내어쓰기 (들여쓰기 = 맵 레벨)
//   · 노드 추가/삭제 — 행 호버 시 ＋형제 · ＋자식 · 🗑 버튼 (Delete 키도 동작)
// 노트·하이퍼링크·첨부·태그의 "편집"은 맵(속성 탭)에서만 한다. 대신 행에
// 인디케이터를 표시하고, 클릭하면 맵과 동일하게 동작한다:
//   링크 → 열기(여럿이면 목록) · 노트 → 뷰어 팝업 · 첨부/멀티미디어 → 새 탭

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ThemeTokens } from '@/components/design-tokens/theme';
import type { OutlineNode as OutlineNodeData, MindNode } from '@/editor/__samples__/types';
import { I } from '@/components/icons';
import { useInteractionStore } from '@/stores/interactionStore';
import { useViewportStore } from '@/stores/viewportStore';

// 아웃라인 연속 입력 — "이 노드를 바로 편집 상태로 열어라" 신호.
// Enter로 형제를 추가하면 새 행이 곧바로 입력 모드가 된다 (노트패드처럼).
let editRequestId: string | null = null;
export function requestOutlineEdit(id: string | null) { editRequestId = id; }
import { useDocumentStore, findNodeInMap, findParentId, isCenterRootId } from '@/stores/documentStore';
import { mapCenters } from '@/editor/__samples__/types';
import { expandScope, foldableNodeIds } from '@/utils/expandScope';
import { useEditorUiStore } from '@/stores/editorUiStore';
import {
  nodeContentIndicators,
  isNoteKind,
  notesOfKind,
  NOTE_KIND_META,
  type ContentKind,
  type NoteKind,
} from '@/editor/node-renderer/nodeContent';
import { NoteViewerPopover } from '@/editor/canvas/NoteViewerPopover';
import { toggleMarkRange } from '@/editor/node-renderer/inlineMarks';
import { NodeRichText } from '@/editor/node-renderer/RichTextHtml';
import { CodeBlockDialog, spliceCodeBlock } from '@/editor/node-renderer/CodeBlockDialog';
import { TableDialog, spliceMdTable, replaceMdTable, buildMdTable } from '@/editor/node-renderer/TableDialog';
import { parseMdTable } from '@/editor/node-renderer/mdTable';
import { toggleCheckMarker } from '@/editor/node-renderer/mdCheck';
import { MarkToolbar } from '@/editor/node-renderer/MarkToolbar';
import { extractClipboardImage } from '@/utils/clipboardImage';
import type { LaidOutNode } from '@/layout/types';
import { useImageSrcResolver } from '@/utils/imageSrc';
import { useTr, useLang } from '@/i18n';
import { usePhoneLayout, useCoarse } from '@/hooks/useViewport';
import { primeTouchKeyboard } from '@/editor/canvas/touchKeyboard';
import { isViewerLocked } from '@/stores/documentStore';
import { useCloudStore } from '@/stores/cloudStore';
import { planOutlineDrop, nearestGap, canDragOutlineRow, type OutlineFlatRow, type OutlineDropPlan } from './outlineDrop';
import { outlineDropCopyFor } from './outlineDropCopy';

interface PaneProps {
  t: ThemeTokens;
  outline: OutlineNodeData[];
  // 닫기(✕) 동작 — 분할 보기면 분할 닫기, 전체 아웃라인 모드면 맵 모드로.
  // 없으면 기본으로 분할 닫기(setOutlineSplit(false)).
  onClose?: () => void;
  closeTitle?: string;
}

interface ListPopup {
  nodeId: string;
  title: string;
  items: { label: string; url?: string }[];
}

/** 헤더의 작은 사각 버튼 — 맵 모드 +/− 와 같은 감각으로 (손가락이면 40px) */
function miniBtn(t: ThemeTokens, coarse = false) {
  return {
    width: coarse ? 40 : 22, height: coarse ? 40 : 22, borderRadius: coarse ? 8 : 5, flexShrink: 0,
    border: `1px solid ${t.border}`, background: t.surface, color: t.textMuted,
    cursor: 'pointer', fontSize: 13, fontWeight: 700, lineHeight: 1, padding: 0,
  } as const;
}

export function OutlineEditorPane({ t, outline, onClose, closeTitle }: PaneProps) {
  const tr = useTr();
  const outlineDropCopy = outlineDropCopyFor(useLang());
  // 폰 폭·손가락 (모바일 웹, 2026-10-05) — 머리말 안내는 손가락용으로, 단추는 40px
  const compact = usePhoneLayout();
  const coarse = useCoarse();
  const setOutlineSplit = useEditorUiStore((s) => s.setOutlineSplit);
  const handleClose = onClose ?? (() => setOutlineSplit(false));
  // 맵 모드의 모두 접기/펼치기와 **같은 스토어 액션**을 쓴다 (2026-08-06)
  const expandAll = useDocumentStore((s) => s.expandAll);
  const collapseAll = useDocumentStore((s) => s.collapseAll);
  // 선택이 있으면 **그 노드의 하위만** — 맵 툴바와 같은 판정을 쓴다
  // (2026-09-21 사용자 결정, `utils/expandScope.ts`). 같은 기호가 두 화면에
  // 있으므로 판정을 나눠 두면 언젠가 한쪽만 고쳐진다 (§5-1-6).
  const expandSubtree = useDocumentStore((s) => s.expandSubtree);
  const collapseSubtree = useDocumentStore((s) => s.collapseSubtree);
  const map = useDocumentStore((s) => s.map);
  const outlineFold = useMemo(() => {
    const centers = mapCenters(map);
    return { rootIds: centers.map((c) => c.root.id), ids: foldableNodeIds(centers, map.canvasMode === 'freeform') };
  }, [map]);
  const outlineSelectedId = useInteractionStore((s) => s.selectedId);
  const outlineMultiIds = useInteractionStore((s) => s.multiSelectedIds);
  const outlineScope = expandScope(outlineSelectedId, outlineMultiIds, outlineFold.rootIds, outlineFold.ids);
  const [notePopup, setNotePopup] = useState<{ nodeId: string; kind: NoteKind } | null>(null);
  const [listPopup, setListPopup] = useState<ListPopup | null>(null);

  const noteNode = notePopup ? (findNodeInMap(map, notePopup.nodeId) as MindNode | null) : null;
  // 행에 넘기는 함수는 한 번만 만든다 — 행(memo)이 다시 그려지지 않게
  const openNote = useCallback((nodeId: string, kind: NoteKind) => { setListPopup(null); setNotePopup({ nodeId, kind }); }, []);
  const openList = useCallback((p: ListPopup) => { setNotePopup(null); setListPopup(p); }, []);
  const noteBlocks = notePopup && noteNode ? notesOfKind(noteNode.notes, notePopup.kind) : [];

  // ── 보이는 행만 그린다 (2026-11-05 성능 — 5,750 노드 맵에서 분할 보기를 열 때 모든 행을 만들어
  //    수 초씩 멈췄다). 트리를 펼친 순서대로 한 줄 목록으로 펴고, 스크롤 위치 근처의 행만 만든다.
  //    행 높이는 처음엔 어림값, 한 번 그린 뒤에는 잰 값을 쓴다.
  // 아웃라인 ▸/▾ 는 아웃라인 안에서만 접는다(맵은 그대로 — 예전과 같다). 맵 쪽에서 접힘이 바뀌면
  // 그 노드의 아웃라인 펼침도 맵을 따른다(base 가 달라지면 무시).
  const [localExp, setLocalExp] = useState<Map<string, { v: boolean; base: boolean }>>(() => new Map());
  const toggleExpand = useCallback((n: OutlineNodeData) => setLocalExp((m) => {
    const base = n.expanded !== false;
    const o = m.get(n.id);
    const cur = o && o.base === base ? o.v : base;
    const next = new Map(m);
    next.set(n.id, { v: !cur, base });
    return next;
  }), []);
  const flat = useMemo(() => {
    const out: { node: OutlineNodeData; expanded: boolean }[] = [];
    const walk = (n: OutlineNodeData) => {
      const base = n.expanded !== false;
      const o = localExp.get(n.id);
      const e = o && o.base === base ? o.v : base;
      out.push({ node: n, expanded: e });
      if (e && n.children) for (const c of n.children) walk(c);
    };
    for (const n of outline) walk(n);
    return out;
  }, [outline, localExp]);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewH, setViewH] = useState(800);
  const heightsRef = useRef(new Map<string, number>());
  const [heightVer, setHeightVer] = useState(0);
  const estH = coarse ? 40 : 30;
  const TOP_PAD = 8;
  const layout = useMemo(() => {
    const tops = new Float64Array(flat.length + 1);
    let y = TOP_PAD;
    for (let i = 0; i < flat.length; i++) {
      tops[i] = y;
      y += heightsRef.current.get(flat[i].node.id) ?? estH;
    }
    tops[flat.length] = y;
    return { tops, total: y + 16 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flat, heightVer, estH]);
  // 행 높이 재기 — 행 하나가 여러 줄·사진·표면 높이가 바뀐다
  const bumpRef = useRef<number | null>(null);
  const roRef = useRef<ResizeObserver | null>(null);
  if (!roRef.current && typeof ResizeObserver !== 'undefined') {
    roRef.current = new ResizeObserver((entries) => {
      let changed = false;
      for (const en of entries) {
        const el = en.target as HTMLElement;
        const id = el.dataset.vrow;
        if (!id) continue;
        const h = Math.round(el.offsetHeight);
        if (h > 0 && heightsRef.current.get(id) !== h) { heightsRef.current.set(id, h); changed = true; }
      }
      if (changed && bumpRef.current === null) {
        bumpRef.current = requestAnimationFrame(() => { bumpRef.current = null; setHeightVer((v) => v + 1); });
      }
    });
  }
  useEffect(() => () => {
    roRef.current?.disconnect();
    if (bumpRef.current !== null) cancelAnimationFrame(bumpRef.current);
  }, []);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    setViewH(el.clientHeight);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setViewH(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const indexOf = (top: number): number => {
    const { tops } = layout;
    let lo = 0, hi = flat.length - 1, ans = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (tops[mid] <= top) { ans = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return ans;
  };
  const OVERSCAN = 600;
  const first = flat.length ? indexOf(Math.max(0, scrollTop - OVERSCAN)) : 0;
  const last = flat.length ? indexOf(scrollTop + viewH + OVERSCAN) : -1;
  // 고른 행은 화면 밖이어도 그대로 둔다 — 고치는 중인 글·키보드 초점이 사라지지 않게
  const pinIdx = useMemo(
    () => (outlineSelectedId ? flat.findIndex((r) => r.node.id === outlineSelectedId) : -1),
    [flat, outlineSelectedId],
  );
  const shown: number[] = [];
  for (let i = first; i <= last; i++) shown.push(i);
  if (pinIdx >= 0 && (pinIdx < first || pinIdx > last)) shown.push(pinIdx);
  // 행으로 스크롤 — 만들어지지 않은 행도 자리를 계산해 찾아간다 (맵에서 고르면 그 행을 보여 준다)
  const flatRef = useRef(flat); flatRef.current = flat;
  const layoutRef = useRef(layout); layoutRef.current = layout;
  const scrollToId = useCallback((id: string, block: 'nearest' | 'center', smooth: boolean) => {
    const el = scrollRef.current;
    if (!el) return;
    const i = flatRef.current.findIndex((r) => r.node.id === id);
    if (i < 0) return;
    const { tops } = layoutRef.current;
    const top = tops[i];
    const h = tops[i + 1] - top;
    let target: number;
    if (block === 'center') target = top - (el.clientHeight - h) / 2;
    else if (top < el.scrollTop) target = top - TOP_PAD;
    else if (top + h > el.scrollTop + el.clientHeight) target = top + h - el.clientHeight + TOP_PAD;
    else return;
    el.scrollTo({ top: Math.max(0, target), behavior: smooth ? 'smooth' : 'auto' });
  }, []);

  // ── 행 사이 드롭 이동 (손잡이 ⠿ 로만 시작 — 글자 선택·스크롤과 섞이지 않는다) ──
  // 규칙: 놓은 틈 바로 위 행이 언제나 새 부모 (outlineDrop.ts). 가로 위치는 쓰지 않는다.
  const readOnlyInfo = useCloudStore((s) => s.readOnlyInfo);
  const dragBlocked = () => isViewerLocked() || !!useCloudStore.getState().readOnlyInfo;
  const [drag, setDrag] = useState<{ id: string; gap: number; plan: OutlineDropPlan } | null>(null);
  const [dropMsg, setDropMsg] = useState<string | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => () => dragCleanupRef.current?.(), []);
  const flatRowsRef = useRef<OutlineFlatRow[]>([]);
  flatRowsRef.current = flat.map((r) => ({
    id: r.node.id, depth: r.node.depth, expanded: r.expanded,
    childIds: (r.node.children ?? []).map((ch) => ch.id),
  }));
  const startRowDrag = useCallback((e: React.PointerEvent, id: string) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (dragBlocked() || !canDragOutlineRow(flatRowsRef.current, id)) return;
    const scroller = scrollRef.current;
    if (!scroller) return;
    e.preventDefault();
    e.stopPropagation();
    dragCleanupRef.current?.();
    const startEpoch = useDocumentStore.getState().docEpoch;
    const sx = e.clientX, sy = e.clientY, pid = e.pointerId;
    const threshold = e.pointerType === 'touch' ? 8 : 5;
    const prevSel = document.body.style.userSelect, prevCur = document.body.style.cursor;
    let active = false, lastY = sy, lastGap = -1, timer: number | null = null;
    const env = () => ({ locked: dragBlocked(), startEpoch, currentEpoch: useDocumentStore.getState().docEpoch });
    const plan = (): { gap: number; plan: OutlineDropPlan } => {
      const rect = scroller.getBoundingClientRect();
      const rows = flatRowsRef.current;
      const gap = nearestGap(layoutRef.current.tops, rows.length, lastY - rect.top + scroller.scrollTop);
      return { gap, plan: planOutlineDrop(rows, id, gap, env()) };
    };
    const refresh = () => {
      const p = plan();
      if (p.gap !== lastGap || !p.plan.ok) { lastGap = p.gap; setDrag({ id, ...p }); }
    };
    const stop = () => {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onCancel, true);
      window.removeEventListener('keydown', onKey, true);
      if (timer !== null) window.clearInterval(timer);
      document.body.style.userSelect = prevSel; document.body.style.cursor = prevCur;
      dragCleanupRef.current = null;
      setDrag(null);
    };
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pid) return;
      lastY = ev.clientY;
      if (!active) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < threshold) return;
        if (dragBlocked()) { stop(); return; }
        active = true;
        document.body.style.userSelect = 'none'; document.body.style.cursor = 'grabbing';
        // 가장자리에서 자동 스크롤
        timer = window.setInterval(() => {
          const r = scroller.getBoundingClientRect();
          if (lastY < r.top + 28) scroller.scrollTop -= 12;
          else if (lastY > r.bottom - 28) scroller.scrollTop += 12;
          refresh();
        }, 32);
      }
      ev.preventDefault();
      if (dragBlocked()) { stop(); return; }
      refresh();
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pid) return;
      if (active) lastY = ev.clientY;
      const p = active ? plan() : null; // 놓는 순간 다시 판정 (잠금·문서 바뀜 포함)
      stop();
      if (!p || !p.plan.ok || !p.plan.parentId) return;
      const st = useDocumentStore.getState();
      if (dragBlocked() || st.docEpoch !== startEpoch || !findNodeInMap(st.map, id) || !findNodeInMap(st.map, p.plan.parentId)) return;
      const ok = p.plan.beforeId
        ? st.moveNodeRelative(id, p.plan.beforeId, 'before')
        : st.moveNodeRelative(id, p.plan.parentId, 'child');
      if (!ok) { setDropMsg(outlineDropCopy.failed); window.setTimeout(() => setDropMsg(null), 2500); return; }
      // 접힌 새 부모는 아웃라인에서 펼쳐 옮긴 행이 보이게 한다
      const parentRow = flatRef.current.find((r) => r.node.id === p.plan.parentId);
      if (parentRow && !parentRow.expanded) toggleExpand(parentRow.node);
      useInteractionStore.getState().setSelectedId(id);
    };
    const onCancel = (ev: PointerEvent) => { if (ev.pointerId === pid) stop(); };
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { ev.preventDefault(); stop(); } };
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onCancel, true);
    window.addEventListener('keydown', onKey, true);
    dragCleanupRef.current = stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toggleExpand]);
  const dragEnabled = !readOnlyInfo && !isViewerLocked();
  const dragParentRow = drag?.plan.ok && drag.plan.parentId ? flat.findIndex((r) => r.node.id === drag.plan.parentId) : -1;

  return (
    <div style={{
      height: '100%', display: 'flex', flexDirection: 'column',
      background: t.surface, position: 'relative', minWidth: 0,
    }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 8,
        padding: compact ? '4px 8px 4px 12px' : '9px 14px', borderBottom: `1px solid ${t.divider}`,
        background: t.surfaceAlt, flexShrink: 0,
      }}>
        <div style={{ fontSize: compact ? 13 : 12, fontWeight: 700, color: t.text }}>{tr('editor.outline.title')}</div>
        <div style={{ fontSize: 9.5, color: t.textSubtle, flex: 1, minWidth: 0 }}>
          {/* 폰 폭은 자리가 없어 숨긴다(톡 규칙은 맵 메뉴의 안내와 같다), 손가락이면 톡 안내 */}
          {compact ? null : coarse ? tr('editor.outline.touchHint') : tr('editor.outline.hint')}
        </div>
        {/* **모두 펼치기 / 모두 접기** (2026-08-06 요청) — 맵 모드의 +/−
            와 같은 동작·같은 기호다. 아웃라인은 맵의 `collapsed` 를 그대로
            보고 그리므로, 여기서 누르면 맵 쪽도 함께 접힌다(한 문서다). */}
        <button
          data-testid="outline-expand-all"
          onClick={() => {
            if (outlineScope === 'all') expandAll(); else expandSubtree(outlineScope);
          }}
          title={outlineScope === 'all'
            ? tr('editor.fold.expandAll')
            : tr('editor.fold.expandSubtree')}
          style={miniBtn(t, coarse)}
        >＋</button>
        <button
          data-testid="outline-collapse-all"
          onClick={() => {
            if (outlineScope === 'all') collapseAll(); else collapseSubtree(outlineScope);
          }}
          title={outlineScope === 'all'
            ? tr('editor.fold.collapseAll')
            : tr('editor.fold.collapseSubtree')}
          style={miniBtn(t, coarse)}
        >−</button>
        <button onClick={handleClose} title={closeTitle ?? tr('editor.outline.close')}
          aria-label={closeTitle ?? tr('editor.outline.close')}
          style={{
            border: 'none', background: 'none', color: t.textMuted,
            cursor: 'pointer', fontSize: coarse ? 16 : 13, lineHeight: 1, padding: 2,
            ...(coarse ? { width: 40, height: 40, flexShrink: 0 } : {}),
          }}>✕</button>
      </div>

      <OutlineScrollSync scrollToId={scrollToId} />
      <div ref={scrollRef} data-testid="outline-scroll"
        onScroll={(e) => setScrollTop((e.currentTarget as HTMLDivElement).scrollTop)}
        style={{ flex: 1, overflow: 'auto', minHeight: 0, padding: '0 6px', position: 'relative' }}>
        <div style={{ position: 'relative', height: layout.total }}>
          {shown.map((i) => {
            const r = flat[i];
            return (
              <VRow key={r.node.id} id={r.node.id} top={layout.tops[i]} ro={roRef.current}>
                <PaneRow t={t} node={r.node} expanded={r.expanded} onToggle={toggleExpand}
                  onOpenNote={openNote} onOpenList={openList}
                  onDragStart={dragEnabled ? startRowDrag : null} dragging={drag?.id === r.node.id} />
              </VRow>
            );
          })}
          {drag && drag.gap > 0 && drag.gap <= flat.length && (() => {
            const ok = drag.plan.ok && dragParentRow >= 0;
            const ri = drag.gap - 1;
            const lineTop = layout.tops[drag.gap];
            const left = 8 + (flat[ri].node.depth + 1) * (compact ? 12 : 16);
            return (
              <>
                {ok && (
                  <div data-testid="outline-drop-parent" style={{
                    position: 'absolute', left: 0, right: 0, top: layout.tops[dragParentRow],
                    height: layout.tops[dragParentRow + 1] - layout.tops[dragParentRow],
                    border: `1.5px dashed ${t.primary}`, borderRadius: 6, pointerEvents: 'none', zIndex: 4,
                  }} />
                )}
                <div data-testid="outline-drop-line" data-valid={ok ? '1' : '0'} style={{
                  position: 'absolute', left, right: 4, top: lineTop - 1, height: 3, borderRadius: 2,
                  background: ok ? t.primary : 'transparent',
                  borderTop: ok ? 'none' : `2px dashed ${t.borderStrong}`,
                  pointerEvents: 'none', zIndex: 5,
                }} />
                {ok && (
                  <div style={{
                    position: 'absolute', right: 8, top: lineTop + 3, zIndex: 6, pointerEvents: 'none',
                    maxWidth: '70%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    fontSize: 10.5, padding: '1px 6px', borderRadius: 4, background: t.primary, color: t.surface,
                  }}>{outlineDropCopy.target(flat[dragParentRow].node.text)}</div>
                )}
              </>
            );
          })()}
        </div>
      </div>
      {dropMsg && (
        <div role="status" style={{
          position: 'absolute', left: 12, right: 12, bottom: 10, zIndex: 31, fontSize: 11.5, padding: '6px 10px',
          borderRadius: 6, background: t.surfaceAlt, border: `1px solid ${t.border}`, color: t.text,
        }}>{dropMsg}</div>
      )}

      {/* 노트 뷰어 팝업 — 맵의 인디케이터 클릭과 동일한 창 (이동·크기 조절) */}
      {notePopup && noteNode && noteBlocks.length > 0 && (
        <NoteViewerPopover
            anchorView="outline"
          key={`${notePopup.nodeId}:${notePopup.kind}`}
          t={t}
          title={noteNode.text}
          nodeId={notePopup.nodeId}
          accent={NOTE_KIND_META[notePopup.kind].color}
          notes={noteBlocks}
          onClose={() => setNotePopup(null)}
        />
      )}

      {/* 링크/첨부 목록 팝업 — 항목 클릭 시 새 탭으로 연다 */}
      {listPopup && (
        <div style={{
          position: 'absolute', right: 14, top: 60, width: 260, maxWidth: 'calc(100% - 28px)', zIndex: 30,
          background: t.surface, border: `1px solid ${t.border}`, borderRadius: 10,
          boxShadow: '0 8px 24px rgba(80, 60, 20, 0.18)', padding: '10px 12px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: 6 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: t.text, flex: 1 }}>
              {listPopup.title}
            </div>
            <button onClick={() => setListPopup(null)}
              style={{ border: 'none', background: 'none', color: t.textMuted, cursor: 'pointer' }}>✕</button>
          </div>
          {listPopup.items.map((it, i) => (
            <div key={i}
              onClick={() => it.url && window.open(it.url, '_blank', 'noopener')}
              style={{
                fontSize: 11.5, padding: coarse ? '11px 6px' : '5px 6px', borderRadius: 5,
                cursor: it.url ? 'pointer' : 'default',
                color: it.url ? t.primary : t.textMuted,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}>
              {it.label}{it.url ? ' ↗' : tr('editor.outline.noFile')}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// 맵에서 노드를 선택하면 아웃라인의 해당 행이 보이도록 자동 스크롤 —
// 아웃라인이 다른 구간을 보고 있어도 선택 노드를 바로 찾을 수 있다
// (아웃라인 안에서의 선택은 이미 보이는 행이라 스크롤이 일어나지 않는다)
function OutlineScrollSync({ scrollToId }: {
  scrollToId: (id: string, block: 'nearest' | 'center', smooth: boolean) => void;
}) {
  const selectedId = useInteractionStore((s) => s.selectedId);
  useEffect(() => {
    if (!selectedId) return;
    scrollToId(selectedId, 'nearest', true);
  }, [selectedId, scrollToId]);

  // 아웃라인을 "여는 순간" 1회 — 맵에서 보던 위치로 이어서 보여준다
  // (2026-07 사용성): 열기 액션(editorUiStore)이 캡처해 둔 노드
  // (선택 노드, 없으면 맵 화면 중앙에 가장 가까운 노드)의 행을
  // 화면 가운데로 스크롤한다. 큰 맵을 확대해 보다가 아웃라인으로
  // 전환해도 문서 처음부터 다시 찾아 내려갈 필요가 없다.
  useEffect(() => {
    const id = useEditorUiStore.getState().outlineFocusId;
    if (!id) return;
    const tmr = window.setTimeout(() => {
      scrollToId(id, 'center', false);
    }, 60); // 행 렌더가 끝난 뒤
    return () => window.clearTimeout(tmr);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

/** 보이는 행 하나의 자리 — 제 높이를 재어 목록에 알린다 */
function VRow({ id, top, ro, children }: {
  id: string; top: number; ro: ResizeObserver | null; children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !ro) return;
    ro.observe(el);
    return () => ro.unobserve(el);
  }, [ro]);
  return (
    <div ref={ref} data-vrow={id} style={{ position: 'absolute', left: 0, right: 0, top }}>
      {children}
    </div>
  );
}

// 행은 memo — 바뀐 노드(같은 객체가 아닌 행)·선택이 바뀐 행만 다시 그린다 (2026-11-05 성능)
const PaneRow = memo(PaneRowImpl);
function PaneRowImpl({ t, node, expanded, onToggle, onOpenNote, onOpenList, onDragStart, dragging }: {
  t: ThemeTokens;
  node: OutlineNodeData;
  expanded: boolean;
  onToggle: (n: OutlineNodeData) => void;
  onOpenNote: (nodeId: string, kind: NoteKind) => void;
  onOpenList: (p: ListPopup) => void;
  onDragStart?: ((e: React.PointerEvent, id: string) => void) | null;
  dragging?: boolean;
}) {
  const tr = useTr();
  const outlineDropCopy = outlineDropCopyFor(useLang());
  const readOnly = useCloudStore((s) => !!s.readOnlyInfo);
  const editingBlocked = () => readOnly || isViewerLocked();
  const [hover, setHover] = useState(false);
  // 우리 저장소 사진은 그릴 때 토큰을 붙여야 한다 (B16 ② 슬라이스 2)
  const resolveImgSrc = useImageSrcResolver();
  const hasChildren = !!node.children && node.children.length > 0;

  const setSelectedId = useInteractionStore((s) => s.setSelectedId);
  const setSearchHitId = useInteractionStore((s) => s.setSearchHitId);
  // 맵 전체를 구독하지 않는다 — 5,000 노드 맵에서 행마다 맵 전체를 뒤지면(O(N²)) 몇 초씩 멈췄다.
  // 필요한 순간에만 스토어에서 읽는다.
  const selected = useInteractionStore((s) => s.selectedId === node.id);
  const updateNodeText = useDocumentStore((s) => s.updateNodeText);
  const moveNodeRelative = useDocumentStore((s) => s.moveNodeRelative);
  const addChildNode = useDocumentStore((s) => s.addChildNode);
  const addSiblingNode = useDocumentStore((s) => s.addSiblingNode);
  const deleteNode = useDocumentStore((s) => s.deleteNode);
  const setNodeImage = useDocumentStore((s) => s.setNodeImage);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(node.text);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  // 손가락 (모바일 웹, 2026-10-05) — 호버가 없으니 고른 행의 단추를 늘 보이고,
  // 고른 행을 다시 톡 = 입력 (데스크톱 더블클릭)
  const coarse = useCoarse();
  const compactRow = usePhoneLayout();
  const tapEditRef = useRef(false);

  useEffect(() => {
    if (editing) window.setTimeout(() => { inputRef.current?.focus(); inputRef.current?.select(); }, 0);
  }, [editing]);

  // Enter로 방금 만든 행이면 곧바로 입력 모드로 (노트패드식 연속 입력)
  useEffect(() => {
    if (editRequestId === node.id) {
      editRequestId = null;
      if (editingBlocked()) return;
      setDraft(node.text);
      setEditing(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.id]);

  // 인디케이터 — 맵과 동일한 규칙 (nodeContentIndicators)
  const rawNode = (node.raw ?? null) as MindNode | null; // 행 데이터가 원본 노드를 갖고 온다
  const indicators = rawNode ? nodeContentIndicators(rawNode as unknown as LaidOutNode) : [];

  const startEdit = () => {
    if (editingBlocked()) return;
    setDraft(node.text);
    setEditing(true);
    setSelectedId(node.id);
  };

  const commitEdit = () => {
    if (editingBlocked()) { setEditing(false); return; }
    const v = draft.trim();
    if (v && v !== node.text) updateNodeText(node.id, v);
    setEditing(false);
  };

  // 선택 구간에 인라인 마커 토글 (맵 편집창과 동일 — 툴바/Ctrl+B·I·U).
  // 이미 그 마커가 적용돼 있으면 해제한다.
  const [codeDlgCursor, setCodeDlgCursor] = useState<number | null>(null);
  // blur 핸들러가 최신 팝업 상태를 보게 하는 미러 (맵 편집창과 동일 경합 방지)
  const codeDlgRef = useRef<boolean>(false);
  useEffect(() => { codeDlgRef.current = codeDlgCursor !== null; }, [codeDlgCursor]);
  // 표 팝업 편집기 — ⊞ 버튼 (맵 편집창과 동일, 2026-09-17)
  const [tableDlg, setTableDlg] = useState<
    { mode: 'insert'; cursor: number; rows: number; cols: number } | { mode: 'edit' } | null
  >(null);
  useEffect(() => { if (readOnly) { setEditing(false); setCodeDlgCursor(null); setTableDlg(null); } }, [readOnly]);
  const tableDlgRef = useRef<boolean>(false);
  useEffect(() => { tableDlgRef.current = tableDlg !== null; }, [tableDlg]);
  const wrapSelection = (mark: string, size?: { rows: number; cols: number }) => {
    const ta = inputRef.current;
    if (!ta) return;
    const s0 = ta.selectionStart ?? 0;
    const e0 = ta.selectionEnd ?? s0;
    // '코드블록' 버튼 — 팝업 편집기에서 언어·코드를 입력받아 삽입
    if (mark === '```') {
      setCodeDlgCursor(e0);
      return;
    }
    // '표' 버튼 — 격자 크기의 빈 표 삽입, 이미 있으면 그 표 수정 (맵 편집창과 동일)
    if (mark === 'table') {
      if (parseMdTable(draft)) setTableDlg({ mode: 'edit' });
      else setTableDlg({ mode: 'insert', cursor: e0, rows: size?.rows ?? 2, cols: size?.cols ?? 2 });
      return;
    }
    // '체크박스' 버튼 — 커서 줄에 '- [ ] ' 마커 토글 (맵 편집창과 동일)
    if (mark === 'check') {
      const rc = toggleCheckMarker(draft, e0);
      setDraft(rc.next);
      window.setTimeout(() => {
        ta.focus();
        ta.setSelectionRange(rc.selStart, rc.selStart);
      }, 0);
      return;
    }
    const r = toggleMarkRange(draft, s0, e0, mark);
    setDraft(r.next);
    window.setTimeout(() => {
      ta.focus();
      ta.setSelectionRange(r.selStart, r.selEnd);
    }, 0);
  };

  const siblingsOf = (): MindNode[] => {
    const map = useDocumentStore.getState().map;
    const parentId = findParentId(map, node.id);
    if (!parentId) return [];
    // 부모가 중심주제 루트면 그 중심의 가지들 (둘째 이후의 중심도, 2026-09-16)
    if (isCenterRootId(map, parentId)) {
      return (mapCenters(map).find((c) => c.root.id === parentId)?.branches ?? []) as MindNode[];
    }
    const parent = findNodeInMap(map, parentId) as MindNode | null;
    return parent?.children ?? [];
  };

  const isCenter = node.depth === 0; // 어느 중심주제의 루트든 (아웃라인 최상위 행)
  const indent = () => {
    if (editingBlocked()) return;
    if (isCenter) return;
    const sibs = siblingsOf();
    const idx = sibs.findIndex((s) => s.id === node.id);
    if (idx <= 0) return;
    moveNodeRelative(node.id, sibs[idx - 1].id, 'child');
    setSelectedId(node.id);
  };

  const outdent = () => {
    if (editingBlocked()) return;
    if (isCenter || node.depth <= 1) return;
    const map = useDocumentStore.getState().map;
    const parentId = findParentId(map, node.id);
    if (!parentId || isCenterRootId(map, parentId)) return;
    moveNodeRelative(node.id, parentId, 'after');
    setSelectedId(node.id);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (editingBlocked() && ['Enter', 'F2', 'Tab', 'Delete', 'Backspace'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); return; }
    if (e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      if (editing) commitEdit();
      if (e.shiftKey) outdent();
      else indent();
      return;
    }
    if (!editing && (e.key === 'Enter' || e.key === 'F2')) {
      e.preventDefault();
      e.stopPropagation();
      startEdit();
      return;
    }
    if (!editing && (e.key === 'Delete' || e.key === 'Backspace')) {
      if (node.id === 'root') return; // 첫 중심은 못 지운다 (둘째 이후는 중심째 지운다)
      e.preventDefault();
      e.stopPropagation();
      deleteNode(node.id);
    }
  };

  const indicatorClick = (kind: ContentKind) => {
    if (!rawNode) return;
    setSelectedId(node.id);
    if (isNoteKind(kind)) {
      onOpenNote(node.id, kind);
      return;
    }
    const ind = indicators.find((c) => c.kind === kind);
    if (!ind) return;
    if (ind.items.length === 1 && ind.items[0].url) {
      window.open(ind.items[0].url, '_blank', 'noopener'); // 새 탭에서 열기
      return;
    }
    onOpenList({ nodeId: node.id, title: ind.title, items: ind.items });
  };

  const btn = (label: string, title: string, onClick: () => void) => (
    <button
      disabled={readOnly || isViewerLocked()}
      onClick={(e) => { e.stopPropagation(); if (!editingBlocked()) onClick(); }}
      title={title}
      tabIndex={-1}
      style={{
        border: `1px solid ${t.border}`, background: t.surface, color: t.textMuted,
        borderRadius: coarse ? 8 : 4, fontSize: coarse ? 12 : 10, padding: coarse ? '0 8px' : '1px 5px', cursor: 'pointer',
        lineHeight: 1.4, flexShrink: 0,
        ...(coarse ? { minWidth: 40, height: 40, margin: '-8px 0' } : {}),
      }}>{label}</button>
  );

  return (
    <div>
      <div
        data-outline-id={node.id}
        tabIndex={0}
        onPointerDown={(e) => { tapEditRef.current = e.pointerType === 'touch' && !!selected && !editing; }}
        onClick={() => {
          if (tapEditRef.current) {
            tapEditRef.current = false;
            primeTouchKeyboard(); // 톡 처리 안에서 — iOS 키보드
            startEdit();
            return;
          }
          setSelectedId(node.id);
          // 맵에서도 검색 선택처럼 노란 채움 + 붉은 테두리로 또렷하게
          // 강조한다 (다크 모드도 같은 고정색). 아웃라인만 선택하면
          // 맵에서 어느 노드인지 시인성이 떨어지던 문제 해소.
          setSearchHitId(node.id);
          // 그리고 해당 노드를 화면 중앙에 보여준다 — 배율은 그대로
          // 유지(검색 이동과 달리 100% 강제 없음). 맵 쪽에서 접힌
          // 조상 아래에 있으면 펼쳐서 보이게 한다.
          useDocumentStore.getState().expandAncestors(node.id);
          useViewportStore.getState()
            .requestCenterNode(node.id, useViewportStore.getState().zoom);
        }}
        onDoubleClick={(e) => { e.stopPropagation(); startEdit(); }}
        onKeyDown={handleKeyDown}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        style={{
          display: 'flex', alignItems: 'flex-start', gap: 4,
          padding: coarse ? '9px 6px' : '5px 6px',
          // 폰 폭은 들여쓰기를 줄인다 — 깊은 단계에서 글자 칸이 남도록
          paddingLeft: 8 + node.depth * (compactRow ? 12 : 16),
          borderRadius: 6,
          background: selected ? t.primarySoft : 'transparent',
          color: selected ? t.primary : t.text,
          fontSize: 13,
          fontWeight: node.depth === 0 ? 600 : selected ? 600 : 400,
          cursor: 'pointer', position: 'relative', marginBottom: 1, outline: 'none',
          opacity: dragging ? 0.45 : 1,
        }}
      >
        {onDragStart && node.depth > 0 && !editing && (
          // 끌기 손잡이 — 글 입력칸 밖. 이 요소에서만 touch-action 을 막아 스크롤·글 편집은 그대로다.
          <span
            data-testid="outline-drag-handle"
            role="button"
            aria-label={outlineDropCopy.handle}
            title={outlineDropCopy.handle}
            onPointerDown={(e) => onDragStart(e, node.id)}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            style={{
              position: 'absolute', left: 8 + (node.depth - 1) * (compactRow ? 12 : 16), top: coarse ? 9 : 5,
              width: compactRow ? 12 : 16, height: coarse ? 28 : 16, display: 'flex', alignItems: 'center',
              justifyContent: 'center', fontSize: 11, lineHeight: 1, color: t.textSubtle, cursor: 'grab',
              touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none',
              opacity: hover || selected || coarse || dragging ? 0.9 : 0,
            }}
          >⠿</span>
        )}
        <button
          onClick={(e) => { e.stopPropagation(); onToggle(node); }}
          tabIndex={-1}
          style={{
            width: coarse ? 28 : 16, height: coarse ? 28 : 16, margin: coarse ? '-6px 0' : undefined,
            background: 'none', border: 'none', flexShrink: 0,
            color: t.textMuted, cursor: 'pointer', display: 'flex',
            alignItems: 'center', justifyContent: 'center',
            visibility: hasChildren ? 'visible' : 'hidden', padding: 0,
          }}
        >
          {expanded
            ? <I.ChevronDown size={12} strokeWidth={2} />
            : <I.ChevronRight size={12} strokeWidth={2} />}
        </button>

        <span style={{
          width: 7, height: 7, borderRadius: '50%',
          background: node.depth === 0 || selected ? t.primary : t.borderStrong,
          flexShrink: 0,
          border: node.depth === 0 ? `2px solid ${t.primary}` : 'none',
        }} />

        {editing ? (
          <div style={{ flex: 1, minWidth: 0, position: 'relative' }}>
            {/* 부분 강조 툴바 (공용 MarkToolbar) — 맵 편집창과 동일 (B/I/S/U/H).
                떠 있는(absolute) 위치는 첫 행(루트)에서 페인 스크롤 영역에
                잘려 눌리지 않으므로, 입력창 위에 일반 흐름으로 놓는다. */}
            <MarkToolbar
              t={t}
              onApply={wrapSelection}
              // 손가락(40px 단추)이면 좁은 행에서 줄을 바꿔 행 안에 머문다
              style={{ display: 'inline-flex', marginBottom: 4, ...(coarse ? { flexWrap: 'wrap' as const, maxWidth: '100%', boxSizing: 'border-box' as const } : {}) }}
            />
            {codeDlgCursor !== null && (
              // 코드 블록 팝업 편집기 — { } 버튼 (맵 편집창과 동일)
              <CodeBlockDialog
                t={t}
                onCancel={() => {
                  setCodeDlgCursor(null);
                  window.setTimeout(() => inputRef.current?.focus(), 0);
                }}
                onSave={(lang, code) => {
                  setDraft(spliceCodeBlock(draft, codeDlgCursor, lang, code));
                  setCodeDlgCursor(null);
                  window.setTimeout(() => inputRef.current?.focus(), 0);
                }}
              />
            )}
            {tableDlg && (() => {
              // 표 팝업 편집기 — ⊞ 버튼 (맵 편집창과 동일)
              const parsed = tableDlg.mode === 'edit' ? parseMdTable(draft) : null;
              return (
                <TableDialog
                  t={t}
                  initialMd={parsed ? buildMdTable(parsed.headers, parsed.rows, parsed.aligns) : undefined}
                  initialSize={tableDlg.mode === 'insert' ? { rows: tableDlg.rows, cols: tableDlg.cols } : undefined}
                  onCancel={() => {
                    setTableDlg(null);
                    window.setTimeout(() => inputRef.current?.focus(), 0);
                  }}
                  onSave={(md) => {
                    setDraft(tableDlg.mode === 'insert' ? spliceMdTable(draft, tableDlg.cursor, md) : replaceMdTable(draft, md));
                    setTableDlg(null);
                    window.setTimeout(() => inputRef.current?.focus(), 0);
                  }}
                />
              );
            })()}
          <textarea
            ref={inputRef}
            value={draft}
            rows={Math.min(12, Math.max(2, draft.split('\n').length))}
            onChange={(e) => setDraft(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => {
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
            onPaste={(e) => {
              // 아웃라인 편집 중에도 사진 붙여넣기 — 기사를 붙이면
              // 텍스트는 입력창에, 사진은 노드에 함께 들어간다 (맵과 동일)
              const kind = extractClipboardImage(e.clipboardData, (img) =>
                setNodeImage(node.id, img),
              );
              if (kind === 'file') e.preventDefault();
            }}
            onBlur={() => {
              // 코드 블록 팝업이 여는 blur는 커밋이 아니다 (맵 편집창과 동일)
              if (codeDlgRef.current || tableDlgRef.current) return;
              commitEdit();
            }}
            readOnly={readOnly || isViewerLocked()}
            onKeyDown={(e) => {
              e.stopPropagation();
              // 부분 강조 단축키 (Ctrl+B/I/U)
              if ((e.ctrlKey || e.metaKey) && !e.altKey) {
                const k2 = e.key.toLowerCase();
                if (k2 === 'b') { e.preventDefault(); wrapSelection('**'); return; }
                if (k2 === 'i') { e.preventDefault(); wrapSelection('*'); return; }
                if (k2 === 'u') { e.preventDefault(); wrapSelection('__'); return; }
              }
              // 노트패드식 연속 입력:
              //   Enter        = 저장 + 아래 형제 행 추가 + 이어서 입력
              //   Shift+Enter  = 줄바꿈 (한 노드 안에서)
              //   Tab / (빈 행에서) Space = 들여쓰기 → 하위 노드로
              //   Shift+Tab    = 내어쓰기
              //   (빈 행에서) Backspace   = 행 삭제
              //   Esc          = 취소(입력 종료)
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                commitEdit();
                const newId = isCenter
                  ? addChildNode(node.id)
                  : addSiblingNode(node.id, 'after');
                if (newId) {
                  setSelectedId(newId);
                  requestOutlineEdit(newId);
                }
                return;
              }
              if (e.key === 'Escape') { e.preventDefault(); setDraft(node.text); setEditing(false); }
              if (e.key === 'Tab') {
                e.preventDefault();
                commitEdit();
                if (e.shiftKey) outdent();
                else indent();
                requestOutlineEdit(node.id); // 레벨 이동 후 계속 입력
                return;
              }
              const ta = e.currentTarget as HTMLTextAreaElement;
              if (e.key === ' ' && draft === '' && (ta.selectionStart ?? 0) === 0) {
                // 빈 새 행에서 스페이스 = 들여쓰기 (하위 노드로)
                e.preventDefault();
                commitEdit();
                indent();
                requestOutlineEdit(node.id);
                return;
              }
              if (e.key === 'Backspace' && draft === '') {
                // 빈 행에서 백스페이스 = 행 삭제
                e.preventDefault();
                setEditing(false);
                if (node.id !== 'root') deleteNode(node.id);
              }
            }}
            style={{
              // 래퍼(div) 안이므로 flex가 아니라 width 100%로 행 폭을 채운다
              // (툴바 래퍼 도입 시 flex:1이 무효가 되어 편집창이 아주 작게
              //  줄어들던 회귀의 수정 — 회귀 E2E로 검증)
              width: '100%', boxSizing: 'border-box',
              // 손가락 — 16px 미만이면 iOS 가 입력칸에 포커스할 때 화면을 확대한다
              fontSize: coarse ? 16 : 13, lineHeight: 1.5,
              padding: '2px 6px', resize: 'vertical',
              borderRadius: 4, border: `1px solid ${t.primaryBorder}`,
              background: t.surface, color: t.text, outline: 'none',
              fontFamily: 'inherit',
            }}
          />
          </div>
        ) : (
          // 노드 내용 전체 표시 — 여러 줄 텍스트(줄바꿈 유지, 인라인
          // 강조 스타일 그대로 표시) + 사진
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{
              whiteSpace: 'pre-wrap', wordBreak: 'break-word', lineHeight: 1.45,
            }}><InlineText text={node.text} nodeId={node.id} t={t} /></div>
            {(rawNode?.images?.length
              ? rawNode.images // 인라인 사진(기사) — 아웃라인은 목록으로 표시
              : rawNode?.image?.src
                ? [rawNode.image]
                : []
            ).map((im, k) => (
              <img
                key={k}
                src={resolveImgSrc(im.src)}
                alt=""
                style={{
                  display: 'block', maxWidth: '75%', maxHeight: 140,
                  borderRadius: 6, margin: '4px 0 2px',
                  border: `1px solid ${t.border}`,
                }}
              />
            ))}
          </div>
        )}

        {/* 콘텐츠 인디케이터 — 클릭 시 맵과 동일한 동작 */}
        {!editing && indicators.length > 0 && (
          <span style={{ display: 'inline-flex', gap: 3, marginLeft: 4, flexShrink: 0 }}>
            {indicators.map((ic) => (
              <span key={ic.kind}
                onClick={(e) => { e.stopPropagation(); indicatorClick(ic.kind); }}
                title={ic.title}
                style={
                  isNoteKind(ic.kind)
                    ? {
                        position: 'relative',
                        width: 14, height: 14, borderRadius: 3.5,
                        background: NOTE_KIND_META[ic.kind].color, color: '#FFF',
                        fontSize: 9, fontWeight: 800, lineHeight: '14px',
                        textAlign: 'center', cursor: 'pointer',
                        fontFamily: 'Arial, sans-serif',
                      }
                    : { position: 'relative', fontSize: 11, cursor: 'pointer', lineHeight: 1 }
                }
              >
                {isNoteKind(ic.kind)
                  ? (ic.kind === 'note-table' ? '⊞' : ic.kind === 'note-check' ? '✓' : NOTE_KIND_META[ic.kind].letter)
                  : ic.icon}
                {/* 개수 배지 — 같은 종류가 2개 이상이면 오른쪽 위에 작은 숫자 (캔버스와 같은 규칙, 2026-09-22) */}
                {ic.count > 1 && (
                  <span data-outline-ind-count={ic.kind} style={{
                    position: 'absolute', top: -6, right: -7, fontSize: 8, fontWeight: 700,
                    lineHeight: '10px', color: t.primary, fontFamily: 'inherit',
                  }}>{ic.count}</span>
                )}
              </span>
            ))}
          </span>
        )}

        {/* 호버 시 추가/삭제 버튼 (아웃라인에서 허용된 편집).
            호버 전에도 자리를 "항상 차지"(visibility만 전환)한다 —
            예전에는 호버 순간 버튼이 끼어들며 인디케이터가 왼쪽으로
            밀려, 인디케이터를 누르려다 삭제 버튼이 눌리는 오클릭이
            났다 (레이아웃 이동 0). */}
        {!editing && (
          <span style={{
            display: 'inline-flex', gap: 3, marginLeft: 'auto', flexShrink: 0,
            // 손가락 — 호버가 없으므로 **고른 행에만** 보인다. 자리를 늘 차지하게 두면
            // (마우스용 규칙) 40px 단추 셋이 모든 행의 글자 칸을 130px씩 빼앗는다
            visibility: hover || coarse ? 'visible' : 'hidden',
            ...(coarse && !selected ? { display: 'none' } : {}),
          }}>
            {!isCenter && btn(tr('editor.outline.addSibling'), tr('editor.outline.addSiblingTitle'), () => {
              const id = addSiblingNode(node.id, 'after');
              if (id) setSelectedId(id);
            })}
            {btn(tr('editor.outline.addChild'), tr('editor.outline.addChildTitle'), () => {
              const id = addChildNode(node.id);
              if (id) setSelectedId(id);
            })}
            {node.id !== 'root' && btn('🗑', tr('editor.outline.deleteTitle'), () => deleteNode(node.id))}
          </span>
        )}
      </div>

    </div>
  );
}


// 행 본문 표시 — 인라인 마크 + 노드 블록(코드 패널·체크 글리프·표)을
// 맵과 같은 규칙으로 렌더링 (리치 노드 P4, 공용 NodeRichText).
// nodeId를 주면 체크 글리프 클릭 = 원문 토글, 코드 언어 라벨(✎) 클릭 =
// 팝업 편집기 (맵 코드 패널과 동일).
function InlineText({ text, nodeId, t }: {
  text: string;
  nodeId?: string;
  t?: ThemeTokens;
}) {
  const updateNodeText = useDocumentStore((s) => s.updateNodeText);
  return (
    <NodeRichText
      text={text}
      t={t}
      onToggleCheck={nodeId ? (next) => updateNodeText(nodeId, next) : undefined}
      onUpdateText={nodeId ? (next) => updateNodeText(nodeId, next) : undefined}
    />
  );
}

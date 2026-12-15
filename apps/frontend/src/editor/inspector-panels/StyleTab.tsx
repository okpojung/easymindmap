// StyleTab — node style controls (NS-01/02/04).
// Per design feedback: removed the "node color palette" multiplexer (not in spec),
// removed per-node fontSize slider (font sizes are level-based map setting),
// and replaced typography sliders with markdown-only emphasis toggles + a
// reference level→font preview block. Spec: 10-canvas.md § 28.3, NS-04 / NS-01 / NS-02.

import type { ThemeTokens } from '@/components/design-tokens/theme';
import { CANVAS_DEFAULT_COLOR, CANVAS_DEFAULT_PATTERN, CANVAS_PATTERNS, CANVAS_PRESET_COLORS, canvasBackgroundStyle, canvasColor, type CanvasPattern } from '@/editor/canvas/canvasBackground';
import type { ShapeType, NodeStyle, TextAlign } from '@/editor/__samples__/types';
import { I } from '@/components/icons';
import { useDocumentStore, findNodeInMap, displayLayoutInMap } from '@/stores/documentStore';
import { useEditorUiStore } from '@/stores/editorUiStore';
import { useInteractionStore } from '@/stores/interactionStore';
import { InspectorSection, InspectorRow, ColorSwatchInput } from './InspectorSection';
import { ConnectorPanel } from './ConnectorPanel';
import { BranchStylePanel } from './BranchStylePanel';
import { useTr } from '@/i18n';

// 손가락 기기의 입력칸 16px·누를 자리 40px (data-mm-touch) — 불러오기만 하면 CSS 가 들어간다
import '@/components/ui/mobileCss';
// label 은 사전 키 — 렌더할 때 번역한다
const SHAPES: { key: ShapeType; label: string; shape: React.ReactNode }[] = [
  // 도형 없음 — 글자만 놓는다 (2026-08-08 사용자 요청). 미리보기는
  // "박스가 없다"를 보이려고 **점선 윤곽 + 가운데 글자 획**으로 그린다.
  { key: 'none',          label: 'inspector.style.shape.none',  shape: (
    <span style={{
      display: 'inline-block', width: 22, height: 14, position: 'relative',
      border: '1.5px dashed currentColor', borderRadius: 3, opacity: 0.4,
    }}>
      <span style={{
        position: 'absolute', inset: 0, display: 'flex',
        alignItems: 'center', justifyContent: 'center',
        fontSize: 10, fontWeight: 700, opacity: 2.2,
      }}><NoneGlyph /></span>
    </span>
  ) },
  { key: 'rounded',       label: 'inspector.style.shape.rounded',  shape: <span style={{display:'inline-block', width:22, height:14, border:'1.5px solid currentColor', borderRadius:6}} /> },
  { key: 'rectangle',     label: 'inspector.style.shape.rectangle',  shape: <span style={{display:'inline-block', width:22, height:14, border:'1.5px solid currentColor', borderRadius:2}} /> },
  { key: 'pill',          label: 'inspector.style.shape.pill',  shape: <span style={{display:'inline-block', width:22, height:14, border:'1.5px solid currentColor', borderRadius:999}} /> },
  { key: 'ellipse',       label: 'inspector.style.shape.ellipse',    shape: <span style={{display:'inline-block', width:18, height:14, border:'1.5px solid currentColor', borderRadius:'50%'}} /> },
  // 가로로 긴 육각형 (2026-10-23 사용자 요청: 좌우가 뾰족하고 위아래가 평평한 모양)
  { key: 'hexagon',       label: 'inspector.style.shape.hexagon',  shape: (
    <svg width="24" height="14" viewBox="0 0 24 14"><polygon points="1,7 7,1 17,1 23,7 17,13 7,13" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
  ) },
  { key: 'diamond',       label: 'inspector.style.shape.diamond', shape: <I.Diamond size={13} /> },
  { key: 'parallelogram', label: 'inspector.style.shape.parallelogram', shape: <span style={{display:'inline-block', width:22, height:14, border:'1.5px solid currentColor', transform:'skewX(-18deg)'}} /> },
  { key: 'arrow-left',  label: 'inspector.style.shape.arrowLeft', shape: (
    <svg width="24" height="14" viewBox="0 0 24 14"><polygon points="1,7 7,1 23,1 23,13 7,13" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
  ) },
  { key: 'arrow-right', label: 'inspector.style.shape.arrowRight', shape: (
    <svg width="24" height="14" viewBox="0 0 24 14"><polygon points="23,7 17,13 1,13 1,1 17,1" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
  ) },
  { key: 'cylinder',    label: 'inspector.style.shape.cylinder', shape: (
    <svg width="20" height="16" viewBox="0 0 20 16"><path d="M1 4 V12 A9 3 0 0 0 19 12 V4" fill="none" stroke="currentColor" strokeWidth="1.5" /><ellipse cx="10" cy="4" rx="9" ry="3" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
  ) },
  // 순서도 도형 (2026-10-23 사용자 요청)
  { key: 'document',    label: 'inspector.style.shape.document', shape: (
    <svg width="22" height="16" viewBox="0 0 22 16"><path d="M1 1 H21 V11.5 C15 8.5 9.5 17.5 1 13.5 Z" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
  ) },
  { key: 'offpage',     label: 'inspector.style.shape.offpage', shape: (
    <svg width="18" height="16" viewBox="0 0 18 16"><polygon points="1,1 17,1 17,10 9,15 1,10" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
  ) },
  { key: 'pentagon',    label: 'inspector.style.shape.pentagon', shape: (
    <svg width="18" height="17" viewBox="0 0 18 17"><polygon points="9,1 17,6.8 14,16 4,16 1,6.8" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
  ) },
  { key: 'house',       label: 'inspector.style.shape.house', shape: (
    <svg width="18" height="16" viewBox="0 0 18 16"><polygon points="9,1 17,6 17,15 1,15 1,6" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
  ) },
  { key: 'card',        label: 'inspector.style.shape.card', shape: (
    <svg width="22" height="16" viewBox="0 0 22 16"><polygon points="6,1 21,1 21,15 1,15 1,6" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
  ) },
  { key: 'stored-data', label: 'inspector.style.shape.storedData', shape: (
    <svg width="22" height="16" viewBox="0 0 22 16"><path d="M5 1 H21 Q17 8 21 15 H5 Q-1 8 5 1 Z" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
  ) },
  { key: 'tape',        label: 'inspector.style.shape.tape', shape: (
    <svg width="22" height="16" viewBox="0 0 22 16"><path d="M1 3.5 C7 -0.5 13 7.5 21 3.5 V12.5 C15 16.5 9 8.5 1 12.5 Z" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
  ) },
  { key: 'drum',        label: 'inspector.style.shape.drum', shape: (
    <svg width="24" height="16" viewBox="0 0 24 16"><path d="M5 1 H19 A4 7 0 0 1 19 15 H5 A4 7 0 0 1 5 1 Z" fill="none" stroke="currentColor" strokeWidth="1.5" /><ellipse cx="19" cy="8" rx="4" ry="7" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
  ) },
  { key: 'star',        label: 'inspector.style.shape.star', shape: (
    <svg width="18" height="17" viewBox="0 0 18 17"><polygon points="9,1 11.2,6.2 17,6.6 12.6,10.3 14,16 9,12.9 4,16 5.4,10.3 1,6.6 6.8,6.2" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>
  ) },
];

/** 도형 없음 미리보기의 글자 획 — 언어마다 그 언어의 글자 하나 */
/** 도형 고르기 목록 (키·이름표 키) — 변수 '노드 수'의 도형 조건도 같은 목록을 쓴다 */
export const SHAPE_OPTIONS: { key: ShapeType; label: string }[] = SHAPES.map(({ key, label }) => ({ key, label }));

function NoneGlyph() {
  const tr = useTr();
  return <>{tr('inspector.style.shapeNoneGlyph')}</>;
}

const DEFAULT_COLORS = { fillColor: '#FEF3C7', borderColor: '#F59E0B', textColor: '#78350F' };

const ALIGNS: { key: TextAlign; label: string }[] = [
  { key: 'left',   label: 'inspector.style.align.left' },
  { key: 'center', label: 'inspector.style.align.center' }, // 기본값
  { key: 'right',  label: 'inspector.style.align.right' },
];

export function StyleTab({ t, selectedId }: { t: ThemeTokens; selectedId: string | null }) {
  const tr = useTr();
  const map = useDocumentStore((s) => s.map);
  const layoutType = useEditorUiStore((s) => s.layoutType);
  const updateNodesStyle = useDocumentStore((s) => s.updateNodesStyle);
  const updateNodesTextAlign = useDocumentStore((s) => s.updateNodesTextAlign);
  // 러버밴드 다중 선택 — 2개 이상이면 모든 컨트롤이 선택된 노드 전체에
  // 일괄 적용된다 (한 번의 undo 단계). 표시 상태는 대표(첫) 노드 기준.
  const multiSelectedIds = useInteractionStore((s) => s.multiSelectedIds);
  // 연결선을 골랐으면 노드 대신 연결선 패널 (2026-09-22). 훅은 위에서 다 불렀다.
  const selectedConnectorId = useInteractionStore((s) => s.selectedConnectorId);
  const connector = selectedConnectorId ? map.connectors?.find((c) => c.id === selectedConnectorId) : undefined;
  if (connector) return <ConnectorPanel t={t} connector={connector} />;
  const targets =
    multiSelectedIds.length > 1 ? multiSelectedIds : selectedId ? [selectedId] : [];

  const node = findNodeInMap(map, selectedId);
  const style: NodeStyle = node?.style ?? {};
  // 표 제목은 일반 노드다. 칸이 하나라도 있으면 저장된 도형은 두고 선택지만 제한한다.
  const rectangleOnly = targets.some(id => displayLayoutInMap(map, id, layoutType).insideTable);
  const shape: ShapeType = rectangleOnly ? 'rectangle' : style.shapeType ?? 'rounded';
  const textAlign: TextAlign = node?.textAlign ?? 'center'; // 기본 = 중앙

  // 노드를 고르지 않았으면 **맵 바탕**을 꾸민다 (2026-12-13 사용자 요청: ThinkWise 디자인 창처럼)
  if (targets.length === 0 || !node) return <MapBackgroundPanel t={t} />;
  const disabled = false;
  const set = (patch: Partial<NodeStyle>) => {
    if (targets.length) updateNodesStyle(targets, patch);
  };

  return (
    <div data-mm-touch="" style={disabled ? { opacity: 0.5, pointerEvents: 'none' } : undefined}>
      {targets.length > 1 && (
        <div style={{
          margin: '10px 14px 0', padding: '7px 10px', borderRadius: 7,
          background: t.primarySoft, border: `1px solid ${t.primaryBorder}`,
          color: t.primary, fontSize: 11.5, fontWeight: 700,
        }}>
          {tr('inspector.style.multi', { n: targets.length })}
        </div>
      )}
      <InspectorSection t={t} title={tr('inspector.style.shapeTitle')}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
          {SHAPES.map(s => {
            const active = shape === s.key;
            const shapeDisabled = rectangleOnly && s.key !== 'rectangle';
            return (
              <button key={s.key} title={tr(s.label)} disabled={shapeDisabled} aria-pressed={active}
                onClick={() => set({ shapeType: s.key })}
                style={{
                  padding: '7px 0 5px', borderRadius: 6,
                  background: active ? t.primarySoft : t.surfaceAlt,
                  color:      active ? t.primary     : t.textMuted,
                  border: `1px solid ${active ? t.primaryBorder : t.border}`,
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3,
                  cursor: shapeDisabled ? 'not-allowed' : 'pointer',
                  opacity: shapeDisabled ? 0.4 : 1,
                }}>
                {s.shape}
                <span style={{ fontSize: 9.5, fontWeight: active ? 600 : 500 }}>{tr(s.label)}</span>
              </button>
            );
          })}
        </div>
      </InspectorSection>

      <BranchStylePanel key={targets.join('|')} t={t} targets={targets} style={style} />

      <InspectorSection t={t} title={tr('inspector.style.colorsTitle')}>
        <InspectorRow t={t} label={tr('inspector.style.fill')}>
          <ColorSwatchInput t={t} value={style.fillColor ?? DEFAULT_COLORS.fillColor}
            label={tr('inspector.style.fill')}
            contrastWith={style.textColor ?? DEFAULT_COLORS.textColor}
            onReset={style.fillColor ? () => set({ fillColor: undefined }) : undefined}
            onNone={() => set({ fillColor: 'transparent' })}
            onChange={(v) => set({ fillColor: v })} />
        </InspectorRow>
        <InspectorRow t={t} label={tr('inspector.style.border')}>
          <ColorSwatchInput t={t} value={style.borderColor ?? DEFAULT_COLORS.borderColor}
            label={tr('inspector.style.border')}
            onReset={style.borderColor ? () => set({ borderColor: undefined }) : undefined}
            onChange={(v) => set({ borderColor: v })} />
        </InspectorRow>
        <InspectorRow t={t} label={tr('inspector.style.textColor')}>
          <ColorSwatchInput t={t} value={style.textColor ?? DEFAULT_COLORS.textColor}
            label={tr('inspector.style.textColor')}
            contrastWith={style.fillColor ?? DEFAULT_COLORS.fillColor}
            onReset={style.textColor ? () => set({ textColor: undefined }) : undefined}
            onChange={(v) => set({ textColor: v })} />
        </InspectorRow>
      </InspectorSection>

      <InspectorSection t={t} title={tr('inspector.style.borderStyleTitle')}>
        <div style={{ display: 'flex', gap: 4 }}>
          {(['solid', 'dashed', 'dotted', 'double'] as const).map((bs) => {
            const active = (style.borderStyle ?? 'solid') === bs;
            return (
              <button key={bs} onClick={() => set({ borderStyle: bs })}
                style={{
                  flex: 1, padding: '6px 0', borderRadius: 5, fontSize: 11,
                  background: active ? t.primarySoft : t.surfaceAlt,
                  color: active ? t.primary : t.textMuted,
                  border: `1px solid ${active ? t.primaryBorder : t.border}`,
                  cursor: 'pointer',
                }}>
                {tr(`inspector.style.border.${bs}`)}
              </button>
            );
          })}
        </div>
      </InspectorSection>

      {/* 안쪽 여백 (2026-10-28 사용자 요청) — 테두리와 글·사진·코드블럭 사이. 도형 없음에는 쓰이지 않는다 */}
      <InspectorSection t={t} title={tr('inspector.style.paddingTitle')}>
        <div style={{ display: 'flex', gap: 4 }}>
          {([['tight', 'inspector.style.padding.tight'], [undefined, 'inspector.style.padding.normal'], ['wide', 'inspector.style.padding.wide']] as const).map(([v, key]) => {
            const active = (style.padding ?? undefined) === v;
            return (
              <button key={key} data-testid={`style-padding-${v ?? 'normal'}`} onClick={() => set({ padding: v })}
                title={tr('inspector.style.paddingHint')}
                style={{
                  flex: 1, padding: '6px 0', borderRadius: 5, fontSize: 11,
                  background: active ? t.primarySoft : t.surfaceAlt,
                  color: active ? t.primary : t.textMuted,
                  border: `1px solid ${active ? t.primaryBorder : t.border}`,
                  cursor: 'pointer',
                }}>
                {tr(key)}
              </button>
            );
          })}
        </div>
      </InspectorSection>

      <InspectorSection t={t} title={tr('inspector.style.emphasisTitle')}>
        <div style={{ display: 'flex', gap: 4 }}>
          <StyleToggle t={t} label={tr('inspector.style.bold')} weight={700}
            active={style.fontWeight === 'bold'}
            onClick={() => set({ fontWeight: style.fontWeight === 'bold' ? 'normal' : 'bold' })} />
          <StyleToggle t={t} label={tr('inspector.style.italic')} italic
            active={style.fontStyle === 'italic'}
            onClick={() => set({ fontStyle: style.fontStyle === 'italic' ? 'normal' : 'italic' })} />
          <StyleToggle t={t} label={tr('inspector.style.strike')} strike
            active={!!style.strike}
            onClick={() => set({ strike: !style.strike })} />
          <StyleToggle t={t} label={tr('inspector.style.underline')} underline
            active={!!style.underline}
            onClick={() => set({ underline: !style.underline })} />
          <StyleToggle t={t} label={tr('inspector.style.highlight')} highlightSwatch
            active={!!style.highlight}
            onClick={() => set({ highlight: !style.highlight })} />
        </div>
      </InspectorSection>

      <InspectorSection t={t} title={tr('inspector.style.alignTitle')}>
        <div style={{ display: 'flex', gap: 4 }}>
          {ALIGNS.map((a) => {
            const active = textAlign === a.key;
            return (
              <button key={a.key}
                onClick={() => targets.length && updateNodesTextAlign(targets, a.key)}
                style={{
                  flex: 1, padding: '6px 0', borderRadius: 5, fontSize: 11,
                  background: active ? t.primarySoft : t.surfaceAlt,
                  color: active ? t.primary : t.textMuted,
                  border: `1px solid ${active ? t.primaryBorder : t.border}`,
                  cursor: 'pointer', fontWeight: active ? 600 : 500,
                }}>
                {tr(a.label)}{a.key === 'center' ? tr('inspector.style.alignDefault') : ''}
              </button>
            );
          })}
        </div>
      </InspectorSection>

      {/* 레벨별 폰트(맵 전체 설정)는 좌측 상단 '맵 설정' 메뉴로 이동 —
          MapSettingsPanel에서 크기·글꼴을 실제로 변경할 수 있다. */}
    </div>
  );
}

function StyleToggle({
  t, label, active, onClick, weight, italic, strike, underline, highlightSwatch,
}: {
  t: ThemeTokens;
  label: string;
  active: boolean;
  onClick: () => void;
  weight?: number;
  italic?: boolean;
  strike?: boolean;
  underline?: boolean;
  highlightSwatch?: boolean;
}) {
  return (
    <button onClick={onClick} style={{
      flex: 1, padding: '6px 4px', borderRadius: 5,
      background: active ? t.primarySoft : t.surfaceAlt,
      color: active ? t.primary : t.text,
      border: `1px solid ${active ? t.primaryBorder : t.border}`,
      cursor: 'pointer',
      fontSize: 11,
      fontWeight: weight || 500,
      fontStyle: italic ? 'italic' : 'normal',
      textDecoration: strike ? 'line-through' : underline ? 'underline' : 'none',
      whiteSpace: 'nowrap',
    }}>
      {highlightSwatch
        ? <span style={{ background: '#FFE066', borderRadius: 2, padding: '0 3px', color: '#5B4A12' }}>{label}</span>
        : label}
    </button>
  );
}

// ── 맵 바탕 (2026-12-13) — 노드를 고르지 않은 상태의 스타일 탭 ───────────────
// 바탕색(ThinkWise 식 팔레트 공용 색 창) + 무늬(없음 · 격자 · 점) + 묶음 타일(색 5 × 격자/점).
// 값은 map.settings.canvas 에 저장되어 맵과 함께 저장·내보내기 된다. 기본(비움)은 테마 바탕(흰색)·무늬 없음.
// 2026-12-14 사용자 지정: 무늬 기본 '없음', 묶음 타일은 색+무늬를 한 번에, 묶음 제목 글은 숨김,
// [기본값] 단추는 항상 보이며 흰색·무늬 없음으로 되돌린다.
function MapBackgroundPanel({ t }: { t: ThemeTokens }) {
  const tr = useTr();
  const canvas = useDocumentStore((s) => s.map.settings?.canvas);
  const setCanvasStyle = useDocumentStore((s) => s.setCanvasStyle);
  const color = canvasColor(t.canvas, canvas);
  const pattern = canvas?.pattern ?? CANVAS_DEFAULT_PATTERN;
  const tile = (c: string, p: CanvasPattern) => {
    const active = color === c && pattern === p;
    return (
      <button key={c + p} type="button" data-testid={`canvas-preset-${p}`} data-canvas-color={c}
        title={`${c} · ${tr('inspector.canvas.pattern.' + p)}`} aria-pressed={active}
        onClick={() => setCanvasStyle({ color: c, pattern: p })}
        style={{
          height: 44, borderRadius: 8, cursor: 'pointer', padding: 0,
          ...canvasBackgroundStyle(t.canvas, { color: c, pattern: p }, 0, 0, 0.5),
          border: active ? `2px solid ${t.primary}` : `1px solid ${t.border}`,
        }} />
    );
  };
  return (
    <div data-mm-touch="" data-testid="map-background-panel">
      <div style={{ margin: '10px 14px 0', fontSize: 11.5, color: t.textMuted, lineHeight: 1.5 }}>{tr('inspector.canvas.hint')}</div>
      <InspectorSection t={t} title={tr('inspector.canvas.title')}>
        <InspectorRow t={t} label={tr('inspector.canvas.color')}>
          <ColorSwatchInput t={t} value={color} label={tr('inspector.canvas.color')}
            onReset={canvas?.color ? () => setCanvasStyle({ color: null }) : undefined}
            onChange={(v) => setCanvasStyle({ color: v })} />
        </InspectorRow>
        <InspectorRow t={t} label={tr('inspector.canvas.patternLabel')}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
            {CANVAS_PATTERNS.map((p) => {
              const active = pattern === p;
              return (
                <button key={p} type="button" data-testid={`canvas-pattern-${p}`} aria-pressed={active}
                  onClick={() => setCanvasStyle({ pattern: p })}
                  style={{
                    padding: '6px 4px', borderRadius: 6, fontSize: 11, cursor: 'pointer',
                    background: active ? t.primarySoft : t.surfaceAlt, color: active ? t.primary : t.text,
                    border: `1px solid ${active ? t.primaryBorder : t.border}`, fontWeight: active ? 600 : 500,
                  }}>{tr('inspector.canvas.pattern.' + p)}</button>
              );
            })}
          </div>
        </InspectorRow>
        {/* 바탕 묶음 — 제목 글 없이 타일만 (aria-label 로만 이름을 준다) */}
        <div role="group" aria-label={tr('inspector.canvas.presets')} data-testid="canvas-presets"
          style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6, marginTop: 8 }}>
          {CANVAS_PRESET_COLORS.map((c) => tile(c, 'grid'))}
          {CANVAS_PRESET_COLORS.map((c) => tile(c, 'dots'))}
        </div>
        <button type="button" data-testid="canvas-reset" title={tr('inspector.canvas.resetTitle')}
          onClick={() => setCanvasStyle({ color: CANVAS_DEFAULT_COLOR, pattern: CANVAS_DEFAULT_PATTERN })}
          style={{ marginTop: 10, padding: '5px 10px', borderRadius: 6, fontSize: 11, cursor: 'pointer', background: t.surfaceAlt, color: t.text, border: `1px solid ${t.border}` }}>
          {tr('inspector.canvas.reset')}
        </button>
      </InspectorSection>
    </div>
  );
}

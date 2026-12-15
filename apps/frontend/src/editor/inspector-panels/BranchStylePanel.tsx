import { useState } from 'react';
import type { ThemeTokens } from '@/components/design-tokens/theme';
import type { BranchShape, NodeStyle } from '@/editor/__samples__/types';
import { useDocumentStore } from '@/stores/documentStore';
import { useTr } from '@/i18n';
import { ColorSwatchInput, InspectorRow, InspectorSection } from './InspectorSection';
import { branchControlColor, branchStyleTargets } from './branchStyleScope';

const SHAPES: (BranchShape | undefined)[] = [undefined, 'curve', 'straight', 'bent', 'orthogonal', 'tapered'];
const WIDTHS = [0.5, 1, 1.5, 2, 2.3, 3, 4, 5, 6, 8, 10, 12, 16, 20];
function BranchGlyph({ shape }: { shape?: BranchShape }) {
  const path = shape === 'straight' ? 'M3 5 L43 21'
    : shape === 'bent' ? 'M3 5 H12 L34 21 H43'
    : shape === 'orthogonal' ? 'M3 5 H23 V21 H43'
    : shape === 'tapered' ? 'M3 1 C23 1 23 21 43 21 C23 21 23 9 3 9 Z'
    : 'M3 5 C23 5 23 21 43 21';
  return <svg aria-hidden="true" width="46" height="26" viewBox="0 0 46 26">
    <path d={path} fill={shape === 'tapered' ? 'currentColor' : 'none'}
      stroke={shape === 'tapered' ? 'none' : 'currentColor'} strokeWidth="1.8"
      strokeDasharray={shape === undefined ? '3 2' : undefined} strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

/** Selected parent controls its outgoing child branches; descendant edits are explicit and atomic. */
export function BranchStylePanel({ t, targets, style }: { t: ThemeTokens; targets: string[]; style: NodeStyle }) {
  const tr = useTr();
  const map = useDocumentStore(s => s.map);
  const update = useDocumentStore(s => s.updateNodesStyle);
  const [descendants, setDescendants] = useState(false);
  const apply = (patch: Partial<NodeStyle>) => update(branchStyleTargets(map, targets, descendants), patch);
  const width = typeof style.branchWidth === 'number' && Number.isFinite(style.branchWidth)
    ? Math.max(0.5, Math.min(20, style.branchWidth)) : undefined;
  const widths = typeof width === 'number' && Number.isFinite(width) && !WIDTHS.includes(width)
    ? [...WIDTHS, width].sort((a,b) => a-b) : WIDTHS;
  const labelStyle = { color: t.textMuted, fontSize: 11.5, lineHeight: 1.5 };
  return <div data-testid="branch-style-panel">
    <InspectorSection t={t} title={tr('branch.title')}>
      <p style={{ ...labelStyle, margin: '0 0 8px' }}>{tr('branch.hint')}</p>
      <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10, cursor: 'pointer' }}>
        <input type="checkbox" data-testid="branch-descendants" checked={descendants}
          onChange={e => setDescendants(e.target.checked)} />{tr('branch.descendants')}
      </label>
      <div role="group" aria-label={tr('branch.shape')} style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4, marginBottom: 12 }}>
        {SHAPES.map(shape => <button key={shape ?? 'auto'} type="button" data-testid={`branch-shape-${shape ?? 'auto'}`}
          aria-pressed={style.branchShape === shape} title={tr(`branch.shape.${shape ?? 'auto'}`)}
          onClick={() => apply({ branchShape: shape })}
          style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
            minHeight: 51, padding: '5px 2px', borderRadius: 6, cursor: 'pointer', fontSize: 10.5,
            border: `1px solid ${style.branchShape === shape ? t.primaryBorder : t.border}`,
            background: style.branchShape === shape ? t.primarySoft : t.surfaceAlt,
            color: style.branchShape === shape ? t.primary : t.textMuted }}>
          <BranchGlyph shape={shape} /><span>{tr(`branch.shape.${shape ?? 'auto'}`)}</span>
        </button>)}
      </div>
      <InspectorRow t={t} label={tr('branch.width')}>
        <select aria-label={tr('branch.width')} data-testid="branch-width" value={width ?? 'auto'}
          onChange={e => apply({ branchWidth: e.target.value === 'auto' ? undefined : Number(e.target.value) })}
          style={{ width: '100%', minHeight: 30, borderRadius: 5, border: `1px solid ${t.border}`, background: t.surfaceAlt, color: t.text }}>
          <option value="auto">{tr('branch.default')}</option>
          {widths.map(value => <option key={value} value={value}>{value} px</option>)}
        </select>
      </InspectorRow>
      <InspectorRow t={t} label={tr('branch.color')}>
        <ColorSwatchInput t={t} label={tr('branch.color')} value={branchControlColor(style.branchColor, t.edge)}
          onChange={branchColor => apply({ branchColor })}
          onReset={style.branchColor ? () => apply({ branchColor: undefined }) : undefined} />
      </InspectorRow>
      <button type="button" data-testid="branch-reset" onClick={() => apply({ branchShape: undefined, branchWidth: undefined, branchColor: undefined })}
        style={{ width: '100%', minHeight: 30, cursor: 'pointer', borderRadius: 5,
          border: `1px solid ${t.border}`, background: t.surfaceAlt, color: t.textMuted, fontSize: 11.5 }}>{tr('branch.reset')}</button>
    </InspectorSection>
  </div>;
}

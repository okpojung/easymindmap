// 노드 메뉴 (2027-01-02) — 노드에서 **끌지 않고 뗀 우클릭**, 넓은 화면의 터치 길게 누르기로 연다.
// 우클릭한 채 끄는 화면 이동은 그대로다. 바로 열기 노드는 누르면 열리므로 고치기·지우기가 여기에 있다.
// 폰은 도구막대의 [더 보기] 가 같은 일을 한다 (CanvasFloatingToolbar).
import { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { ThemeTokens } from '@/components/design-tokens/theme';
import { useTr } from '@/i18n';

export interface NodeActionItem {
  key: string;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  /** 켜고 끄는 항목 — ✓ 로 보인다 */
  checked?: boolean;
  danger?: boolean;
}

export function NodeActionMenu({ t, x, y, items, onClose }: {
  t: ThemeTokens; x: number; y: number; items: NodeActionItem[]; onClose: () => void;
}) {
  const tr = useTr();
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const box = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(6, Math.min(x, window.innerWidth - box.width - 6))}px`;
    menu.style.top = `${Math.max(6, Math.min(y, window.innerHeight - box.height - 6))}px`;
    menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }, [x, y]);
  useEffect(() => {
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) closeRef.current(); };
    const close = () => closeRef.current();
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('wheel', close, { capture: true, passive: true });
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('wheel', close, true);
      window.removeEventListener('resize', close);
    };
  }, []);
  return createPortal(
    <div ref={ref} role="menu" aria-label={tr('editor.nodeMenu.title')} data-testid="node-action-menu"
      onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); onClose(); return; }
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
        e.preventDefault();
        const all = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
        if (!all.length) return;
        const i = all.indexOf(document.activeElement as HTMLButtonElement);
        const next = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1
          : (i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length;
        all[next]?.focus();
      }}
      style={{ position: 'fixed', left: x, top: y, minWidth: 190, maxWidth: 'calc(100vw - 12px)', boxSizing: 'border-box', zIndex: 1100,
        padding: 5, color: t.text, background: t.surface, border: `1px solid ${t.border}`, borderRadius: 8,
        boxShadow: '0 8px 24px rgba(0,0,0,.24)' }}>
      {items.map((it) => (
        <button type="button" key={it.key} data-testid={`node-action-${it.key}`} disabled={it.disabled}
          role={it.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
          aria-checked={it.checked}
          onClick={() => { onClose(); it.onClick(); }}
          style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 33, padding: '5px 8px',
            border: 0, borderRadius: 5, color: it.danger ? t.danger : t.text, background: 'transparent',
            opacity: it.disabled ? 0.45 : 1, cursor: it.disabled ? 'not-allowed' : 'pointer', font: 'inherit', fontSize: 13, textAlign: 'left' }}>
          <span aria-hidden style={{ width: 14, flexShrink: 0 }}>{it.checked ? '✓' : ''}</span>
          <span>{it.label}</span>
        </button>
      ))}
    </div>, document.body,
  );
}

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ThemeTokens } from '@/components/design-tokens/theme';
import { DialogFrame } from '@/components/ui/DialogFrame';
import { useTr } from '@/i18n';
import { CHARACTER_GROUPS, charactersOf, type CharacterGroup } from './specialCharacters';

export function NodeEditContextMenu({ t, x, y, onPaste, onCharacters, onClose }: {
  t: ThemeTokens; x: number; y: number;
  onPaste: (plain: boolean) => void; onCharacters: () => void; onClose: () => void;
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
    menu.querySelector('button')?.focus({ preventScroll: true });
  }, [x, y]);
  useEffect(() => {
    const clickAway = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) closeRef.current(); };
    const resize = () => closeRef.current();
    document.addEventListener('pointerdown', clickAway, true);
    window.addEventListener('resize', resize);
    return () => { document.removeEventListener('pointerdown', clickAway, true); window.removeEventListener('resize', resize); };
  }, []);
  return createPortal(
    <div ref={ref} role="menu" aria-label={tr('editor.nodeEdit.menu')} data-testid="node-edit-context-menu"
      onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); onClose(); return; }
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
        e.preventDefault();
        const items = Array.from(e.currentTarget.querySelectorAll('button'));
        const i = items.indexOf(document.activeElement as HTMLButtonElement);
        const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1
          : (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items[next]?.focus();
      }}
      style={{ position: 'fixed', left: x, top: y, width: 'min(245px, calc(100vw - 12px))', boxSizing: 'border-box', zIndex: 1100,
        padding: 5, color: t.text, background: t.surface, border: `1px solid ${t.border}`, borderRadius: 8,
        boxShadow: '0 8px 24px rgba(0,0,0,.24)' }}>
      {([
        [tr('editor.nodeEdit.paste'), 'Ctrl+V', () => onPaste(false)],
        [tr('editor.nodeEdit.pastePlain'), 'Ctrl+Shift+V', () => onPaste(true)],
        [tr('editor.nodeEdit.characters'), '', onCharacters],
      ] as const).map(([label, key, action], i) => (
        <button type="button" role="menuitem" key={i} data-testid={`node-edit-menu-${i}`} onClick={action}
          aria-keyshortcuts={key ? key.replace('Ctrl', 'Control') : undefined}
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, width: '100%',
            minHeight: 33, padding: '5px 8px', border: 0, borderRadius: 5, color: t.text, background: 'transparent',
            cursor: 'pointer', font: 'inherit', fontSize: 13, textAlign: 'left' }}>
          <span>{label}</span>{key && <span aria-hidden style={{ fontSize: 11, color: t.textMuted }}>{key}</span>}
        </button>
      ))}
    </div>, document.body,
  );
}

export function NodeCharacterDialog({ t, onClose, onInsert }: {
  t: ThemeTokens; onClose: () => void; onInsert: (text: string) => void;
}) {
  const tr = useTr();
  const [group, setGroup] = useState<CharacterGroup>('punctuation');
  const [chosen, setChosen] = useState('');
  const first = useRef<HTMLButtonElement>(null);
  const inputId = useId();
  useLayoutEffect(() => { first.current?.focus({ preventScroll: true }); }, []);
  const button = { border: `1px solid ${t.border}`, background: t.surfaceAlt, color: t.text,
    padding: '6px 10px', borderRadius: 6, minHeight: 34, cursor: 'pointer' };
  return createPortal(
    <div onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
        if (e.key !== 'Tab') return;
        const focusables = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)'));
        const at = focusables.indexOf(document.activeElement as HTMLElement);
        if ((e.shiftKey && at === 0) || (!e.shiftKey && at === focusables.length - 1)) {
          e.preventDefault(); focusables[e.shiftKey ? focusables.length - 1 : 0]?.focus();
        }
      }}>
      <DialogFrame t={t} testId="node-character-dialog" title={tr('editor.nodeEdit.characterMap')}
        onClose={onClose} width="min(670px, calc(100vw - 24px))" zIndex={1200}
        footer={<div style={{ display: 'flex', justifyContent: 'end', gap: 8 }}>
          <button type="button" style={button} onClick={onClose}>{tr('common.cancel')}</button>
          <button type="button" data-testid="node-character-insert" disabled={!chosen} onClick={() => onInsert(chosen)}
            style={{ ...button, borderColor: t.primary, background: t.primary, color: '#fff', opacity: chosen ? 1 : 0.5 }}>
            {tr('editor.nodeEdit.insert')}
          </button>
        </div>}>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
          <div role="group" aria-label={tr('editor.nodeEdit.categories')} style={{ flex: '1 1 138px', display: 'grid', gap: 3, alignContent: 'start' }}>
            <strong style={{ fontSize: 12, marginBottom: 3 }}>{tr('editor.nodeEdit.categories')}</strong>
            {CHARACTER_GROUPS.map((g, i) => (
              <button ref={i === 0 ? first : undefined} type="button" key={g} aria-pressed={group === g}
                onClick={() => setGroup(g)} data-testid={`node-character-category-${g}`}
                style={{ ...button, textAlign: 'left', background: group === g ? t.primarySoft : t.surface, color: group === g ? t.primary : t.text }}>
                {tr(`editor.nodeEdit.category.${g}`)}
              </button>
            ))}
          </div>
          <div style={{ flex: '4 1 305px', minWidth: 0, display: 'grid', alignContent: 'start', gap: 6 }}>
            <strong style={{ fontSize: 12 }}>{tr('editor.nodeEdit.characterList')}</strong>
            <div role="group" aria-label={tr('editor.nodeEdit.characterList')} data-testid="node-characters-grid"
              style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(35px, 1fr))', gap: 4,
                padding: 6, border: `1px solid ${t.border}`, borderRadius: 6, minHeight: 170, maxHeight: '31dvh', overflowY: 'auto', alignContent: 'start' }}>
              {charactersOf(group).map((char) => (
                <button type="button" key={char} onClick={() => setChosen((text) => text + char)}
                  title={`U+${char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`}
                  style={{ ...button, padding: 0, fontSize: 17, minHeight: 35 }}>{char}</button>
              ))}
            </div>
            <label htmlFor={inputId} style={{ fontSize: 12, marginTop: 5 }}>{tr('editor.nodeEdit.chosenCharacters')}</label>
            <input id={inputId} type="text" value={chosen} onChange={(e) => setChosen(e.target.value)}
              data-testid="node-characters-chosen"
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && chosen) { e.preventDefault(); onInsert(chosen); } }}
              style={{ ...button, fontSize: 16, width: '100%', boxSizing: 'border-box', cursor: 'text' }} />
          </div>
        </div>
      </DialogFrame>
    </div>, document.body,
  );
}

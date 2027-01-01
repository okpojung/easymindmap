// MD 편집기 칸의 저장 상태 한 줄 (2027-01-01 사용자 요청) — 지금 어디까지 저장됐는지 사실대로.
//
//   수정됨 → 저장 중… → 노드에 첨부·저장 완료 (14:03)
//
// 맵에 내장된 문서(대부분)는 두 단계다: ① 노드의 첨부에 적힌다 ② 그 맵이 서버에 저장된다.
// ②까지 끝나야 "완료" 다. 순수 함수 — mdSaveLine.test.ts.

export type MdDockState = 'dirty' | 'saving' | 'saved' | { error: string };

export interface MdSaveLine {
  key: string;
  vars?: Record<string, string>;
  tone: 'plain' | 'ok' | 'bad';
  /** [다시 저장] — doc: 첨부 저장을 다시 · map: 맵 저장을 다시 */
  retry?: 'doc' | 'map';
}

export interface MdMapSave {
  /** 서버에 저장된 맵인가 */
  linked: boolean;
  /** 협업이 실시간으로 저장하고 있나 */
  live: boolean;
  state: string;
  savedAt: number | null;
}

const two = (n: number) => String(n).padStart(2, '0');
export function mdClock(ms: number): string {
  const d = new Date(ms);
  return `${two(d.getHours())}:${two(d.getMinutes())}`;
}

export function mdSaveLine(state: MdDockState | null, kind: 'embedded' | 'server', docSavedAt: number | null, map: MdMapSave): MdSaveLine | null {
  if (state === null) return null;
  if (state === 'dirty') return { key: 'editor.md.dirty', tone: 'plain' };
  if (state === 'saving') return { key: 'editor.md.saving', tone: 'plain' };
  if (typeof state === 'object') {
    if (state.error === 'readonly') return { key: 'editor.md.readOnly', tone: 'plain' };
    // 없어진 첨부·다른 곳에서 먼저 저장한 경우는 다시 눌러도 같은 답이다
    if (state.error === 'gone') return { key: 'editor.md.gone', tone: 'bad' };
    if (state.error === 'conflict') return { key: 'editor.md.conflict', tone: 'bad' };
    return { key: 'editor.md.saveFail', vars: { error: state.error }, tone: 'bad', retry: 'doc' };
  }
  const done = (at: number | null): MdSaveLine => ({ key: 'editor.md.savedAll', vars: { time: mdClock(at ?? Date.now()) }, tone: 'ok' });
  if (kind === 'server' || (map.linked && map.live)) return done(docSavedAt);
  if (!map.linked) return { key: 'editor.md.savedUnlinked', tone: 'plain' };
  if (map.state === 'saved') return done(Math.max(docSavedAt ?? 0, map.savedAt ?? 0) || null);
  if (map.state === 'saving') return { key: 'editor.md.savedMapSaving', tone: 'plain' };
  if (map.state === 'error') return { key: 'editor.md.savedMapFail', tone: 'bad', retry: 'map' };
  return { key: 'editor.md.savedMapWait', tone: 'plain' };
}

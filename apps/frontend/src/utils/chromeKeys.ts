// 캔버스 위 도구 단추(떠다니는 도구 모음·확대/축소·화면 단추)의 키 처리.
//
// 단추에 초점이 있을 때 Space·Enter·Tab·Delete·글자 키가 캔버스 단축키(노드 추가·삭제…)로 새면
// 안 되므로 막는다. 다만 맵 전체에 거는 Ctrl/⌘ 조합까지 막으면 단추를 누른 직후 저장·되돌리기가
// 먹지 않는다(2027-01-02 회귀 시험에서 발견) — 그것만 지나가게 둔다.
interface KeyLike { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }

/** 저장(S) · 되돌리기/다시 실행(Z·Y) · 노드 복사/잘라내기(C·X). 붙여넣기는 paste 이벤트라 해당 없다 */
export function isMapShortcut(e: KeyLike): boolean {
  return (e.ctrlKey || e.metaKey) && !e.altKey && /^[szycx]$/i.test(e.key);
}

export function holdChromeKeys(e: KeyLike & { stopPropagation: () => void }): void {
  if (e.key !== 'Escape' && !isMapShortcut(e)) e.stopPropagation();
}

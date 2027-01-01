// 떠 있는 MD 새 창·새 탭 (2027-01-02 사용자 요청: "이전에 열었던 새 창에 새로 선택한 MD 내용을 보여 주는 것이 낫다").
// 창이 떠 있으면 다음 문서도 **그 창에** 연다 — 오른쪽 칸을 또 열지 않는다. 창과의 통로는 MdBroadcaster 가 꽂는다.
// 쓰던 글을 저장하고 옮겨 가는 일은 그 창이 한다(pages/MdEditorWindowPage.tsx).
export interface MdOpenMsg { type: 'md-open'; key: string; name: string }

let win: Window | null = null;
/** 그 창이 우리 화면을 띄우고 있나 — 닫거나 다른 주소로 가면 false, 새로고침해 다시 인사하면 true */
let here = false;
let send: ((m: MdOpenMsg) => void) | null = null;
/** 보냈지만 아직 그 창이 열지 않은 문서 — 창이 막 뜨는 중이면 통로가 아직 없어 놓칠 수 있다 */
let waiting: MdOpenMsg | null = null;

export function setMdWindow(w: Window | null): void { win = w; here = !!w; waiting = null; }

/** 통로 꽂기 — 돌려준 함수로 뺀다 */
export function connectMdWindow(post: (m: MdOpenMsg) => void): () => void {
  send = post;
  return () => { if (send === post) send = null; };
}

/** 떠 있는 창에 연다. 창이 없으면 false — 부른 쪽이 오른쪽 칸에 연다 */
export function openInMdWindow(key: string, name: string): boolean {
  if (!win || win.closed || !here || !send) return false;
  waiting = { type: 'md-open', key, name };
  send(waiting);
  try { win.focus(); } catch { /* 앞으로 못 꺼내도 내용은 바뀐다 */ }
  return true;
}

/** 창이 이 문서로 인사했다 — 그 사이 다른 문서를 골랐으면 다시 보낸다 */
export function mdWindowHello(key: string): void {
  here = !!win;
  if (!waiting) return;
  if (waiting.key === key) waiting = null;
  else send?.(waiting);
}

export function mdWindowGone(): void { here = false; waiting = null; }

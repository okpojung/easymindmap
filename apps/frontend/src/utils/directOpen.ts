// 노드 바로 열기 (2027-01-02) — 표식 종류와 "지금 누른 것이 열기인가" 판정. 화면 없이 시험할 수 있게 떼어 둔다.
//
//   · 표식은 저장하지 않는다. `clickAction`·`loginSiteId`·링크로 그때그때 정한다 —
//     표시와 동작이 어긋나지 않는다.
//   · 열 수 있는 주소는 http/https 뿐이다 (packages/emm-parser/src/login-link.ts).
import { firstHttpLink } from '@emm/login-link';

export type DirectOpenKind = 'site' | 'login';

interface OpenableNode {
  clickAction?: 'open';
  loginSiteId?: string;
  links?: { url: string }[];
}

/** 바로 열기를 켤 수 있는 노드인가 — 로그인 사이트가 이어졌거나 http/https 링크가 있다 */
export function canDirectOpen(n: OpenableNode | null | undefined): boolean {
  return !!n && (!!n.loginSiteId || !!firstHttpLink(n.links));
}

/** 노드 모서리 표식 — 바로 열기가 켜진 노드만. 태그가 아니다 */
export function directOpenKind(n: OpenableNode | null | undefined): DirectOpenKind | null {
  if (!n || n.clickAction !== 'open') return null;
  if (n.loginSiteId) return 'login';
  return firstHttpLink(n.links) ? 'site' : null;
}

/** 누르기 한 번의 사정 — 캔버스가 모아서 넘긴다 */
export interface ClickSituation {
  kind: DirectOpenKind | null;
  /** 전체 스위치 '클릭으로 열기' */
  enabled: boolean;
  /** MouseEvent.button — 왼쪽(0)만 */
  button: number;
  /** MouseEvent.detail — 더블클릭의 두 번째 누름은 2 */
  detail: number;
  /** Ctrl·⌘·Shift·Alt 를 누른 채 — 열지 않고 고른다 */
  modifier: boolean;
  /** 누른 뒤 끌었다 (노드 이동·화면 이동·두 손가락) */
  moved: boolean;
  /** 터치로 길게 눌렀다 (메뉴) */
  longPressed: boolean;
  /** 누르는 순간 글자를 고치던 중 — 첫 누름은 편집을 끝내는 것이다 */
  wasEditing: boolean;
  /** 연결선·스타일 붓·태그 붓·중심주제 배치 모드 */
  toolActive: boolean;
  /** 여러 노드를 고른 상태 */
  multiSelected: boolean;
  /** 기본 편집기(임베드) — 누르기는 늘 선택이다 */
  basic: boolean;
}

export function shouldDirectOpen(s: ClickSituation): boolean {
  return s.kind !== null && s.enabled && s.button === 0 && s.detail <= 1
    && !s.modifier && !s.moved && !s.longPressed && !s.wasEditing
    && !s.toolActive && !s.multiSelected && !s.basic;
}

/**
 * 노드를 연다. **누른 처리 안에서 바로(동기)** 부른다 — 늦추면 브라우저가 팝업으로 막는다.
 * 로그인 사이트는 Pro 가 먼저 맡고, 맡지 않으면 링크를 연다. 열 것이 없으면 false.
 */
export function openNodeTarget(
  n: OpenableNode,
  openLoginSite: (p: { siteId: string; fallbackUrl?: string }) => boolean,
  openTab: (url: string) => void = (url) => { window.open(url, '_blank', 'noopener,noreferrer'); },
): boolean {
  const url = firstHttpLink(n.links);
  if (n.loginSiteId && openLoginSite({ siteId: n.loginSiteId, ...(url ? { fallbackUrl: url } : {}) })) return true;
  if (!url) return false;
  openTab(url);
  return true;
}

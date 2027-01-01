// ⚠️ 자동 복사본 — 직접 고치지 마세요.
// 원본: packages/emm-parser/src/login-link.ts
// 갱신: cd apps/api && npm run sync:emm  (CI 가 어긋남을 검사한다)
// 왜 복사하는지는 apps/api/scripts/sync-emm-parser.mjs 머리말 참조.

// 로그인 사이트 연결(`loginSiteId`)과 노드 바로 열기(`clickAction`)의 공통 규칙 (2027-01-02).
//
// `loginSiteId` 는 로그인 보관함 사이트의 연결 번호다. 비밀은 아니지만 **맵 밖으로 내보내지 않는다** —
// HTML·ZIP·암호화 파일, 공개 맵 응답, 템플릿, 다른 맵에 붙이기. Cloud 저장·버전·협업과
// Solo/Drive 앱의 저장에서는 남는다. 그래서 내보내기 함수의 기본값은 "뺀다" 이고 저장 쪽만 켠다.

/** 바로 열 수 있는 주소인가 — http/https 만. `javascript:`·`data:`·`file:` 등은 거절한다 */
export function isHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const s = raw.trim();
  if (!/^https?:\/\/[^\s/?#]/i.test(s)) return false;
  try {
    const p = new URL(s).protocol;
    return p === 'http:' || p === 'https:';
  } catch {
    return false;
  }
}

/** 노드의 첫 http/https 링크 주소 (없으면 null) */
export function firstHttpLink(links: unknown): string | null {
  if (!Array.isArray(links)) return null;
  for (const l of links) {
    const url = (l as { url?: unknown } | null)?.url;
    if (isHttpUrl(url)) return url.trim();
  }
  return null;
}

function strip(v: unknown): unknown {
  if (Array.isArray(v)) {
    let out: unknown[] = v;
    for (let i = 0; i < v.length; i++) {
      const y = strip(v[i]);
      if (y === v[i]) continue;
      if (out === v) out = v.slice();
      out[i] = y;
    }
    return out;
  }
  if (!v || typeof v !== 'object') return v;
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) return v; // Blob·Date 등은 그대로
  const src = v as Record<string, unknown>;
  let out = src;
  for (const k of Object.keys(src)) {
    if (k === 'loginSiteId') continue;
    const y = strip(src[k]);
    if (y === src[k]) continue;
    if (out === src) out = { ...src };
    out[k] = y;
  }
  if ('loginSiteId' in src) {
    if (out === src) out = { ...src };
    delete out.loginSiteId;
    // 연결만 있고 링크가 없던 노드는 밖에서는 열 것이 없다 — 표식도 바로 열기도 없앤다
    if (!firstHttpLink(src.links)) delete out.clickAction;
  }
  return out;
}

/**
 * 맵·문서·노드 어디에 있든 `loginSiteId` 를 뺀 것을 돌려준다. 원본은 바꾸지 않고,
 * 뺄 것이 없으면 **같은 객체**를 그대로 돌려준다.
 */
export function stripLoginLinks<T>(value: T): T {
  return strip(value) as T;
}

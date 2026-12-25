// Google 계정 연결 (Google Identity Services 토큰 방식).
//  - 권한은 drive.file 하나: 이 앱이 만든 파일과 사용자가 이 앱으로 연 파일만 다룬다.
//  - 토큰은 메모리에만 둔다(localStorage·IndexedDB에 저장하지 않음). 새로고침하면 다시 연결한다.
//  - Google 로그인 창은 사용자 클릭 처리 안에서만 띄울 수 있으므로 connect() 는 클릭에서 바로 부른다.

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const GIS_SRC = 'https://accounts.google.com/gsi/client';

interface TokenResponse { access_token?: string; expires_in?: number | string; scope?: string; error?: string; error_description?: string }
interface TokenClient { requestAccessToken(o?: { prompt?: string; hint?: string }): void }
interface Gis {
  accounts: { oauth2: {
    initTokenClient(o: { client_id: string; scope: string; callback: (r: TokenResponse) => void; error_callback?: (e: { type?: string; message?: string }) => void }): TokenClient;
    hasGrantedAllScopes(r: TokenResponse, ...scopes: string[]): boolean;
    revoke(token: string, done?: () => void): void;
  } };
}

export interface DriveToken { value: string; expiresAt: number }
export interface DriveAuth {
  /** 유효한 토큰. 없거나 만료 직전이면 undefined */
  token(): string | undefined;
  connected(): boolean;
  /** 클릭 처리 안에서 부른다. 이미 연결돼 있으면 바로 끝난다. */
  connect(): Promise<void>;
  disconnect(): void;
  /** 401 응답을 받으면 토큰을 버린다(다음 작업에서 다시 연결) */
  invalidate(): void;
  subscribe(fn: () => void): () => void;
}

export class DriveAuthError extends Error {
  constructor(message: string, readonly code: 'not-connected' | 'cancelled' | 'unavailable' | 'denied') { super(message); this.name = 'DriveAuthError'; }
}

export function createGisAuth(clientId: string, now: () => number = Date.now): DriveAuth {
  let current: DriveToken | undefined, client: TokenClient | undefined, pending: { resolve: () => void; reject: (e: Error) => void } | undefined;
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach(fn => fn());
  const gis = () => (globalThis as { google?: Gis }).google;
  function ensureClient(): TokenClient | undefined {
    if (client) return client;
    const g = gis(); if (!g) return undefined;
    client = g.accounts.oauth2.initTokenClient({
      client_id: clientId, scope: DRIVE_SCOPE,
      callback: r => {
        const p = pending; pending = undefined;
        if (r.error || !r.access_token) { p?.reject(new DriveAuthError(r.error === 'access_denied' ? 'Google Drive 권한을 허용하지 않았습니다.' : 'Google 연결에 실패했습니다.', 'denied')); return; }
        if (!g.accounts.oauth2.hasGrantedAllScopes(r, DRIVE_SCOPE)) { p?.reject(new DriveAuthError('Google Drive 파일 권한에 동의해야 저장할 수 있습니다.', 'denied')); return; }
        current = { value: r.access_token, expiresAt: now() + Math.max(60, Number(r.expires_in) || 3600) * 1000 };
        notify(); p?.resolve();
      },
      error_callback: e => {
        const p = pending; pending = undefined;
        p?.reject(new DriveAuthError(e?.type === 'popup_closed' ? 'Google 연결 창을 닫았습니다.' : e?.type === 'popup_failed_to_open' ? 'Google 연결 창을 열지 못했습니다. 팝업 차단을 확인해 주세요.' : 'Google 연결을 완료하지 못했습니다.', 'cancelled'));
      },
    });
    return client;
  }
  // 스크립트는 미리 읽어 두어야 클릭 순간에 바로 로그인 창을 띄울 수 있다. 아직 읽는 중에 눌렀다면 끝날 때까지 잠시 기다린다
  // (클릭 직후 몇 초 안에는 로그인 창을 열 수 있다).
  let ready: Promise<void> = Promise.resolve();
  if (typeof document !== 'undefined' && !gis()) {
    ready = new Promise<void>((resolve, reject) => {
      const done = () => { ensureClient(); notify(); resolve(); };
      const existing = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SRC}"]`);
      const s = existing ?? document.createElement('script');
      s.addEventListener('load', done, { once: true });
      s.addEventListener('error', () => reject(new DriveAuthError('Google 연결 스크립트를 불러오지 못했습니다. 네트워크를 확인해 주세요.', 'unavailable')), { once: true });
      if (!existing) { s.src = GIS_SRC; s.async = true; document.head.append(s); }
      globalThis.setTimeout(() => reject(new DriveAuthError('Google 연결 준비가 오래 걸립니다. 잠시 후 다시 눌러 주세요.', 'unavailable')), 8000);
    });
    ready.catch(() => undefined); // 아직 아무도 기다리지 않을 때의 미처리 거부 방지
  }
  const request = (c: TokenClient) => {
    pending?.reject(new DriveAuthError('새 연결 요청으로 바뀌었습니다.', 'cancelled'));
    return new Promise<void>((resolve, reject) => { pending = { resolve, reject }; c.requestAccessToken({ prompt: current ? '' : undefined }); });
  };
  return {
    token() { return current && current.expiresAt - 60_000 > now() ? current.value : undefined; },
    connected() { return !!this.token(); },
    connect() {
      if (this.token()) return Promise.resolve();
      const c = ensureClient();
      if (c) return request(c);
      return ready.then(() => {
        const c2 = ensureClient();
        if (!c2) throw new DriveAuthError('Google 연결 준비 중입니다. 잠시 후 다시 눌러 주세요.', 'unavailable');
        return request(c2);
      });
    },
    disconnect() {
      const t = current?.value; current = undefined; notify();
      if (t) gis()?.accounts.oauth2.revoke(t);
    },
    invalidate() { if (current) { current = undefined; notify(); } },
    subscribe(fn) { listeners.add(fn); return () => { listeners.delete(fn); }; },
  };
}

/** 테스트·미리보기용: 고정 토큰 */
export function staticAuth(value = 'test-token'): DriveAuth {
  let token: string | undefined = value; const listeners = new Set<() => void>();
  return {
    token: () => token, connected: () => !!token,
    connect: async () => { token = value; listeners.forEach(f => f()); },
    disconnect: () => { token = undefined; listeners.forEach(f => f()); },
    invalidate: () => { token = undefined; listeners.forEach(f => f()); },
    subscribe: fn => { listeners.add(fn); return () => { listeners.delete(fn); }; },
  };
}

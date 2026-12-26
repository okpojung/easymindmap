// Baro app (바로앱+) WebView bridge — 2026-12-26.
//
// The app shows EasyMindMap in its left screen and can sign it in with the phone number verified
// by its ARS call. When it does, it injects `window.__baroApp = { accounts: n }` (the number of
// EasyMindMap accounts that phone may use) before the page loads, and registers a JavaScript
// handler `baroAccountSwitch`. Outside the app nothing here is defined and the web behaves as before.
//
//   accounts <= 1 → the logout item is hidden (the app would sign the same account in again)
//   accounts >= 2 → logout asks the app to show its account list instead of a bare login screen

type Bridge = { accounts?: unknown };
type InAppWebView = { callHandler?: (name: string, ...args: unknown[]) => unknown };

function bridge(): { accounts: number; call: NonNullable<InAppWebView['callHandler']> } | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { __baroApp?: Bridge; flutter_inappwebview?: InAppWebView };
  const n = w.__baroApp?.accounts;
  const call = w.flutter_inappwebview?.callHandler;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || typeof call !== 'function') return null;
  return { accounts: n, call: call.bind(w.flutter_inappwebview) };
}

/** Accounts the Baro app can sign in to, or null when not running inside the app's auto sign-in. */
export function baroAppAccounts(): number | null {
  return bridge()?.accounts ?? null;
}

/** Ask the app to show its account list. Returns false when not inside the app. */
export function baroAppSwitchAccount(): boolean {
  const b = bridge();
  if (!b || b.accounts < 2) return false;
  try { void Promise.resolve(b.call('baroAccountSwitch')).catch(() => {}); return true; }
  catch { return false; }
}

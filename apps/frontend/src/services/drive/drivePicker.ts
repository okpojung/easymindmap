// Google Drive 선택 창(Google Picker) — 저장할 폴더 / 링크로 붙일 파일을 사용자가 직접 고른다.
// drive.file 권한: 고른 항목만 이 앱이 다룰 수 있다(Drive 전체를 읽지 않는다).
const API_SRC = 'https://apis.google.com/js/api.js';

export interface PickerDoc { id: string; name?: string; mimeType?: string; url?: string; sizeBytes?: number | string; parentId?: string }
type G = {
  gapi?: { load(name: string, o: { callback: () => void; onerror?: () => void }): void };
  google?: { picker?: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
};
let loading: Promise<void> | undefined;
function load(): Promise<void> {
  const g = globalThis as G;
  if (g.google?.picker) return Promise.resolve();
  return loading ??= new Promise<void>((resolve, reject) => {
    const fail = () => { loading = undefined; reject(new Error('Google Drive 선택 창을 불러오지 못했습니다.')); };
    const ready = () => g.gapi!.load('picker', { callback: () => resolve(), onerror: fail });
    if (g.gapi) { ready(); return; }
    const s = document.createElement('script'); s.src = API_SRC; s.async = true;
    s.onload = ready; s.onerror = fail;
    document.head.append(s);
  });
}

export interface DrivePickerConfig { apiKey: string; appId: string }
export function pickerAvailable(c: DrivePickerConfig) { return !!(c.apiKey && c.appId); }

/**
 * 폴더 하나 고르기. 탭: 내 드라이브 / 공유 드라이브. 공유 드라이브 맨 위(드라이브 자체)는 Google 제한으로
 * 고를 수 없어서 그 안의 폴더를 골라야 한다. 취소하면 undefined.
 */
export async function pickDriveFolder(c: DrivePickerConfig, token: string, title: string): Promise<PickerDoc | undefined> {
  await load();
  const p = (globalThis as G).google!.picker!;
  const mine = new p.DocsView(p.ViewId.FOLDERS).setIncludeFolders(true).setSelectFolderEnabled(true).setMimeTypes('application/vnd.google-apps.folder').setOwnedByMe(true).setMode(p.DocsViewMode.LIST);
  const shared = new p.DocsView(p.ViewId.FOLDERS).setIncludeFolders(true).setSelectFolderEnabled(true).setMimeTypes('application/vnd.google-apps.folder').setEnableDrives(true).setMode(p.DocsViewMode.LIST);
  return new Promise(resolve => {
    new p.PickerBuilder()
      .addView(mine).addView(shared)
      .enableFeature(p.Feature.SUPPORT_DRIVES)
      .setOAuthToken(token).setDeveloperKey(c.apiKey).setAppId(c.appId)
      .setLocale('ko').setTitle(title)
      .setCallback((d: { action: string; docs?: PickerDoc[] }) => {
        if (d.action === p.Action.PICKED) resolve(d.docs?.[0]);
        else if (d.action === p.Action.CANCEL) resolve(undefined);
      })
      .build().setVisible(true);
  });
}

/**
 * 파일 고르기. 탭: 내 드라이브(공유받은 파일 포함) / 공유 드라이브. 취소하면 빈 배열.
 * 기본은 여러 개 선택 — `single` 이면 하나만, `mimeTypes`(쉼표로 구분)를 주면 그 형식만 보인다.
 */
export async function pickDriveFiles(c: DrivePickerConfig, token: string, title: string, opts: { single?: boolean; mimeTypes?: string } = {}): Promise<PickerDoc[]> {
  await load();
  const p = (globalThis as G).google!.picker!;
  const mine = new p.DocsView(p.ViewId.DOCS).setIncludeFolders(true).setSelectFolderEnabled(false).setMode(p.DocsViewMode.LIST);
  const shared = new p.DocsView(p.ViewId.DOCS).setIncludeFolders(true).setSelectFolderEnabled(false).setEnableDrives(true).setMode(p.DocsViewMode.LIST);
  if (opts.mimeTypes) { mine.setMimeTypes(opts.mimeTypes); shared.setMimeTypes(opts.mimeTypes); }
  return new Promise(resolve => {
    const builder = new p.PickerBuilder()
      .addView(mine).addView(shared)
      .enableFeature(p.Feature.SUPPORT_DRIVES);
    if (!opts.single) builder.enableFeature(p.Feature.MULTISELECT_ENABLED);
    builder
      .setOAuthToken(token).setDeveloperKey(c.apiKey).setAppId(c.appId)
      .setLocale('ko').setTitle(title)
      .setCallback((d: { action: string; docs?: PickerDoc[] }) => {
        if (d.action === p.Action.PICKED) resolve(d.docs ?? []);
        else if (d.action === p.Action.CANCEL) resolve([]);
      })
      .build().setVisible(true);
  });
}
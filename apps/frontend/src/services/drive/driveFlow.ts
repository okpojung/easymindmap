// Google Drive 연동 흐름 — 맵을 HTML 로 Drive 에 저장 / Drive 파일을 첨부 링크로 붙이기.
//  - 토큰은 탭 메모리에만 둔다(서버·localStorage 에 저장하지 않음). 새로고침하면 다시 연결한다.
//  - 저장 폴더(id·이름)만 이 브라우저에 기억한다 — 파일 내용이나 토큰이 아니다.
//  - Google 로그인 창은 클릭 처리 안에서만 열리므로 connect() 는 클릭 핸들러에서 동기로 부른다.
import type { SampleMap } from '@/editor/__samples__/types';
import { tr } from '@/i18n';
import { withHtmlAssetExport } from '@/components/ui/htmlAssetExportDialog';
import type { HtmlExportView } from '@/export/htmlAssetExport';
import type { ExportPackage } from '@/export/exportHtml';
import { createGisAuth, DriveAuthError, type DriveAuth } from './driveAuth';
import { DriveApi, DriveError } from './driveApi';
import { pickDriveFiles, pickDriveFolder, type PickerDoc } from './drivePicker';
import { DRIVE_APP_ID, DRIVE_CLIENT_ID, DRIVE_PICKER_KEY, driveConfigured } from './driveConfig';

export { driveConfigured };
export interface DriveFolder { id: string; name: string }
export type Notify = (text: string) => void;

const FOLDER_KEY = 'emm.drive.exportFolder';
let auth: DriveAuth | undefined;
let api: DriveApi | undefined;
export function driveAuth(): DriveAuth { return auth ??= createGisAuth(DRIVE_CLIENT_ID); }
/** Drive 메뉴가 있는 화면이 열릴 때 부른다 — Google 스크립트를 미리 읽어 첫 클릭에 바로 연결 창이 뜨게 한다. */
export function warmUpDrive(): void { if (driveConfigured()) driveAuth(); }
function driveApi(): DriveApi { return api ??= new DriveApi(driveAuth()); }

export function rememberedDriveFolder(): DriveFolder | undefined {
  try {
    const v = JSON.parse(localStorage.getItem(FOLDER_KEY) || 'null') as Partial<DriveFolder> | null;
    return v && typeof v.id === 'string' && typeof v.name === 'string' && v.id ? { id: v.id, name: v.name } : undefined;
  } catch { return undefined; }
}
function remember(f: DriveFolder | undefined) {
  try { if (f) localStorage.setItem(FOLDER_KEY, JSON.stringify(f)); else localStorage.removeItem(FOLDER_KEY); } catch { /* 저장소 사용 불가 */ }
}

export function driveErrorText(e: unknown): string {
  if (e instanceof DriveAuthError || e instanceof DriveError) return e.message;
  return e instanceof Error && e.message ? e.message : tr('io.drive.failedShort');
}

/** 클릭 핸들러 안에서 동기로 불러야 한다 (Google 로그인 팝업). */
function connect(): Promise<void> { return driveAuth().connect(); }

async function chooseFolder(): Promise<DriveFolder | undefined> {
  const token = driveAuth().token();
  if (!token) throw new DriveAuthError(tr('io.drive.notConnected'), 'not-connected');
  const doc = await pickDriveFolder({ apiKey: DRIVE_PICKER_KEY, appId: DRIVE_APP_ID }, token, tr('io.drive.pickFolderTitle'));
  if (!doc) return undefined;
  const folder = { id: doc.id, name: doc.name || tr('io.drive.folderUnnamed') };
  remember(folder);
  return folder;
}

/** 저장 폴더 바꾸기 (파일 메뉴 항목). 클릭에서 바로 부른다. */
export function changeDriveFolder(notify: Notify): void {
  if (!driveConfigured()) { notify(tr('io.drive.noConfig')); return; }
  const connecting = connect();
  void (async () => {
    try {
      await connecting;
      const f = await chooseFolder();
      if (f) notify(tr('io.drive.folderSet', { name: f.name }));
    } catch (e) { notify(driveErrorText(e)); }
  })();
}

/** 내보낸 파일을 폴더에 올린다. 같은 이름의 앱 파일이 있으면 새 버전으로 덮어쓴다(Drive 버전 기록에서 되돌릴 수 있다). */
export async function uploadToDriveFolder(pkg: ExportPackage, folder: DriveFolder, client: DriveApi = driveApi()): Promise<{ name: string; updated: boolean }> {
  const mime = (pkg.blob.type || 'text/html').split(';')[0];
  try {
    const existing = await client.findInFolder(pkg.fileName, folder.id);
    if (existing) {
      if (existing.capabilities?.canEdit === false) throw new DriveError(tr('io.drive.cannotOverwrite'), 403);
      await client.upload(pkg.blob, { id: existing.id }, mime);
      return { name: pkg.fileName, updated: true };
    }
    await client.upload(pkg.blob, { name: pkg.fileName, parent: folder.id }, mime);
    return { name: pkg.fileName, updated: false };
  } catch (e) {
    if (e instanceof DriveError && (e.status === 404 || e.status === 403)) {
      // 기억해 둔 폴더가 없어졌거나 쓸 권한이 없다 → 다음에 다시 고르게 한다
      remember(undefined);
      throw new DriveError(tr('io.drive.folderLost', { name: folder.name }), e.status);
    }
    throw e;
  }
}

/** 맵을 (암호화) HTML 로 내보내 Drive 폴더에 저장 — 첨부 포함 방식은 기존 내보내기 창에서 고른다. 클릭에서 바로 부른다. */
export function exportMapToDrive(o: { map: SampleMap; view: HtmlExportView; encrypted: boolean; notify: Notify }): void {
  if (!driveConfigured()) { o.notify(tr('io.drive.noConfig')); return; }
  const connecting = connect();
  void (async () => {
    try {
      await connecting;
      const folder = rememberedDriveFolder() ?? await chooseFolder();
      if (!folder) return;
      o.notify(tr('io.drive.target', { name: folder.name }));
      await withHtmlAssetExport({
        map: o.map, view: o.view, protected: o.encrypted, initialMode: 'all',
        deliver: async (pkg) => {
          if (!driveAuth().connected()) throw new DriveAuthError(tr('io.drive.expired'), 'not-connected');
          const r = await uploadToDriveFolder(pkg, folder);
          o.notify(tr(r.updated ? 'io.drive.savedNewVersion' : 'io.drive.saved', { name: r.name, folder: folder.name }));
        },
      });
    } catch (e) { o.notify(driveErrorText(e)); }
  })();
}

// ── Drive 에서 맵 파일 열기 (새 맵 > Google Drive에서 열기) ─────────────────────────────
export type DriveImportKind = 'md' | 'html' | 'zip';
/** 열 수 있는 형식 — 이름(확장자)으로 정한다. 그 밖은 undefined */
export function driveImportKind(name: string): DriveImportKind | undefined {
  if (/\.zip$/i.test(name)) return 'zip';
  if (/\.html?$/i.test(name)) return 'html';
  if (/\.(md|markdown|txt)$/i.test(name)) return 'md';
  return undefined;
}
const OPEN_LIMIT = 144 * 1024 * 1024; // 문서함 ZIP 불러오기 한도와 같다
const OPEN_MIME = [
  'text/html', 'application/zip', 'application/x-zip-compressed', 'application/octet-stream',
  'text/markdown', 'text/x-markdown', 'text/plain', 'application/vnd.google-apps.folder',
].join(',');

/** Picker 에서 고른 파일을 내려받아 File 로 만든다 — 이후는 컴퓨터에서 고른 파일과 같은 불러오기 길을 탄다. */
export async function fetchDriveFile(doc: PickerDoc, client: DriveApi = driveApi()): Promise<{ file: File; kind: DriveImportKind }> {
  const name = doc.name || doc.id;
  const kind = driveImportKind(name);
  if (!kind) throw new DriveError(tr('io.drive.openUnsupported'), 0);
  const declared = Number(doc.sizeBytes);
  if (Number.isFinite(declared) && declared > OPEN_LIMIT) throw new DriveError(tr('io.drive.openTooLarge'), 0);
  const bytes = await client.download(doc.id);
  if (bytes.byteLength > OPEN_LIMIT) throw new DriveError(tr('io.drive.openTooLarge'), 0);
  const type = kind === 'zip' ? 'application/zip' : kind === 'html' ? 'text/html' : 'text/markdown';
  return { file: new File([bytes], name, { type }), kind };
}

/** 클릭 흐름 안에서 부른다(Google 로그인 팝업). 취소하면 undefined. */
export function pickDriveMapFile(): Promise<{ file: File; kind: DriveImportKind } | undefined> {
  if (!driveConfigured()) return Promise.reject(new Error(tr('io.drive.noConfig')));
  const connecting = connect();
  return (async () => {
    await connecting;
    const token = driveAuth().token();
    if (!token) throw new DriveAuthError(tr('io.drive.notConnected'), 'not-connected');
    const docs = await pickDriveFiles({ apiKey: DRIVE_PICKER_KEY, appId: DRIVE_APP_ID }, token, tr('io.drive.openTitle'), { single: true, mimeTypes: OPEN_MIME });
    return docs[0] ? fetchDriveFile(docs[0]) : undefined;
  })();
}

export interface DriveLinkItem { name: string; url: string; size?: number }
/** Drive 에서 파일을 골라 링크 정보로 돌려준다 — 취소하면 빈 배열. 클릭에서 바로 부른다. */
export function pickDriveLinks(): Promise<DriveLinkItem[]> {
  if (!driveConfigured()) return Promise.reject(new Error(tr('io.drive.noConfig')));
  const connecting = connect();
  return (async () => {
    await connecting;
    const token = driveAuth().token();
    if (!token) throw new DriveAuthError(tr('io.drive.notConnected'), 'not-connected');
    const docs = await pickDriveFiles({ apiKey: DRIVE_PICKER_KEY, appId: DRIVE_APP_ID }, token, tr('io.drive.pickFilesTitle'));
    return docs.map(driveDocToLink);
  })();
}

export function driveDocToLink(d: PickerDoc): DriveLinkItem {
  const size = Number(d.sizeBytes);
  const url = d.url && /^https:\/\/(drive|docs)\.google\.com\//.test(d.url) ? d.url : `https://drive.google.com/file/d/${encodeURIComponent(d.id)}/view`;
  return { name: d.name || d.id, url, ...(Number.isFinite(size) && size > 0 ? { size } : {}) };
}
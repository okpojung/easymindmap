// Google Drive API v3 최소 클라이언트 — 맵 파일(.emm.html) 하나를 읽고 쓴다.
// 첨부·사진은 맵 파일 안에 들어 있으므로(A 방식) Drive 에는 파일 하나만 오간다.
// 서버를 거치지 않고 브라우저에서 googleapis.com 으로 바로 요청한다.
import { DriveAuthError, type DriveAuth } from './driveAuth';

const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
export const DRIVE_FIELDS = 'id,name,mimeType,size,modifiedTime,sha256Checksum,parents,driveId,trashed,capabilities(canEdit),webViewLink';
export const DRIVE_FOLDER_NAME = 'EasyMindMap';
export const FOLDER_MIME = 'application/vnd.google-apps.folder';

export interface DriveFile {
  id: string; name: string; mimeType?: string; size?: string; modifiedTime?: string; sha256Checksum?: string;
  parents?: string[]; trashed?: boolean; capabilities?: { canEdit?: boolean; canAddChildren?: boolean }; webViewLink?: string; createdTime?: string; driveId?: string;
}
export interface DriveUser { displayName?: string; emailAddress?: string; photoLink?: string }
export class DriveError extends Error {
  constructor(message: string, readonly status: number) { super(message); this.name = 'DriveError'; }
}

type Fetch = typeof fetch;
const q = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

export class DriveApi {
  constructor(private readonly auth: DriveAuth, private readonly http: Fetch = (input, init) => fetch(input, init)) {}

  private async call(url: string, init: RequestInit = {}, raw = false): Promise<Response> {
    const token = this.auth.token();
    if (!token) throw new DriveAuthError('Google 계정이 연결되어 있지 않습니다. 파일 메뉴에서 Google 연결 후 다시 시도해 주세요.', 'not-connected');
    const headers = new Headers(init.headers); headers.set('Authorization', 'Bearer ' + token);
    const res = await this.http(url, { ...init, headers });
    if (res.status === 401) { this.auth.invalidate(); throw new DriveAuthError('Google 연결이 만료되었습니다. 파일 메뉴에서 Google 연결 후 다시 시도해 주세요.', 'not-connected'); }
    if (!res.ok && !raw) throw new DriveError(await describe(res), res.status);
    return res;
  }

  async get(id: string): Promise<DriveFile> {
    const res = await this.call(`${API}/${encodeURIComponent(id)}?fields=${encodeURIComponent(DRIVE_FIELDS)}&supportsAllDrives=true`);
    return res.json();
  }
  /** 연결된 Google 계정(이름·이메일·사진) — drive.file 권한으로 읽을 수 있는 Drive about 정보 */
  async about(): Promise<DriveUser> {
    const res = await this.call(`https://www.googleapis.com/drive/v3/about?fields=${encodeURIComponent('user(displayName,emailAddress,photoLink)')}`);
    return ((await res.json()) as { user?: DriveUser }).user ?? {};
  }
  async download(id: string): Promise<ArrayBuffer> {
    const res = await this.call(`${API}/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`);
    return res.arrayBuffer();
  }
  /** drive.file 권한으로 볼 수 있는 맵 파일(이 앱이 만들었거나 이 앱으로 연 파일)만 나온다 */
  async listMaps(): Promise<DriveFile[]> {
    const query = `trashed = false and name contains '.emm.html'`;
    const res = await this.call(`${API}?q=${encodeURIComponent(query)}&orderBy=${encodeURIComponent('modifiedTime desc')}&pageSize=100&corpora=allDrives&fields=${encodeURIComponent('files(' + DRIVE_FIELDS + ')')}&includeItemsFromAllDrives=true&supportsAllDrives=true`);
    const body = await res.json() as { files?: DriveFile[] };
    return (body.files ?? []).filter(f => /\.emm\.html$/i.test(f.name) && !f.trashed);
  }
  /** 이 앱이 볼 수 있는 폴더와 맵 파일 전체 (drive.file: 이 앱이 만들었거나, 이 앱으로 열었거나, Drive 선택 창에서 고른 것) */
  async listTree(): Promise<DriveFile[]> {
    const query = `trashed = false and (mimeType = '${FOLDER_MIME}' or name contains '.emm.html')`;
    const fields = 'nextPageToken,files(id,name,mimeType,size,createdTime,modifiedTime,parents,driveId,trashed,capabilities(canEdit,canAddChildren))';
    const out: DriveFile[] = []; let page = '';
    for (let i = 0; i < 20; i++) {
      const res = await this.call(`${API}?q=${encodeURIComponent(query)}&pageSize=1000&corpora=allDrives&fields=${encodeURIComponent(fields)}&includeItemsFromAllDrives=true&supportsAllDrives=true${page ? '&pageToken=' + encodeURIComponent(page) : ''}`);
      const body = await res.json() as { files?: DriveFile[]; nextPageToken?: string };
      out.push(...(body.files ?? []).filter(f => !f.trashed && (f.mimeType === FOLDER_MIME || /\.emm\.html$/i.test(f.name))));
      if (!body.nextPageToken) break; page = body.nextPageToken;
    }
    return out;
  }
  /** 공유 드라이브 이름 (읽을 수 없으면 undefined) */
  async driveName(id: string): Promise<string | undefined> {
    try { const res = await this.call(`https://www.googleapis.com/drive/v3/drives/${encodeURIComponent(id)}?fields=name`); return ((await res.json()) as { name?: string }).name; } catch { return undefined; }
  }
  /** 내 드라이브 최상위 폴더 ID (경로 표시용). 알 수 없으면 undefined */
  async rootId(): Promise<string | undefined> {
    try { const res = await this.call(`${API}/root?fields=id`); return ((await res.json()) as { id?: string }).id; } catch { return undefined; }
  }
  /** 폴더 안의 같은 이름 파일(이 앱이 만들었거나 사용자가 고른 것만 보인다 — drive.file). 없으면 undefined */
  async findInFolder(name: string, folderId: string): Promise<DriveFile | undefined> {
    const query = `trashed = false and name = '${q(name)}' and '${q(folderId)}' in parents`;
    const res = await this.call(`${API}?q=${encodeURIComponent(query)}&pageSize=1&corpora=allDrives&fields=${encodeURIComponent('files(' + DRIVE_FIELDS + ')')}&includeItemsFromAllDrives=true&supportsAllDrives=true`);
    return ((await res.json()) as { files?: DriveFile[] }).files?.[0];
  }
  /** 폴더 이름·쓰기 가능 여부 확인 — 저장 전에 기억해 둔 폴더가 아직 쓸 수 있는지 본다 */
  async folderInfo(id: string): Promise<DriveFile> { return this.get(id); }  async createFolder(name: string, parent: string): Promise<DriveFile> {
    const res = await this.call(`${API}?fields=${encodeURIComponent('id,name,mimeType,parents,createdTime,modifiedTime,capabilities(canEdit,canAddChildren)')}&supportsAllDrives=true`, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({ name, mimeType: FOLDER_MIME, parents: [parent] }) });
    return res.json();
  }
  /** 내 드라이브 아래 'EasyMindMap' 폴더(이 앱이 만든 것)를 찾고, 없으면 만든다 */
  async ensureFolder(): Promise<string> {
    const query = `trashed = false and mimeType = '${FOLDER_MIME}' and name = '${q(DRIVE_FOLDER_NAME)}' and 'root' in parents`;
    const res = await this.call(`${API}?q=${encodeURIComponent(query)}&pageSize=1&spaces=drive&fields=files(id)`);
    const found = (await res.json() as { files?: { id: string }[] }).files?.[0]?.id;
    if (found) return found;
    const made = await this.call(`${API}?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({ name: DRIVE_FOLDER_NAME, mimeType: FOLDER_MIME, parents: ['root'] }) });
    return (await made.json() as { id: string }).id;
  }
  /** 새 파일 만들기(id 없음) 또는 기존 파일 내용 바꾸기. 크기와 관계없이 재개 가능한 업로드 한 번으로 보낸다. */
  async upload(blob: Blob, target: { id: string } | { name: string; parent?: string }, mime = 'text/html'): Promise<DriveFile> {
    const update = 'id' in target;
    const start = await this.call(`${UPLOAD}${update ? '/' + encodeURIComponent(target.id) : ''}?uploadType=resumable&supportsAllDrives=true&fields=${encodeURIComponent(DRIVE_FIELDS)}`, {
      method: update ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(blob.size) },
      body: JSON.stringify(update ? {} : { name: target.name, mimeType: mime, ...(target.parent ? { parents: [target.parent] } : {}) }),
    });
    const location = start.headers.get('Location');
    if (!location) throw new DriveError('Drive 업로드 주소를 받지 못했습니다.', 0);
    const done = await this.call(location, { method: 'PUT', headers: { 'Content-Type': mime }, body: blob });
    return done.json();
  }
}

async function describe(res: Response): Promise<string> {
  let reason = '';
  try { const body = await res.json() as { error?: { message?: string; errors?: { reason?: string }[] } }; reason = body.error?.errors?.[0]?.reason ?? body.error?.message ?? ''; } catch { /* 본문 없음 */ }
  if (res.status === 404) return 'Drive에서 파일을 찾을 수 없습니다. 삭제됐거나 이 앱에 권한이 없는 파일입니다.';
  if (res.status === 403 && /storageQuota/i.test(reason)) return 'Google Drive 저장 공간이 부족합니다.';
  if (res.status === 403 && /rateLimit|userRateLimit/i.test(reason)) return 'Google Drive 요청이 많아 잠시 거절되었습니다. 잠시 후 다시 시도해 주세요.';
  if (res.status === 403) return 'Drive에서 이 파일을 쓸 권한이 없습니다.';
  return `Google Drive 오류 (${res.status}${reason ? ' · ' + reason : ''})`;
}

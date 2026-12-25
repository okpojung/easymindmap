// node scripts/run-vite-test.mjs src/services/drive/driveFlow.test.ts
// Google Drive 저장·링크: 가짜 Drive(fetch) 로 업로드 경로와 링크 변환을 확인한다 (실제 Google 호출 없음).
import { DriveApi, DriveError } from './driveApi';
import { staticAuth } from './driveAuth';
import { driveDocToLink, driveImportKind, fetchDriveFile, uploadToDriveFolder } from './driveFlow';
import type { ExportPackage } from '@/export/exportHtml';

function assert(value: unknown, message: string) { if (!value) throw new Error(message); }
{ const mem = new Map<string, string>(); (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } }; }

interface Call { method: string; url: string; body?: string; auth?: string }
function fakeDrive(opts: { existing?: { id: string; canEdit?: boolean }; failFind?: number }) {
  const calls: Call[] = [];
  const http = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input); const method = (init.method || 'GET').toUpperCase();
    const headers = new Headers(init.headers);
    calls.push({ method, url, body: typeof init.body === 'string' ? init.body : init.body ? '[blob]' : undefined, auth: headers.get('Authorization') ?? undefined });
    const json = (v: unknown, status = 200, h: Record<string, string> = {}) => new Response(JSON.stringify(v), { status, headers: h });
    if (method === 'GET' && url.includes('/drive/v3/files?q=')) {
      if (opts.failFind) return json({ error: { message: 'x' } }, opts.failFind);
      return json({ files: opts.existing ? [{ id: opts.existing.id, name: 'a', capabilities: { canEdit: opts.existing.canEdit !== false } }] : [] });
    }
    if (url.includes('uploadType=resumable') && (method === 'POST' || method === 'PATCH')) return new Response('', { status: 200, headers: { Location: 'https://upload.example/session' } });
    if (url === 'https://upload.example/session' && method === 'PUT') return json({ id: 'new-or-updated', name: 'a' });
    return json({}, 404);
  }) as typeof fetch;
  return { calls, client: new DriveApi(staticAuth('tok'), http) };
}
const pkg = (name = '맵.emm.html'): ExportPackage => ({ fileName: name, blob: new Blob(['<html></html>'], { type: 'text/html;charset=utf-8' }), packaged: 0, external: 0 });

// 새 파일: 폴더 안에서 같은 이름을 찾고(없음) 폴더를 부모로 새로 만든다
{
  const { calls, client } = fakeDrive({});
  const r = await uploadToDriveFolder(pkg(), { id: 'folder1', name: '외부공유1' }, client);
  assert(r.updated === false && r.name === '맵.emm.html', 'new file result');
  const find = calls.find(c => c.method === 'GET')!;
  assert(decodeURIComponent(find.url).includes("'folder1' in parents") && decodeURIComponent(find.url).includes("name = '맵.emm.html'"), 'looks up by name in the chosen folder');
  assert(find.url.includes('supportsAllDrives=true') && find.url.includes('includeItemsFromAllDrives=true'), 'shared drives are searched');
  const start = calls.find(c => c.method === 'POST')!;
  const meta = JSON.parse(start.body!);
  assert(meta.parents?.[0] === 'folder1' && meta.name === '맵.emm.html' && meta.mimeType === 'text/html', 'creates in the chosen folder as text/html (no charset)');
  assert(start.auth === 'Bearer tok', 'bearer token only goes to Google calls');
}
// 같은 이름이 있으면 새 버전으로 덮어쓴다 (PATCH, 새 파일을 만들지 않는다)
{
  const { calls, client } = fakeDrive({ existing: { id: 'f9' } });
  const r = await uploadToDriveFolder(pkg(), { id: 'folder1', name: 'x' }, client);
  assert(r.updated === true, 'updated');
  assert(calls.some(c => c.method === 'PATCH' && c.url.includes('/upload/drive/v3/files/f9')), 'patches the existing file');
  assert(!calls.some(c => c.method === 'POST'), 'no duplicate file is created');
}
// 편집 권한이 없는 같은 이름 파일은 덮어쓰지 않고 안내한다
{
  const { calls, client } = fakeDrive({ existing: { id: 'ro', canEdit: false } });
  let err: unknown; try { await uploadToDriveFolder(pkg(), { id: 'folder1', name: 'x' }, client); } catch (e) { err = e; }
  assert(err instanceof DriveError, 'read-only same name rejected');
  assert(!calls.some(c => c.method === 'PATCH' || c.method === 'POST'), 'nothing written');
}
// 폴더가 없어졌거나 권한이 없으면 기억을 지우고 안내한다
{
  localStorage.setItem('emm.drive.exportFolder', JSON.stringify({ id: 'folder1', name: 'x' }));
  const { client } = fakeDrive({ failFind: 404 });
  let err: unknown; try { await uploadToDriveFolder(pkg(), { id: 'folder1', name: '외부공유1' }, client); } catch (e) { err = e; }
  assert(err instanceof DriveError && /외부공유1|external|Drive/i.test((err as Error).message), 'lost folder explained');
  assert(localStorage.getItem('emm.drive.exportFolder') === null, 'stale folder forgotten');
}
// 암호화 ZIP 등 다른 MIME 도 그대로 올린다
{
  const { calls, client } = fakeDrive({});
  await uploadToDriveFolder({ ...pkg('보호된-맵.zip'), blob: new Blob([new Uint8Array([1, 2])], { type: 'application/zip' }) }, { id: 'f', name: 'n' }, client);
  assert(JSON.parse(calls.find(c => c.method === 'POST')!.body!).mimeType === 'application/zip', 'zip mime kept');
}
// 링크 변환: Picker 주소가 Google 주소면 그대로, 아니면 파일 ID 로 만든다 — 임의 주소는 받지 않는다
{
  const a = driveDocToLink({ id: 'abc', name: 'a.pdf', url: 'https://drive.google.com/file/d/abc/view?usp=drive_web', sizeBytes: '1234' });
  assert(a.url === 'https://drive.google.com/file/d/abc/view?usp=drive_web' && a.name === 'a.pdf' && a.size === 1234, 'google url kept');
  const b = driveDocToLink({ id: 'x y', name: 'b', url: 'https://evil.example/x' });
  assert(b.url === 'https://drive.google.com/file/d/x%20y/view', 'foreign url replaced by file id url');
  const c = driveDocToLink({ id: 'q' });
  assert(c.name === 'q' && c.url.endsWith('/q/view') && !('size' in c), 'name falls back to id, no size');
}
// Drive 에서 열기: 확장자로 형식을 정하고, 내려받은 바이트를 File 로 만든다(이후는 컴퓨터 파일과 같은 불러오기 길)
{
  assert(driveImportKind('맵.emm.html') === 'html' && driveImportKind('a.HTM') === 'html', 'html kinds');
  assert(driveImportKind('보호된-맵.zip') === 'zip' && driveImportKind('x.md') === 'md' && driveImportKind('x.markdown') === 'md', 'zip/md kinds');
  assert(driveImportKind('x.pdf') === undefined && driveImportKind('noext') === undefined, 'others unsupported');
  const calls: string[] = [];
  const http = (async (input: RequestInfo | URL) => { calls.push(String(input)); return new Response(new Uint8Array([60, 104, 62]), { status: 200 }); }) as typeof fetch;
  const client = new DriveApi(staticAuth('tok'), http);
  const { file, kind } = await fetchDriveFile({ id: 'f1', name: '맵.emm.html', sizeBytes: '3' }, client);
  assert(kind === 'html' && file.name === '맵.emm.html' && file.type === 'text/html' && file.size === 3, 'html file built');
  assert(calls[0].includes('/files/f1?alt=media') && calls[0].includes('supportsAllDrives=true'), 'media download with shared-drive support');
  let err1: unknown; try { await fetchDriveFile({ id: 'f2', name: 'x.pdf' }, client); } catch (e) { err1 = e; }
  assert(err1 instanceof DriveError && calls.length === 1, 'unsupported type rejected before any download');
  let err2: unknown; try { await fetchDriveFile({ id: 'f3', name: 'big.zip', sizeBytes: 200 * 1024 * 1024 }, client); } catch (e) { err2 = e; }
  assert(err2 instanceof DriveError && calls.length === 1, 'oversized file rejected before download');
}console.log('driveFlow tests passed');

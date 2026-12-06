import React from 'react';
import ReactDOM from 'react-dom/client';
import { EditorPage } from '@/pages/EditorPage';
import { AdminPage } from '@/pages/admin/AdminPage';
import { PublicMapPage, publishIdFromPath } from '@/pages/PublicMapPage';
import { OAuthConsentPage } from '@/pages/OAuthConsentPage';
import { isConsentPath } from '@/services/cloud/oauthConsentRules';
import '@/styles/global.css';
import { matchProRoute } from '@pro';
import { captureEntryIntent } from '@/services/entryIntent';
import { GanttWindowPage } from '@/pages/GanttWindowPage';
import { MdEditorWindowPage } from '@/pages/MdEditorWindowPage';
import { SocialCallbackPage } from '@/pages/SocialCallbackPage';
import { QrApprovalPage, QR_APPROVAL_PATH } from '@/components/auth/QrLogin';
import { CALLBACK_PATH } from '@/services/cloud/socialAuth';

// 화면 고르기 — 라우터를 들이지 않고 **주소만** 본다 (2026-08-13 · 08-14).
//
// 이 앱에는 라우터가 없다(에디터 하나뿐이었다). 관리자 콘솔 하나 때문에
// 라우터를 넣으면 에디터의 `?map=` 처리와 규칙이 둘로 갈린다.
// nginx 가 이미 SPA 폴백(try_files … /index.html)을 하므로 `/admin` 도,
// 관리자 도메인의 어떤 경로도 서버 설정 변경 없이 이 파일까지 온다.
//
// **개발과 운영이 서로 다른 주소를 쓴다**(2026-08-14 사용자 결정).
//
//   개발  dev.mindmap.ai.kr/admin       ← 경로로 들어간다 (지금 그대로)
//   운영  admin.easymindmap.org         ← **도메인 전체**가 관리자다
//
// 운영 쪽을 도메인으로 가르는 이유는 **프록시에서 IP 제한을 걸 수 있어서**다
// (같은 호스트에 얹혀 있으면 경로만으로 막기 어렵다 — admin-console.md §1).
// 그래서 관리자 도메인에서는 **경로와 무관하게** 콘솔만 뜬다. 에디터로
// 새어 나갈 길을 두지 않는다.
// 홈페이지에서 온 표시(?from=www)·옛 체험 주소(/try)를 먼저 정리한다 — 아래의 경로 판정이
// 정리된 주소를 보게 한다 (services/entryIntent.ts).
captureEntryIntent();

const host = window.location.hostname;
const isAdminHost = host === 'admin' || host.startsWith('admin.');
const isAdminPath = window.location.pathname.replace(/\/+$/, '') === '/admin';
const isAdmin = isAdminHost || isAdminPath;

// 퍼블리싱 링크 `/p/{publishId}` — **로그인 없이** 열리는 읽기 전용 화면
// (docs/04-extensions/publish/27-publish-share.md §4.2). 에디터보다
// **먼저** 갈라야 한다: 에디터는 뜨는 순간 로그인 화면·문서함을 띄우는데,
// 링크를 받은 사람은 계정이 없다.
const publishId = publishIdFromPath(window.location.pathname);

// OAuth 동의 화면 `/oauth/consent` — claude.ai 커스텀 커넥터가 지나는 자리
// (MCP 4단계, mcp-connector.md §10.6). GoTrue 가 `/oauth/authorize` 에서
// 여기로 넘긴다. **에디터보다 먼저** 갈라야 하는 이유는 퍼블리싱 링크와
// 같다 — 여기 온 사람은 맵을 그리러 온 것이 아니라 허락하러 왔다.
const isConsent = isConsentPath(window.location.pathname);

// 소셜 로그인(카카오·네이버·구글)에서 돌아오는 자리 (2026-11-28) — 에디터보다 먼저 갈라 코드를 세션으로 바꾼다
const isSocialCallback = window.location.pathname.replace(/\/+$/, '') === CALLBACK_PATH;

// 게시판 `/?board=…` (2026-10-23, 홈페이지의 [글쓰기]·[댓글 쓰기] 링크) — 유료 모듈의 '/board' 화면으로
const routePath = window.location.pathname.replace(/\/+$/, '') === '' && new URLSearchParams(window.location.search).has('board')
  ? '/board' : window.location.pathname;
const ProRoute = matchProRoute({ pathname: routePath });

// 간트 새 탭·새 창 `/?gantt=<편집 탭 id>` (2026-11-07) — 편집 탭이 보내 주는 간트만 그린다(로그인 화면을 띄우지 않는다)
const rootQs = window.location.pathname.replace(/\/+$/, '') === '' ? new URLSearchParams(window.location.search) : null;
const ganttTab = rootQs?.get('gantt') ?? null;
// 마크다운 첨부 편집기 새 탭·새 창 `/?mdedit=<편집 탭 id>&key=…&name=…` (2026-11-08)
const mdEdit = rootQs?.get('mdedit') && rootQs.get('key') ? { tab: rootQs.get('mdedit')!, key: rootQs.get('key')!, name: rootQs.get('name') || 'md' } : null;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {window.location.pathname === QR_APPROVAL_PATH
     ? <QrApprovalPage />
     : isSocialCallback
      ? <SocialCallbackPage />
      : isConsent
      ? <OAuthConsentPage />
      : publishId
        ? <PublicMapPage publishId={publishId} />
        : isAdmin ? <AdminPage /> : ganttTab ? <GanttWindowPage tabId={ganttTab} /> : mdEdit ? <MdEditorWindowPage tabId={mdEdit.tab} mdKey={mdEdit.key} name={mdEdit.name} /> : ProRoute ? <ProRoute /> : <EditorPage />}
  </React.StrictMode>,
);

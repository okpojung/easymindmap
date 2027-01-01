# easymindmap — API Specification

문서 버전: v2.4
결정일: 2026-03-29
최종 업데이트: 2026-08-04 — 실물 API(`apps/api`) 대조 현행화. 실제
엔드포인트 26종 표·인증/에러 실물 방식은 아래 "현재 구현" 절 참조.

> ### ⚠️ 현행화 안내 (2026-08-04)
>
> 이 문서는 **구현 전 설계본**이다. V1~V3 확장(Export·태그·Publish·AI·
> 번역·협업·Redmine·대시보드·채팅 등)까지 미리 그린 명세이며, 본문
> 엔드포인트의 상당수는 아직 구현되지 않았다.
>
> - **실물 기준**: `apps/api` 코드 (컨트롤러가 곧 계약) 및
>   `apps/api/database/schema.sql`.
> - **아래 "현재 구현 (2026-08-04 기준)" 절을 먼저 보라** — 실제
>   엔드포인트 전체 표(26개)·인증 방식·에러 형식이 정리되어 있다.
> - 각 섹션 제목에 `[구현됨]` / `[미구현]` 배지를 부기했다. 본문 설계는
>   향후 구현 참고용으로 유지한다.

---

## 현재 구현 (2026-08-04 기준)

### 전역 규칙 (실물)

- 모든 라우트는 **`/v1` 프리픽스** (NestJS `setGlobalPrefix`).
- JSON 바디 한도 **25MB** (문서 스냅샷의 임베드 이미지 data URL 대비).
- **히스토리 버전은 정리된다** (2026-09-06, 13a §2): 개설자 요금제의 보관 기간(`plan_quotas.version_days`, Free 7일) + 유예 7일이 지나면 지우고, 그 안에서도 밀도 규칙(24시간 20개 · 하루 3개 · 하루 1개 · 주 1개)으로 솎는다. 영구보관(`pinned`)·최신 버전·`VERSION_PRUNE_SINCE` 이전 것은 절대 안 지운다. 저장 뒤 60초 + 하루 한 번. 환경변수 `VERSION_PRUNE_ENABLED`(true) · `_DEBOUNCE_MS`(60000) · `_SWEEP_HOURS`(24, 0 = 훑기 없음) · `_GRACE_DAYS`(7) · `_SINCE`(2026-09-04T00:00:00Z).
- 첨부 업로드는 multipart, 1개당 기본 **200MB** (`ATTACHMENT_MAX_MB`, 2026-08-06 20→200).
  **1GB 로 더 올리려면 스트리밍 업로드가 먼저다** — 지금은 multer 메모리
  버퍼(`file.buffer`)라 큰 파일이 그대로 힙에 올라간다(diskStorage 전환 필요).
  계정 무료 쿼터가 1GB 라 실질 상한은 쿼터가 먼저 걸린다.
- CORS: `CORS_ORIGIN` 콤마 다중 출처 허용, `credentials: true`.
- DTO 검증: 전역 ValidationPipe(`whitelist` + `forbidNonWhitelisted`) —
  정의되지 않은 필드는 400.

### 인증 (실물)

- `GET /v1/health` 를 제외한 전 엔드포인트가 `AuthGuard` 를 통과한다.
- `AUTH_MODE=supabase`: `Authorization: Bearer <GoTrue JWT>` 를 서버가
  `SUPABASE_JWT_SECRET` 으로 **로컬 HS256 검증**(`jsonwebtoken`,
  `aud='authenticated'`·exp) + **JIT 사용자 생성**. GoTrue 호출 없음.
- 헤더를 실을 수 없는 다운로드 링크용 **`?access_token=<JWT>` 쿼리
  폴백** 허용 (첨부 다운로드 등 — 검증은 동일).
- `AUTH_MODE=dev`: 헤더 `x-user-id` 또는 `DEV_USER_ID` (개발 전용).
- 회원가입/로그인/갱신/로그아웃 API 는 **서버에 없다** — 프런트가 GoTrue
  REST 4종을 직접 호출하고, 세션은 **localStorage 에 영속**(§0.1 정정
  참조)한다. 쿠키는 사용하지 않는다.
- 격리: 모든 쿼리가 `owner_id = 현재 사용자` 조건 (RLS 는 2차 방어선 —
  API 는 pg 직결이라 RLS 를 타지 않는다).

### 실제 엔드포인트 전체 표 — 37개 (maps 11 · folders 4 · attachments 6 · account 8 · health 2 · nodes 6)

| # | 메서드 | 경로 | 설명 |
|---|---|---|---|
| 1 | POST | `/v1/maps` | 맵 생성 `{title?,workspaceId?,defaultLayoutType?,folderId?,kind?}` → `{mapId,title,folderId,kind,currentVersion,createdAt}`. 같은 폴더 안 제목 중복 409 |
| 2 | GET | `/v1/maps` | 목록 `?deleted=&page=&limit=&folder=root\|<uuid>&sort=title\|updatedAt&order=asc\|desc&q=` → `{maps:[{mapId,title,folderId,kind,deletedAt,createdAt,updatedAt,nodeCount,docBytes,attachCount,attachBytes,matchCount?,lastPlatform,lastBrowser,lastIp,lastSavedAt}],total}` · last* = **마지막 저장 자리**(2026-08-09) |
| 3 | GET | `/v1/maps/:id` | 단건 + 정규화 `nodes[]` (depth·orderIndex 순) |
| 4 | PATCH | `/v1/maps/:id` | 메타 수정 `{title?,viewMode?,refreshIntervalSeconds?,defaultLayoutType?,folderId?,kind?}` |
| 5 | DELETE | `/v1/maps/:id` | 휴지통으로(`deleted_at`) → 204. 휴지통이 50개를 넘으면 먼저 지운 것부터 영구 삭제 |
| 5a | GET | `/v1/maps/trash` | **휴지통 목록** (2027-01-01) → `{total,counted,oldest,days,max,maps:[{mapId,title,folderId,kind,deletedAt,nodeCount,bytes,held,purgeAt}]}`. 내가 지운 맵만, 최근 것부터 500개. `bytes` = 문서 + 히스토리 + 서버 첨부. `held` = 판매 기록이 있어 영구 삭제하지 않음(`purgeAt` 이 null) |
| 5b | GET | `/v1/maps/trash/count` | 개수만 → `{total,counted,oldest,days,max}`. `counted` = 50개 셈에 드는 수, `oldest` = 넘치면 먼저 사라질 맵 이름 |
| 5c | POST | `/v1/maps/:id/restore` | 되돌리기 → `{mapId,title,folderId,renamed}`. 퍼블리싱은 비공개로. 휴지통에 없거나 남의 맵이면 404 |
| 5d | DELETE | `/v1/maps/trash/:id` | **영구 삭제 — 되돌릴 수 없다** → 204. 판매 기록이 있으면 409, 휴지통에 없으면(살아 있는 맵 포함) 404 |
| 5e | DELETE | `/v1/maps/trash` | 휴지통 비우기 → `{purged,held}` |
| 6 | PUT | `/v1/maps/:id/document` | **문서 스냅샷 저장(upsert)** `{doc,title?,keepVersion?,editSession?,allowEmpty?,client?:{platform?,browser?}}` — 무변경이면 `{unchanged:true}`, 다른 세션 잠금이면 409, 쿼터 초과 413, **무료공개 중이면 403**(2026-09-05 — 공개된 맵은 완성본이라 편집이 막힌다. **보관(비공개)이면 고칠 수 있다**). `keepVersion` 시 히스토리 버전 적재(B8). **`baseUpdatedAt`**(2026-09-05) = 클라이언트가 마지막으로 받은 문서 시각 — 서버 문서가 그보다 새롭고 내용이 다르면 **409 `{code:'STALE', updatedAt}`**(AI 대화가 먼저 붙인 경우). 주지 않으면 검사하지 않는다. `unchanged` 응답의 `updatedAt` 도 **문서의** 시각이다(하트비트와 같은 기준). `client` = 저장한 기기·브라우저(2026-08-09) — **IP 는 받지 않는다**(서버가 요청에서 읽는다. 보내면 400) **저장할 때 문서 안의 data URL 사진(8KB 이상)을 첨부 저장소로 옮기고 `/v1/attachments/<id>`(상대 경로) 참조만 남긴다** (2026-08-16, B16 ②). 같은 내용의 사진은 **내용 해시로 알아봐 다시 올리지 않는다**. 옮기다 실패하면 그 사진만 원래대로 두고 저장은 통과시킨다 — **쿼터 초과(413)만 올린다** |
| 7 | GET | `/v1/maps/:id/document` | 스냅샷 조회 `?editSession=` → `{mapId,title,folderId,kind,doc,updatedAt,published?:boolean,editLock?:'acquired'\|'busy'}`. `published:true`(= **지금 무료공개 중**) 면 **읽기 전용으로 연다**(2026-09-05 — 보관(비공개)이면 false 라 그대로 편집된다). **협업맵(`kind='collab'`)은 잠금을 잡지 않는다** — `editLock` 을 아예 주지 않는다(잠근 적이 없으므로 `acquired` 라고 거짓말하지 않는다) (2026-08-16, B16 ①)  **404 의 문장은 아는 만큼만** (2026-09-06): 없는 맵·남의 맵은 `맵을 찾을 수 없거나 권한이 없습니다`(존재 여부를 알려 주지 않는다), **내가 주인인데 지운 맵**이면 `이미 삭제한 맵입니다 — 지운 맵을 되살리는 기능은 아직 없습니다`. 내 것이므로 알려 줘도 새는 것이 없고, 그 말이 없으면 **목록에 없는 맵을 목록에서 찾게** 된다. 화면은 `?map=` 으로 연 맵이 이렇게 실패하면 **주소에서 그 id 를 지운다** — 안 지우면 새로고침마다 같은 오류가 뜬다 |
| 8 | POST | `/v1/maps/:id/edit-heartbeat` | 편집 잠금 연장 `{sessionKey}` → `{held, updatedAt, lastPlatform}` (TTL 60초, **5초 주기** — 숨은 탭은 25초). **협업맵은 항상 `held:true`** — 잃을 잠금이 없다. `false` 를 주면 프런트가 편집권 상실로 읽어 **맵과의 연결을 끊는다**. `updatedAt` = 문서의 마지막 갱신 시각, `lastPlatform` = 마지막 히스토리 버전을 남긴 자리(MCP 면 `"MCP"`) — AI 대화가 열린 맵에 붙인 것을 탭이 알아채는 통로 (2026-09-05, mcp-connector.md §9.8). 요청에 **`focusNodeId`·`focusPath`**(선택 노드 id·이름 경로, 빈 문자열 = 선택 없음, `root` = 중심 주제)를 실으면 서버가 사용자별 메모리(TTL 60초)에 두고 MCP 의 `get_open_map`·`map_id:"current"`·`parent:"selected"` 가 읽는다(§9.9). `edit-release` 가 지운다 |
| 9 | POST | `/v1/maps/:id/edit-release` | 편집 잠금 해제 `{sessionKey}` → `{ok}`. 협업맵은 잠근 적이 없어 지울 것이 없다 |
| 10 | GET | `/v1/maps/:id/versions` | 히스토리 버전 목록(B8) — `{version,title,createdAt,bytes,layoutType,nodeCount,attachBytes,attachCount,platform,browser,ip,pinned,label,pinnedByMe,pinnedAt}[]` · platform/browser/ip = **저장한 자리**(2026-08-09, 그 이전 버전은 null) · pinned/label/pinnedByMe/pinnedAt = **영구보관**(2026-09-06, [13a](../03-editor-core/history/13a-version-retention.md) §3). 응답에 `pin:{ready,limit,count,versionDays,canPin,isOwner}` 요약이 함께 온다 — `ready:false` 면 칸이 없는 서버(별표를 그리지 않는다), `limit` 은 개설자 요금제 상한(null = 무제한) |
| 10c | PUT | `/v1/maps/:id/versions/:version/pin` | **영구보관 = 이름 붙이기** (2026-09-06, 13a §3) `{label?}`(120자) → `{version,pinned:true,label,renamed}`. 이미 보관된 버전이면 이름만 바꾼다(`renamed:true`). 편집 권한 필요(읽기만 403) · **남이 붙인 것의 이름은 개설자만**(403) · 상한(개설자 요금제 `max_pinned`)에 닿으면 **409** "N개로 가득 찼습니다 — 하나를 해제하고" · 칸이 없는 서버 503 + 델타 안내 · 없는 버전 404 |
| 10d | DELETE | `/v1/maps/:id/versions/:version/pin` | 보관 해제 → `{version,pinned:false}` (이름도 지운다). 개설자는 무엇이든, 편집 참가자는 **자기가 붙인 것만**(403) · 이미 해제된 것은 200(멱등) |
| 10b | GET | `/v1/maps/:id/versions/prune-preview` | **버전 정리 미리보기** (2026-09-06, [13a](../03-editor-core/history/13a-version-retention.md) §2.2-1) — 지우지 않는다. `{mapId,enabled,ready,versionDays,graceDays,expired[{version,createdAt}],thinned[…],expiring[{version,createdAt,deleteAt}],kept}`. `ready:false` 면 델타(pinned·version_days 칸)가 없는 서버 — 워커도 안 돈다. 읽기 권한이면 된다 |
| 11 | GET | `/v1/maps/:id/versions/:version` | 특정 버전의 문서 스냅샷 |
| 12 | GET | `/v1/folders` | 내 폴더 전부(평면) + `mapCount` |
| 13 | POST | `/v1/folders` | `{name,parentId?}` — 같은 부모에 같은 이름 409 |
| 14 | PATCH | `/v1/folders/:id` | `{name?,parentId?}` — 자기 자신/자손으로 이동 400 |
| 15 | DELETE | `/v1/folders/:id` | 비어 있을 때만 204, 아니면 409 |
| 16 | POST | `/v1/attachments?mapId=` | 첨부 업로드(multipart `file`) → 메타 + `url`. 크기 초과 400, 쿼터 초과 413. **`mapId` 를 주면 첨부의 주인은 그 맵의 주인이다** (2026-09-05, [collaboration/29](../04-extensions/collaboration/29-invite-and-ownership-transfer.md) §3.4 후속) — 협업맵에서 참가자가 올려도 `owner_id`·저장 키(`u/<주인>/…`)·용량이 개설자 몫이고, 참가자가 탈퇴해도 맵과 함께 남는다. 그래서 그 맵에 **쓸 수 있는 사람**이어야 한다: 볼 수 없는 맵 404, 읽기만 참가자 403. 개설자 한도를 넘으면 413 문장이 "개설자의 저장 용량 한도" 라고 말한다. 청크 업로드(16-2)와 저장 시 사진 이관도 같은 규칙 |
| 16b | POST | `/v1/attachments/from-url` | **원격 사진 대리 다운로드** (2026-08-20, B16 ② 슬라이스 3) `{url, mapId?, store?}` → 16번과 **같은 모양**의 첨부 메타 + `url` + `reused`. 브라우저 fetch 는 CORS 로 막히므로 **서버가 대신 받아** 저장한다. 이름은 **내용 해시**(`img-<16자>.<확장자>`)라 같은 맵의 같은 사진은 다시 올리지 않는다(`reused: true`). `store: false` 면 저장하지 않고 `{mime,sizeBytes,dataUrl}` 만 준다 — **리치 노트 HTML 처럼 서버 주소를 넣으면 안 되는 자리**가 CORS 만 넘으려고 쓴다. **SSRF 방어**: http/https 만 · 사설/루프백/링크로컬 대역 차단(**DNS 해석 결과 IP 로** 검사하고 **그 IP 로 고정 접속**) · 리다이렉트 3회 상한(**매 홉마다 재검사**) · `image/*` 중 png·jpeg·gif·webp 만 · 2.5MB 상한(**스트림에서 끊는다** — Content-Length 를 믿지 않는다) · 타임아웃. 막히거나 못 받으면 **전부 400** — 프런트는 그 문구를 보여 주고 data URL 폴백으로 넘어간다 |
| 17 | GET | `/v1/attachments/quota` | 쿼터 사용량 조회 → `{dbBytes,fileBytes,usedBytes,quotaBytes,plan}`. 합산 = 문서 DB + 첨부. `plan` 은 `free`\|`basic`\|`pro`\|`team` — **용량 숫자는 DB 가 정하고 API 는 이름만 전달한다** |
| 18 | GET | `/v1/attachments/:id` | 다운로드(스트림, `?access_token=` 허용) |
| 19 | DELETE | `/v1/attachments/:id` | 삭제 → 204. **내 것이거나 그 맵에 쓸 수 있는 사람**이면 된다 (2026-09-05 — 협업맵의 첨부는 맵 주인 것이라, 올린 참가자가 노드에서 뗄 때 파일도 지우려면 편집 권한으로 열어야 한다). 읽기만 참가자·남은 404 |
| 19a | PUT | `/v1/attachments/:id/content` | **첨부 내용 덮어쓰기** (2026-10-31) — 노드에 붙인 .md 를 웹 마크다운 편집기(새 탭)에서 고쳐 **같은 id 로** 저장한다(문서 JSON 안의 `/v1/attachments/<id>` 주소가 그대로). 본문은 **JSON 이 아니라 원래 바이트**, `Content-Type: text/markdown; charset=utf-8` 등 **`text/*` 만**(아니면 415 — 전역 json 파서가 본문을 삼키기 전에 거절). 인증은 18번과 같다(`Authorization: Bearer` 또는 `?access_token=`). 대상은 이름 확장자 `.md`·`.markdown`·`.txt` 이거나 DB mime 이 `text/*` 인 첨부만(아니면 **415**). 쓰기 기준은 19번과 같다(첨부 소유자 · 맵 주인 · 편집 참가자) — **읽기만 참가자 403**, 볼 수 없거나 없음 404. 선택 **`If-Match: "sha256:<hex>"`**(불러온 원본 바이트의 SHA-256) — 지금 저장된 바이트와 다르면 **409 `{error:"conflict", currentSha256, message}`**, 형식이 틀리면 400, 없거나 `*` 면 검사 없이 덮어쓴다. 크기 상한 `ATTACHMENT_MAX_MB`(413), 쿼터는 **늘어난 만큼만** 첨부 주인(협업맵이면 맵 주인) 몫으로 검사(413). 저장은 기존 `storage_key` 에 덮어쓰고 `size_bytes` 갱신, `.md`/`.markdown` 이면 mime 을 `text/markdown` 으로 보정 → **200 `{id,name,mime,sizeBytes,sha256}`**. 스키마 변경 없음(해시는 칸에 두지 않고 그때 계산) — [attachment-storage.md §14](../04-extensions/attachment-storage.md) |
| 19b | POST | `/v1/account/email-code` | **무인증.** 가입 이메일 인증번호 발송 `{email}` → `{sent,expiresInMin,devCode?}` — devCode 는 AUTH_MODE=dev + 메일 미설정일 때만 (2026-08-09) |
| 19c | POST | `/v1/account/email-code/verify` | **무인증.** `{email,code}` → `{verified,emailToken}` (인증표, 유효 30분) |
| 19d | GET/PUT | `/v1/account/profile` | 회원 프로필 조회·저장 `{fullName,phoneCountry?,phoneNumber?,emailToken?}` → `{fullName,phoneCountry,phoneNumber,plan,emailVerifiedAt,phoneVerifiedAt,complete}` · 2026-10-05: 응답에 `language`(고른 화면 언어 ko·en·zh·ja, 없으면 null)·`languageReady`(서버에 `users.language` 열이 있는가) |
| 19d2 | PUT | `/v1/account/language` | **화면 언어를 계정에**(2026-10-05, i18n.md P3) `{language:'ko'\|'en'\|'zh'\|'ja'}` → `{saved:true,language}`. 그 밖의 값은 400. 열이 없는 서버(델타 전)는 **200 `{saved:false,reason:'NO_COLUMN'}`** — 앱은 언어를 브라우저에만 기억한다. 프로필 저장과 따로인 이유: 성명 없이 언어만 바꾼다 |
| 19e | GET | `/v1/account/ai-keys` | **내 AI API 키**(2026-09-04) → `{enabled, reason?:'secret'\|'schema', keys:{[provider]:{key,hint,updatedAt}}}` — 본인 것만 **복호화해서** 준다. `enabled:false` = 서버가 못 맡는다(`AI_KEY_SECRET` 미설정 / `user_ai_keys` 표 없음) → 프런트는 브라우저 보관으로 되돌아간다 |
| 19g | GET | `/v1/account/ai-settings` | **내 AI 설정**(2026-09-04) → `{available, settings:{priority?,models?,systemPrompt?}\|null, updatedAt}`. 비밀이 아니라 `AI_KEY_SECRET` 과 무관. `available:false` = `user_ai_settings` 표 없음(델타 미적용) — 앱은 브라우저 값으로 동작 |
| 19h | PUT | `/v1/account/ai-settings` | `{priority?:['anthropic'\|'openai'\|'gemini'…], models?:{회사:모델}, systemPrompt?}` → `{saved}`. 계정당 1행 upsert. 표가 없으면 **503 + 이유 문장** |
| 19f | PUT | `/v1/account/ai-keys` | `{provider:'anthropic'\|'openai'\|'gemini', key}` → `{provider,saved,hint?}`. 빈 `key` = 삭제. 보관이 꺼져 있으면 **503 + 이유 문장**. 저장은 AES-256-GCM(`account/ai-key-crypto.ts`) — 18-ai.md §키 보관 |
| 19j | GET | `/v1/account/logins` | **내 로그인 기록** — 경로에 id 를 받지 않는다(토큰 주인 것만). 응답은 22h 와 같다 (2026-08-13). `events[].ip`·`events[].device` 는 **우리 `login_events` 기록에서 로그인 줄에만** 붙는다 (±60초 · 일대일). 못 맺으면 null — 2026-08-14 이전 로그인이 그렇다. `ipSource` 가 **왜 안 보이는지**를 준다 — `ok` · `no-table`(델타 SQL 미적용) · `no-records`(다시 로그인해야 함) |
| 19k | POST | `/v1/account/login-event` | **로그인 직후 한 번** — 그때의 접속 IP·기기를 남긴다 (2026-08-14). 본문은 `{platform?, browser?}` 뿐이고 **IP 는 받지 않는다**(서버가 요청에서 직접 본다 — 위조 방지, 본문에 `ip` 를 실으면 400). 5초 안 중복은 `{recorded:false}` — 같은 요청의 중복만 거른다(60초로 두었더니 앱→관리자 콘솔 연속 로그인의 IP 를 잃었다). 계정당 최근 200건만 남는다 |
| 19g | POST | `/v1/account/password-reset/start` | **무인증.** `{email}` → `{sent,expiresInMin,devCode?}`. **계정이 없어도 같은 모양으로 답하고 메일은 보내지 않는다**(계정 열거 방지) (2026-08-13) |
| 19h | POST | `/v1/account/password-reset/verify` | **무인증.** `{email,code}` → `{verified,resetToken}` (30분) |
| 19i | POST | `/v1/account/password-reset/confirm` | **무인증.** `{resetToken,password}` → GoTrue 관리자 API 로 교체. **표는 한 번만 쓰인다** — 호출 전에 인증번호 줄을 지워 회수한다 |
| 19e | GET | `/v1/account/delete-preview` | 탈퇴하면 무엇이 사라지는지 → `{maps,attachments,fileBytes,docBytes,usedBytes,confirmPhrase,collabMaps,memberTotal,blocked}` (2026-08-11 · 2026-09-04). **`blocked: true` 면 19f 가 409 로 막힌다** — `collabMaps[{mapId,title,memberCount,updatedAt}]` 가 내가 개설자인 활성 협업맵, `memberTotal` 은 그 참여자 수(사람 수, `map_members` 가 없는 서버면 null) |
| 19f | DELETE | `/v1/account` | **회원탈퇴 — 되돌릴 수 없다.** 본문 `{confirm}` 이 `confirmPhrase`(=`회원탈퇴`) **또는 `DELETE`**(2026-10-05 다국어 — 한국어가 아닌 화면용)와 정확히 같아야 한다 → `{deleted,maps,attachments,usedBytes,loginAccountRemoved}`. 맵·히스토리·첨부(파일 원본 포함)·계정이 모두 삭제되고, 탈퇴한 id 는 `deleted_accounts` 에 남아 **만료 전 토큰으로 되살아나지 않는다**. 로그인 계정은 **GoTrue 관리자 API + 앱 DB 양쪽**에서 지운다 — `loginAccountRemoved: false` 면 **같은 이메일로 재가입이 막힌다**(2026-08-11) **409 Conflict (2026-09-04 스키마 정비 A)** — 내가 개설자인 **활성 협업맵**(`kind='collab'` **또는 `map_members` 행이 있는** 맵, 휴지통 아님)이 있으면 지우지 않고 `{code:'OWNS_COLLAB_MAPS', message, collabMaps, memberTotal}` 를 돌려준다(`message` 안에 맵 목록이 들어 있어 화면이 그대로 보여 주면 된다). 휴지통의 협업맵은 막지 않는다(참여자가 이미 열 수 없다). 지우는 순서: 단독맵·휴지통 맵 하드 삭제 → 남의 맵의 `map_members` 에서 제거 → `users` 삭제. `maps.owner_id` 가 **ON DELETE RESTRICT** 라 맵이 남아 있으면 DB 가 막는데, 그때는 500 이 아니라 `{code:'MAPS_REMAIN'}` 409 다 — [schema-overhaul-plan.md §2](../90-architecture/schema-overhaul-plan.md) **첨부 파일 삭제는 행 기준**(2026-09-05, P0): `attachments.owner_id = 나` 인 행의 `storage_key` 만 지우고 `tmp/<id>` 조각만 접두사째 지운다 — `u/<id>` 접두사를 통째로 지우면 소유권이 넘어간 맵의 파일(키는 옛 주인 아래 그대로)이 사라진다([collaboration/29 §3.4 B](../04-extensions/collaboration/29-invite-and-ownership-transfer.md)). `delete-preview` 의 `blocked` 가 참이면 화면이 차단 목록과 [공유 설정]을 보여 주고 탈퇴 버튼을 잠근다 |
| 41a | GET | `/.well-known/oauth-protected-resource/v1/mcp` | **보호 자원 메타데이터** (RFC 9728, 2026-09-06 · MCP 3단계). ★ **`/v1` 프리픽스 밖**이다 — 규격이 도메인 뿌리부터 못 박은 자리라 프리픽스를 붙일 수 없다(`main.ts` 의 `setGlobalPrefix` 예외). **무인증** — "어디서 로그인하나"를 알려 주는 안내판이라 토큰을 요구하면 첫걸음을 뗄 수 없다. → `{resource, authorization_servers:[…], scopes_supported:['email'], bearer_methods_supported:['header'], …}`. `GOTRUE_PUBLIC_URL` 이 없으면 **404**(없는 것을 있는 척하지 않는다) |
| 41b | GET | `/.well-known/oauth-protected-resource` | 같은 문서의 **뿌리 형태**. 규격이 두 자리를 인정하고 클라이언트가 앞의 것부터 찾으므로 둘 다 낸다 |
| 41c | GET | `/.well-known/oauth-authorization-server` | **인가 서버 메타데이터 — 우리 겉면** (RFC 8414, 2026-09-22 · mcp-connector.md §12.6). GoTrue 의 같은 문서를 받아(10분 캐시) `issuer` 를 우리 주소로, `authorization_endpoint` 를 41e 로 바꾸고, `scopes_supported` 에서 `openid` 를 빼고, OIDC 전용 항목(userinfo·id_token alg·subject_types·claims)을 뺀 것. 토큰·동적 등록·JWKS 주소는 GoTrue 의 절대 주소 그대로. 41a 의 `authorization_servers` 가 이제 **우리 주소**를 가리켜 클라이언트가 여기로 온다. GoTrue 문서를 못 받으면 502. `/v1` 프리픽스 밖 · 인증 없음 · `Cache-Control: public, max-age=600` |
| 41d | GET | `/.well-known/openid-configuration` | 41c 와 같은 문서 (OIDC 디스커버리 자리 — MCP 클라이언트는 둘 중 하나를 찾는다) |
| 41e | GET | `/v1/oauth/authorize` | **겉면 인가 엔드포인트** (2026-09-22). scope 에서 `openid` 를 떼고(비면 `email`) 나머지 쿼리(PKCE·state·resource·redirect_uri…)는 그대로 GoTrue `/oauth/authorize` 로 **302**. 아무것도 저장하지 않는다. `GOTRUE_PUBLIC_URL` 이 없으면 404. 이유: ChatGPT 가 PRM 과 무관하게 `openid` 를 붙이고 GoTrue(HS256)는 ID 토큰을 못 만들어 토큰 교환이 500 이었다(§12.5) |
| 40a | POST | `/v1/mcp` | **MCP 커넥터 본선** (2026-09-04) — AI 대화가 부르는 JSON-RPC 2.0 한 자리. 인증은 **문이 둘**(2026-09-06) — PAT(`Bearer emm_…`)과 **GoTrue 가 OAuth 로 발급한 액세스 토큰**. claude.ai 커넥터 화면에는 헤더 칸이 없어 PAT 으로는 못 붙는다(mcp-connector.md §9.2 ②-C). OAuth 토큰은 `client_id` 클레임이 있어야 받는다 — 없으면 그냥 로그인 세션 토큰이고, 그것으로 열어 주면 **브라우저 세션이 곧 MCP 열쇠**가 된다(§10.3). 401 에는 RFC 9728 의 `WWW-Authenticate: Bearer …, resource_metadata="…", scope="email"` 이 실린다 — GoTrue JWT 로는 열리지 않고, 반대로 PAT 으로는 다른 `/v1` 엔드포인트가 열리지 않는다. ★ **`AUTH_MODE=dev` 면 403** (헤더 하나로 아무 사용자나 되는 모드라 열지 않는다). 메서드: `initialize` · `notifications/initialized` · `ping` · `tools/list` · `tools/call`. 통지(id 없음)에는 **202 + 빈 본문**. **요청마다 로그 한 줄**(2026-09-22): `MCP [UA 60자] ← 메서드[, …] → 상태` (`tools/call` 은 도구 이름까지, 본문·토큰은 안 적음) · POST 외 메서드는 `→ 405` 한 줄 · 가드의 **모든 거절**(토큰 없음·PAT 폐기·형식 오류·OAuth 미설정·검증 실패)은 `MCP 거절 [UA] 토큰=<없음|PAT|JWT|기타>: 이유` warn (2026-09-24, §12.9). 41a·41c·41d 읽기는 `메타데이터 [UA] ← …`, 41e 는 `겉면 authorize [UA] scope="…"` 로 남긴다. `POST` 외에는 **405 + `Allow: POST`**(SSE 스트림은 열지 않는다). **새 맵의 폴더**(2027-01-01, §9.18): `create_map`·`import_github_docs`·`import_pdf` 가 `folder`(이름·"상위 > 하위"·id·home)와 `create_folder` 를 받고, 폴더 목록은 `list_folders`(이름·경로·맵 수·id). 도구는 열둘 — `create_map`(1단계) · `list_maps` · `get_map`(2단계; 읽기만, 편집 잠금 없음, 메타 주석 없이 mmd 본문 12만 자까지) · `get_open_map` · `append_to_map`(2026-09-05; 노드 이름/경로 아래에 덧붙이기 — 잠금은 잡지 않고 같은 사용자의 잠금은 통과(§9.8), 공개 중이면 거절, 히스토리 버전으로 저장) · `check_items`(2026-09-09; 노드의 **체크박스만** `[ ]`↔`[x]` — 저장 규칙은 append 와 같은 함수, 바뀐 것 없으면 저장하지 않음, mcp-connector.md §9.12) · `import_github_docs`·`update_map_from_github`(2026-09-21; GitHub 저장소 문서(기본 저장소 전체 — 2026-10-04, node_modules·vendor·점 폴더 등 제외, `path` 로 좁힘) → 새 맵, 그 맵을 저장소 변경에 맞춰 추가·수정·삭제 — 자기가 만든 노드만, `node` 로 폴더·문서·절 범위, 익명은 커밋 시각만 앞 50개·`GITHUB_TOKEN` 으로 전부, §9.14). 각 도구에 MCP `annotations`(2026-09-21; `readOnlyHint` 는 `list_maps`·`get_map`·`get_open_map` 셋, `destructiveHint:true` 는 있는 내용을 바꾸는 `check_items`·`update_map_from_github` 둘 — ChatGPT 가 확인 창을 띄울지 이걸로 정한다, mcp-connector.md §12). `create_map` 은 `template`(진행트리-트리맵 등 라이브러리 이름·레이아웃 이름·**짧은 ID `TP`·`PT`·`HR`…**(2026-09-06, emm-spec §3.7)·문서의 ```emm 선언)을 받아 앱 불러오기와 같은 규칙으로 레벨별 레이아웃을 노드에 박는다. 마크다운의 `![설명](data:image/*;base64,…)` 은 **노드 사진**이 된다(2026-09-06; 파일 머리에서 크기를 읽어 폭 640 상한, 한 장 2.5MB 초과는 거절 — §9.11). 지시문에 "emm" = EasyMindMap 준말. `create_map`·`append_to_map` 의 `code_to_note`·`long_text_to_note`(2026-09-05) = 코드/긴 문단을 노드가 아니라 그 노드의 노트로(말이 없으면 노드 내용, §9.10). `get_open_map`(2026-09-05) = 앱이 지금 열어 둔 맵·선택 노드; `get_map`·`append_to_map` 의 `map_id:"current"`, `append_to_map` 의 `parent:"selected"` 가 그 자리를 쓴다 — mcp-connector.md §2-1 · §9.5 · §9.6 · §9.7 · §9.9 |
| 40b | GET | `/v1/mcp-tokens` | 내 MCP 토큰 목록 → `{available, ready, tokens:[{id,name,prefix,createdAt,lastUsedAt,revokedAt}]}`. **막힐 이유를 두 가지 다 미리 준다** — `available:false` = 이 배포는 MCP 를 열지 않는다(`AUTH_MODE=dev`), `ready:false` = 델타 SQL(`api_tokens`)이 아직 적용되지 않았다. 화면이 발급 **전에** 그 이유를 보여 준다(눌러서 오류를 받게 하지 않는다) |
| 40c | POST | `/v1/mcp-tokens` | `{name}` → `{…, token}`. **`token` 은 원문이고 이 응답에만 있다** — DB 에는 sha256 해시만 남으므로 서버도 다시 못 본다. 살아 있는 토큰은 계정당 10개까지 |
| 40d | DELETE | `/v1/mcp-tokens/{id}` | 폐기 — 행을 지우지 않고 `revokedAt` 을 채운다(언제 껐는지 남는다). 남의 토큰은 **404**(경로의 id 만 믿지 않고 `user_id` 를 함께 본다) |
| 40e | DELETE | `/v1/mcp-tokens/{id}/record` | **폐기된 토큰의 기록 삭제** → 204 (2026-09-07). 폐기(40d)는 행을 남기지만 목록에 옛 줄이 쌓이는 것은 사용자가 치운다. **살아 있는 토큰은 409** "먼저 폐기한 뒤 지워 주세요" — 살아 있는 것을 지우면 "왜 401 이 나오지" 를 나중에 알 길이 없다. 남의 토큰·없는 id 404 |
| 22a | POST | `/v1/admin/login/start` | **관리자 콘솔 2단계 로그인 ①.** GoTrue 토큰 필요 — 관리자(`ADMIN_EMAILS`)면 인증번호 발송, 아니면 **403**(인증번호도 보내지 않는다) (2026-08-13) |
| 22b | POST | `/v1/admin/login/verify` | ② `{code}` → `{adminToken, email, expiresAt}` — 표는 헤더 `X-Admin-Token` 으로 싣는다(유효 8시간) |
| 22c | GET | `/v1/admin/me` | 표가 살아 있는지 → `{email}` |
| 22d | GET | `/v1/admin/summary` | 요금제별 인원·최근 7/30일 가입 |
| 22e | GET | `/v1/admin/users?q=` | 회원 목록 — 요금제·사용량·맵/첨부 수·최근 30일 **저장** 횟수·마지막 활동(플랫폼·브라우저·IP) + **마지막 로그인**(GoTrue). 응답에 `loginHistoryAvailable` — false 면 GoTrue 를 못 불러 그 칸만 비었다는 뜻 (2026-08-13) |
| 22f | PATCH | `/v1/admin/users/:id/plan` | `{plan}` → 요금제 변경. `quota_bytes` 는 DB 트리거가 따라온다 |
| 22h | GET | `/v1/admin/users/:id/logins` | 그 회원의 **로그인 이력** — `{available,limit,events[],logins30d,loginsTotal,lastLoginAt}`. GoTrue 감사 로그(`GOTRUE_DATABASE_URL`)를 읽는다. 설정이 없으면 `available:false` (2026-08-13). **최근 `limit`(50)건까지** — 화면이 "전부인지 잘렸는지" 말할 수 있게 상한을 함께 준다. `events[].ip` 는 GoTrue v2.194.0 이 로그인·로그아웃에 빈 값을 넣어 **대개 null 이다**(2026-08-14) |
| 22g | GET | `/v1/admin/settings` | 서버가 **지금 들고 있는** 설정값(env·DB). 화면 상수는 프런트가 자기 것을 합친다 |
| 22i | PATCH | `/v1/admin/settings/plan-quota` | `{plan, mb}` → 요금제 한도 변경. **콘솔에서 고칠 수 있는 유일한 설정**(환경변수·코드 상수는 열지 않는다). 응답 `{plan, mb, previousMb, usersUpdated, usersKept}` — `usersKept` 는 한도를 따로 올려 둔 **특별 계약** 회원 수로, 손대지 않는다. 범위 1~1048576 MB |
| 22j | PATCH | `/v1/admin/settings/plan-price` | `{plan, krw}` → 요금제 **구독 요금** 변경 (2026-08-18). 결제가 **청구액을 이 값에서 읽는다** — 화면이 보낸 금액을 쓰는 길은 만들지 않는다(그러면 1,000원 결제로 상위 요금제를 받아갈 수 있다). `0` = 결제하지 않는 요금제. **1~999 는 거절**(PG 최소 결제 금액이 1,000원이라, 통과시키면 저장은 되는데 결제창에서 거절된다). 회원 행은 건드리지 않는다 — 이미 결제한 원장은 그때의 청구액을 들고 있어 **과거 결제가 흔들리지 않는다** |
| 20 | GET | `/v1/health` | **무인증.** DB 연결 + 필수 테이블·컬럼 검사 + **빌드 정보** → `{status,db,schema,missingTables?,missingColumns?,commit?,runtime,versionPrune,time}`. `versionPrune` = 버전 정리 워커 `{enabled,ready,graceDays,since,lastSweepAt,lastSweepMaps,lastSweepDeleted,deletedTotal}` (2026-09-06, 13a §2.2-1 — "돌고 있나" 는 `lastSweepAt`). `runtime` = `{node,nestjs?,express?}`, `commit` = **빌드한 저장소**의 커밋 12자(개발 서버는 유료판 private 저장소에서 빌드되므로 이 저장소의 SHA 가 아니다 — `dev-server-runbook.md` §0 ①b) — **배포가 실제로 반영됐는지**를 이 한 번으로 확인한다(2026-09-02). 배포 플랫폼이 커밋을 알려 주지 않으면 `commit` 은 생략된다 |
| 20b | GET | `/v1/health/ip` | **무인증.** 서버가 이 요청의 IP 를 무엇으로 보는지 → `{ip,ips,xForwardedFor,xRealIp,remoteAddress,trustProxy,userAgent,hint}` — 프록시 단계 진단용(2026-08-09). **자기 요청의 헤더만** 되돌려 준다 |
| 21 | POST | `/v1/maps/:mapId/nodes` | 정규화 노드 생성 (ltree path·depth 자동) |
| 22 | PATCH | `/v1/maps/:mapId/nodes` | **autosave** — 배치 patch(add/update/delete/move), `baseVersion` 충돌 409 `VERSION_CONFLICT`, 중복 `patchId` 409 `DUPLICATE_PATCH` |
| 23 | PATCH | `/v1/nodes/:id` | 노드 속성 수정 (text·style→style_json·collapsed·shape·layout·manualPosition) |
| 24 | DELETE | `/v1/nodes/:id` | subtree cascade 삭제 → 204 |
| 25 | PATCH | `/v1/nodes/:id/move` | `move_node_subtree` — 부모 변경 + subtree path 재작성, 순환 차단 |
| 26 | PATCH | `/v1/nodes/:id/layout` | layout_type 변경 |

#### 대용량 첨부 — 청크 업로드 5개 (2026-08-06, **구현 완료**)

16번(`POST /v1/attachments`)은 파일 **전체를 한 요청에** 받아 메모리에
올린다. 그래서 상한이 200MB 로 묶여 있다. 그보다 큰 멀티미디어는 아래
5개가 받는다 — 조각을 **스트림 그대로** 디스크에 흘리므로 서버 메모리가
파일 크기와 무관하고, 상한이 **1GB**(`ATTACHMENT_CHUNK_MAX_MB`)다.
**전체 설계·근거는
[`../04-extensions/attachment-storage.md` §12](../04-extensions/attachment-storage.md)** 에 있다.

| # | 메서드 | 경로 | 설명 |
|---|---|---|---|
| 27 | POST | `/v1/attachments/uploads` | 세션 시작 `{mapId,filename,mime,size}` → `{uploadId,partSize,partCount,received:[]}`. 쿼터 **사전 예약**, 상한 초과 413 |
| 28 | PUT | `/v1/attachments/uploads/:id/parts/:index` | 조각 본문(raw). **멱등** — 같은 index 재전송은 덮어쓰기 → `{received:n}` |
| 29 | GET | `/v1/attachments/uploads/:id` | 이어받기용 상태 → `{partSize,partCount,received:[0,1,4]}` |
| 30 | POST | `/v1/attachments/uploads/:id/complete` | 조각 이어붙여 확정 → 16번과 **같은 모양**의 첨부 메타 + `url`. 빠진 조각 있으면 409 |
| 31 | DELETE | `/v1/attachments/uploads/:id` | 취소 — 조각·예약 정리 → 204 |

> 조각 크기는 **서버가 정한다**(27번 응답의 `partSize`, 기본 8MB —
> `ATTACHMENT_PART_KB`) — 클라이언트가 고르게 두면 프록시 한도·메모리
> 상한을 서버가 통제할 수 없다. 임시 조각은
> `STORAGE_LOCAL_DIR/tmp/<userId>/<uploadId>/` 에 쌓이므로 **남의
> `uploadId` 는 조회 자체가 안 되어 404**(존재 여부를 흘리지 않는다).
> 미완성 세션은 24시간 뒤 GC 가 지운다.
>
> 28번은 **raw body** 다 — `Content-Type: application/octet-stream` 으로
> 보낸다. multer 를 타지 않고 `pipeline(req, createWriteStream(...))` 로
> 바로 흘린다. 크기가 기대와 다른 조각은 **400 이고 저장되지 않는다**
> (마지막 조각만 `partSize` 보다 작을 수 있다).

> **nodes 계열(21~26)은 실존·가동 중**이다 — 문서 스냅샷 경로(6·7)와
> 병행하며, 현재 프런트는 스냅샷 경로만 사용한다(정규화 경로는 협업·세밀
> 동기화용).

#### 유료 확장점 **1개** (2026-08-16, 자리만 뚫려 있다)

| # | 메서드 | 경로 | 설명 |
|---|---|---|---|
| 32 | GET | `/v1/features` | **무인증.** 유료 기능의 목록과 상태 → `{installed, features:[{id,name,enabled,reason}]}`. **로그인 없이 답하는 이유** — 화면이 메뉴를 그릴지 정하는 데 쓰므로 로그인 전에도 알아야 한다 |

> **코어가 가진 유료 관련 경로는 이것 하나뿐이다.** 기능별 경로(협업·번역 …)는
> **유료 모듈이 자기가 가져온다** — 그래야 유료 기능이 늘어도 공개 코어에
> 커밋이 생기지 않는다(`open-core-boundary.md` §4.1).
>
> **빈 목록을 주지 않는다.** 유료 모듈이 없어도 `features` 는 **6개가 그대로**
> 오고 전부 `enabled:false` + `reason` 이다. 비어 있으면 화면이 "그런 기능이
> 원래 없다"로 읽고 **자리조차 그리지 않는다.**
>
> `reason` 은 **네 가지로 갈린다** — ①모듈이 아예 없다 ②모듈은 있는데 그
> 기능을 계약하지 않았다 ③라이선스가 만료·위조·미설정이다 ④**설치된 모듈이
> 그 기능을 모른다**(모듈이 코어보다 오래된 판). ①과 ④는 코어가, ②③은
> 유료 모듈이 문장을 정한다. **라이선스 판정은 공개 코어에 없다**(있으면
> 지우면 그만이다).
>
> **목록의 뼈대는 코어의 카탈로그다.** 유료 모듈은 그 위에 상태만 얹는다.
> 모듈이 통째로 답하게 두면 **모듈이 오래됐을 때 새 기능이 목록에서 통째로
> 사라지고**, 화면은 그것을 "그런 기능이 원래 없다"로 읽어 자리조차 그리지
> 않는다 — 사용자는 **살 수 있는 기능이 있는 줄도 모르게 된다.** 반대로
> 모듈이 카탈로그에 없는 id 를 주면 **그것도 뒤에 붙인다**(코어보다 새
> 모듈이 먼저 나올 수 있다).
>
> 2026-08-15 의 `/v1/collab/status`·`/v1/collab/maps/:mapId/join`(구 32·33)은
> **없어졌다.** 협업 하나에 못 박힌 이음매였고, 쓰는 곳이 생기기 전에 바꿨다.

### 에러 형식 (실물 — NestJS 기본)

```json
{ "statusCode": 404, "message": "맵을 찾을 수 없거나 권한이 없습니다.", "error": "Not Found" }
```

- 본문 설계의 `{"error":"ERROR_CODE","message",…}` 커스텀 형식이 아니라
  **NestJS 기본 HttpException 형식**이다. `message` 는 한국어 문장(또는
  ValidationPipe 의 배열)이고, autosave 충돌 등 일부는 409 응답 body 에
  `VERSION_CONFLICT`/`DUPLICATE_PATCH` 식별자를 담는다.
- 주요 상태코드: 400(검증), 401(인증), 404(없음/남의 것 — 403 대신 404 로
  숨김), 409(제목 중복·편집 잠금·버전 충돌·중복 패치·폴더 비우기),
  413(쿼터 초과), 503(첨부 저장소 접근 불가).

### 미구현 섹션 목록

§0.3 Rate Limit · §0.4 권한 모델(owner 외 역할) · §1 Auth · §4 Export ·
§4-1 Import · §5 노드 배경 이미지 · §6 태그 · §7 Node Indicator ·
§8 Publish · §9 AI Generation · §10 Users · §11 Translation ·
§12 AI Workflow · §13 Collaboration(실물은 map_edit_locks 단일 세션 잠금만)
· §14 Chat/Thread/AI Assist · §15 Redmine · §16 Dashboard · §17 Chat ·
§18 Layout 변경 API · §19 Bulk Node Update — 전부 서버에 없다.

> **[v2.0 주요 추가]**
> - 이미지(배경 이미지) 엔드포인트 추가 (섹션 5)
> - 태그 CRUD 엔드포인트 추가 (섹션 6)
> - Node Indicator 엔드포인트 추가 (섹션 7)
> - 보안/인증 정책 상세화: JWT 수명, refresh 전략, rate limit (섹션 0)
>
> **[v2.1 주요 추가 — 2026-04-16]**
> - Collaboration 추가 엔드포인트: Soft Lock (섹션 13-9, 13-10)
> - Translation V2 추가 엔드포인트: 노드별 번역 조회/저장/삭제, 맵 번역 정책 PUT, AI 일괄 번역 (섹션 11)
> - Redmine V1 WBS: config PATCH 엔드포인트 추가 (섹션 15)
> - Dashboard V3: GET /maps/:id/dashboard/data, GET /api/dashboard/schema/node-fields (섹션 16)
> - AI Chat V1: POST /maps/:id/chat, GET /maps/:id/chat/history (섹션 17 신규)
>
> **[v2.2 주요 추가 — 2026-04-16]**
> - Chat v1.1: `recipientId` (DM 전송 대상 지정), `recipientFilter` 파라미터 추가 (섹션 14, 17)
> - Chat 오프라인 확인: GET /maps/:id/chat/mentions/unread, PATCH /maps/:id/chat/mentions/read (섹션 17 신규)
> - WebSocket 이벤트 추가: `chat:mention:new`, `chat:mention:read` (섹션 14)
> - `text` → `content` 필드명 통일 (chat_messages)
>
> **[v2.3 주요 추가 — 2026-04-16]**
> - Export 엔드포인트 통합: `POST /maps/:id/export/markdown` + `POST /maps/:id/export/html` → `POST /maps/:id/export { format }` 로 통합 (섹션 4)
> - Import 엔드포인트 추가: `POST /maps/:id/import`, `POST /maps` 의 `nodes` 파라미터 (섹션 4-1 신규)
> - Autosave 엔드포인트 경로 변경: `PATCH /maps/:id/document` → `PATCH /maps/:id/nodes`, 패치 op 타입 명확화 (`add`/`update`/`delete`/`move`), 응답에 `conflicts[]` 추가 (섹션 2)
> - Dashboard 외부 업데이트: `PATCH /maps/:id/data` (X-API-Key 인증) 추가 (섹션 16)
> - Chat 섹션 14: GET /maps/:id/chat/messages 응답에 `hasMore` 명시, `before={cursor}` 파라미터 명확화, POST 에 `mentionedUserIds` 추가
> - Chat 섹션 17: 멘션 unread 응답 스키마 정규화 (`mentionedAt`, `content`, `isRead`), 단건 읽음 처리 `PATCH /maps/:id/chat/mentions/:messageId/read` 추가

---

## Base URL

```
https://api.example.com/v1
```

---

## 0. 보안 및 인증 정책

### 0.1 JWT 토큰 구조

모든 API는 Supabase Auth가 발급하는 JWT Bearer Token을 사용한다.

```
Authorization: Bearer {accessToken}
```

> **⚠️ 실물 정정 (2026-08-04)** — 아래 표·보안 원칙은 설계 시점 계획이며
> 실제 구현과 다르다:
> - **세션(access/refresh 토큰)은 localStorage 에 영속**한다
>   (`stores/authStore.ts` — 새로고침 유지, 만료 60초 전 자동 refresh).
> - **쿠키는 사용하지 않는다** (httpOnly Cookie refresh 없음).
> - 헤더를 실을 수 없는 다운로드 링크용으로 **`?access_token=<JWT>` 쿼리
>   폴백**을 서버가 허용한다 (AuthGuard — 첨부 다운로드 등).
> - 서버는 토큰을 `SUPABASE_JWT_SECRET` 으로 로컬 검증(HS256)만 한다.

| 토큰 종류 | 수명 | 저장 위치 (설계 → **실물**) | 용도 |
|-----------|------|-----------|------|
| Access Token | **1시간** | ~~메모리 (변수)~~ → **localStorage** | API 요청 인증 |
| Refresh Token | **7일** | ~~httpOnly Cookie~~ → **localStorage** | Access Token 재발급 (프런트→GoTrue 직접) |

> ~~**보안 원칙**: Access Token은 localStorage에 저장하지 않는다. XSS 공격 방어를 위해 메모리(Zustand store)에만 보관한다.~~
> (설계 원칙이었으나 실물은 localStorage 영속 — 새로고침 세션 유지 우선. XSS 방어 강화는 backlog.)

### 0.2 토큰 갱신 전략 (Silent Refresh)

```
1. API 요청 → 401 Unauthorized 응답
2. 클라이언트: POST /auth/refresh (httpOnly Cookie의 refreshToken 자동 전송)
3. 서버: 새 accessToken + 새 refreshToken 발급
4. 클라이언트: 새 accessToken으로 원래 요청 재시도
5. refreshToken도 만료된 경우: 로그인 페이지로 리다이렉트
```

```typescript
// axios interceptor 예시
axiosInstance.interceptors.response.use(
  res => res,
  async (error) => {
    if (error.response?.status === 401 && !error.config._retry) {
      error.config._retry = true;
      await authClient.refresh();            // POST /auth/refresh
      return axiosInstance(error.config);    // 원래 요청 재시도
    }
    return Promise.reject(error);
  }
);
```

### 0.3 Rate Limit 정책 `[미구현]`

> 실물 API 에는 rate limit 이 없다 (설계안).

| 엔드포인트 그룹 | 제한 | 초과 시 |
|----------------|------|---------|
| 인증 (`/auth/*`) | **10 req/min/IP** | 429 Too Many Requests |
| 일반 API (`/maps/*`, `/nodes/*`) | **300 req/min/user** | 429 Too Many Requests |
| AI 생성 (`/ai/*`) | **20 req/hour/user** | 429 Too Many Requests |
| Export (`/export/*`) | **10 req/hour/user** | 429 Too Many Requests |
| 공개 API (`/p/*`) | **100 req/min/IP** | 429 Too Many Requests |

429 응답 형식:
```json
{
  "error": "RATE_LIMIT_EXCEEDED",
  "message": "Too many requests. Please wait before retrying.",
  "retryAfter": 60,
  "statusCode": 429
}
```

헤더:
```
X-RateLimit-Limit: 300
X-RateLimit-Remaining: 0
X-RateLimit-Reset: 1711200000
Retry-After: 60
```

### 0.4 권한 모델 요약 `[미구현 — 실물은 owner 단독]`

> 실물은 **소유자(owner) 단독 모델**이다 — 모든 쿼리가 `owner_id = 현재
> 사용자`. workspace editor/viewer·publish 공개 읽기·협업 역할은 설계안.

| 역할 | maps READ | maps WRITE | nodes READ | nodes WRITE |
|------|-----------|------------|------------|-------------|
| `owner` | ✅ | ✅ | ✅ | ✅ |
| `editor` (workspace member) | ✅ | ✅ | ✅ | ✅ |
| `viewer` (workspace member) | ✅ | ❌ | ✅ | ❌ |
| `public_read` (publish URL) | ✅ | ❌ | ✅ | ❌ |
| `collab_creator` | ✅ | ✅ (full scope) | ✅ | ✅ (full scope) |
| `collab_editor` | ✅ (scope 내) | ✅ (scope 내 본인 노드) | ✅ | ✅ (scope 내) |
| 비인증 (일반) | ❌ | ❌ | ❌ | ❌ |

---

## 1. Auth `[미구현 — 프런트가 GoTrue 직접 호출]`

> 서버에 /auth 엔드포인트는 없다. 가입/로그인/갱신/로그아웃은 프런트가
> **GoTrue REST 를 직접 호출**하고(`services/cloud/supabaseAuth.ts`),
> API 서버는 Bearer JWT 를 로컬 검증만 한다 ("현재 구현" 절 참조).

### POST /auth/signup `[미구현 — 프런트가 GoTrue 직접 호출]`
회원가입

**Request Body**
```json
{
  "email": "user@example.com",
  "password": "password123"
}
```

**Response** `201 Created`
```json
{
  "userId": "uuid-...",
  "email": "user@example.com"
}
```

---

### POST /auth/login `[미구현 — 프런트가 GoTrue 직접 호출]`
로그인

**Request Body**
```json
{
  "email": "user@example.com",
  "password": "password123"
}
```

**Response** `200 OK`
```json
{
  "accessToken": "eyJ...",
  "expiresIn": 3600
}
```
> refreshToken은 `Set-Cookie: refreshToken=...; HttpOnly; Secure; SameSite=Strict` 로 전송

---

### POST /auth/refresh `[미구현 — 프런트가 GoTrue 직접 호출]`
Access Token 갱신

> **처리 주체 확정 (2026-03-31)**
>
> | 항목 | 결정 | 근거 |
> |------|------|------|
> | **토큰 갱신 실행자** | **NestJS API 서버** (`/auth/refresh` 엔드포인트) | httpOnly Cookie를 서버에서 직접 파싱해 보안 강화 |
> | Supabase JS SDK 역할 | 클라이언트-사이드 세션 상태 관리 전용 (로그인/로그아웃 UI 흐름) | Supabase `auth.refreshSession()` 는 **직접 호출하지 않는다** |
> | 이중 갱신 방지 | axios interceptor에서 `_retry` 플래그로 중복 호출 차단 | 동시 401 응답 시 하나만 갱신 요청, 나머지는 Promise 대기 |
> | refreshToken 저장 | `Set-Cookie: HttpOnly; Secure; SameSite=Strict` | JavaScript에서 읽기 불가 — XSS 방어 |
>
> **결론**: 프론트엔드는 Supabase JS SDK의 자동 갱신(`autoRefreshToken: false` 설정)을 비활성화하고,
> 모든 토큰 갱신을 `POST /auth/refresh` NestJS 엔드포인트로 위임한다.
> Supabase SDK는 로그인·로그아웃 UI 흐름 및 세션 상태 구독(`onAuthStateChange`)에만 사용한다.

**Cookie** (자동 전송): `refreshToken=eyJ...`

**Response** `200 OK`
```json
{
  "accessToken": "eyJ...",
  "expiresIn": 3600
}
```

**실패 시** `401 Unauthorized` → 재로그인 필요

---

### POST /auth/logout `[미구현 — 프런트가 GoTrue 직접 호출]`
로그아웃 (refreshToken 무효화)

**Response** `204 No Content`
> `Set-Cookie: refreshToken=; Max-Age=0` 로 쿠키 삭제

---

## 2. Maps `[구현됨]`

> 이 섹션 + 문서 스냅샷·히스토리·편집 잠금 엔드포인트(설계본에 없던
> PUT/GET `/maps/:id/document`, `/versions`, `/edit-heartbeat`,
> `/edit-release`)는 "현재 구현" 절의 표 1~11 참조.

### POST /maps
새 맵 생성

**Request Body**
```json
{
  "title": "New Mindmap",
  "workspaceId": "uuid-...",
  "defaultLayoutType": "radial-bidirectional",
  "folderId": "uuid-... | null",
  "kind": "solo | collab"
}
```

**Response** `201 Created`
```json
{
  "mapId": "uuid-...",
  "title": "New Mindmap",
  "folderId": null,
  "kind": "solo",
  "currentVersion": 0,
  "createdAt": "2026-03-29T00:00:00Z"
}
```

`409 Conflict` — **같은 폴더에 같은 이름의 맵**이 이미 있을 때
(대소문자·앞뒤 공백 무시). 메시지에 다른 이름/다른 폴더 안내가 들어 있다.
`PATCH /maps/:id` 의 이름 변경·폴더 이동도 같은 검사를 거친다.
설계: [document-library.md](../04-extensions/document-library.md)

---

### /folders — 문서함 (2026-08-02)

| 메서드 | 경로 | 비고 |
|---|---|---|
| GET | `/folders` | 내 폴더 전부(평면) + `mapCount`. 트리 구성은 클라이언트 |
| POST | `/folders` | `{name, parentId}` — 같은 부모에 같은 이름이면 409 |
| PATCH | `/folders/:id` | `{name?, parentId?}` — 자기 자신/자손으로 이동은 400 |
| DELETE | `/folders/:id` | **비어 있을 때만** 204, 아니면 409 |

---

### GET /maps
내 맵 목록 조회 (소유 기준 — 워크스페이스 공유는 미구현)

**Query** `?deleted=false&page=1&limit=20`
`&folder=root|<folderId>` — 폴더별 조회 (`root` = 최상위만)
`&sort=title|updatedAt&order=asc|desc` — 문서함 정렬 (기본 `updatedAt desc`)
`&q=<검색어>` — **내용 검색** (2026-08-08). 맵 **제목 + 맵 안(노드 텍스트·
노트·태그·링크 이름/주소·첨부 파일명)** 을 찾는다. 대상은 저장 시 DB
트리거가 만드는 `map_documents.search_text` — 조회 때 doc 을 파싱하지
않는다. 부분 문자열 검색이며 `%`·`_`·`\` 는 이스케이프된다. 200자에서 자른다.

> ⚠️ `workspaceId` 쿼리는 **미지원** (실물은 소유 맵만 조회).

**Response** `200 OK`
```json
{
  "maps": [
    {
      "mapId": "uuid-...",
      "title": "My Map",
      "folderId": null,
      "kind": "solo",
      "deletedAt": null,
      "updatedAt": "2026-03-29T00:00:00Z"
    }
  ],
  "total": 1
}
```

`publishId` 는 **지금 퍼블리싱 등록된 링크**다 (2026-09-05, PUBL-05).
등록하지 않았으면 `null` 이고, 퍼블리싱 표가 없는 서버(델타 미적용)에서도
`null` 이다. `publishVisibility` 가 그 등록의 **상태**다(`private` ·
`public` · `paid`; 칸이 없는 서버에서는 전부 `public`).

`listed` 는 **지식창고에 올라가 있는가**다 (2026-09-18). 등록돼 있을 때만
오고, **`undefined` = 이 서버는 지식창고를 모른다**(`listed` 칸 없음) —
`false`(내려가 있다)와 다른 사실이라, 화면은 그때 토글을 **아예 그리지
않는다**(`canSetVisibility` 와 같은 규칙).

문서함이 이 값들을 보고 **유형** 칸과 **관리 아이콘**을 그린다 — 공개
중이면 `🌐 퍼블리싱맵`, 보관 중이면 `🔒 보관중`. 그리고 등록된 맵의 행에는
**공유·폴더 이동 대신 지식창고 토글**이 선다(2026-09-18 사용자 지적:
퍼블리싱된 맵에 그 둘은 쓸 자리가 없다 — 공유는 협업맵을 만들어 버리고,
폴더 이동은 [퍼블리싱] 자리에 있는 맵이라 화면이 그대로다).

```json
{ "mapId": "uuid-...", "title": "My Map", "publishId": "abcdefghjkmn" }
```

`q` 를 준 경우에만 각 맵에 한 필드가 더 실린다:

| 필드 | 뜻 |
|---|---|
| `matchCount` | **맵 내용에서 맞은 건수**. 1건 = 조각 하나(노드 텍스트/노트/태그/링크/첨부명). `0` = 이름만 맞음 |

```json
{ "mapId": "uuid-...", "title": "회의록 2026", "matchCount": 12 }
```

이름이 어디서 맞았는지는 서버가 말하지 않는다 — 검색어를 아는 **프런트가
글자를 강조**하면 되기 때문이다. 맵 내용은 여러 노드·노트가 걸릴 수 있어
대표 문장을 고르는 대신 **건수만** 준다(`맵(12건)`).

설계 근거(왜 trigram 인지, 왜 MATERIALIZED CTE 인지, CTE 안의 소유자
조건이 왜 필요한지)는 [document-library.md §8](../04-extensions/document-library.md).

---

### GET /maps/{mapId}
맵 전체 데이터 조회 (노드 포함)

**Response** `200 OK`
```json
{
  "mapId": "uuid-...",
  "title": "My Map",
  "currentVersion": 42,
  "nodes": [ ...NodeObject[] ],
  "updatedAt": "2026-03-29T00:00:00Z"
}
```

---

### PATCH /maps/{mapId}
맵 메타 업데이트

**Request Body** (변경 필드만 — 실물 `UpdateMapDto` 기준)
```json
{
  "title": "Updated Title",
  "viewMode": "dashboard",
  "refreshIntervalSeconds": 30,
  "defaultLayoutType": "radial-bidirectional",
  "folderId": "uuid-... | null",
  "kind": "solo | collab"
}
```

> `defaultLayoutType`·`folderId`(폴더 이동, null = 최상위)·`kind` 는 실물
> DTO 에 추가된 필드다. 이름 변경·폴더 이동 시 같은 폴더 안 제목 중복
> 검사(409)를 거친다.

> ★ **퍼블리싱 등록된 맵은 `kind: "collab"` 으로 바꿀 수 없다 — `403`**
> (2026-09-05 사용자 결정). 반대 방향(협업맵 → 퍼블리싱)은 `POST …/publish`
> 가 막는다. **양쪽을 다 막아야 규칙이 닫힌다** — 한쪽만 막으면 "퍼블리싱해
> 두고 초대" 라는 우회로가 남는다.
>
> ★ **보관(비공개) 중이어도 막는다** — 여기가 지키는 것은 "지금 남이 보고
> 있는가" 가 아니라 **"이것은 상품인가"** 다(수익 배분, 27a §5.0).
> 되돌릴 길은 열려 있다: **등록을 취소하면** 협업맵으로 바꿀 수 있다
> (`27-publish-share.md` §6.3).

> **`viewMode` 허용값**
> | 값 | 설명 |
> |----|----|
> | `"edit"` | 기본 편집 모드 |
> | `"dashboard"` | 읽기 전용 대시보드, 자동 갱신 활성화 가능 |
> | `"kanban"` | 칸반 레이아웃 보기 (depth 0=board / 1=column / 2=card 규칙 적용) |

---

### DELETE /maps/{mapId}
맵 삭제 (soft-delete, 30일 후 영구 삭제)

**Response** `204 No Content`

---

### PATCH /maps/{mapId}/nodes
Autosave — 맵 변경 patch 저장

> 클라이언트가 편집 작업을 debounce 후 전송하는 autosave 엔드포인트.  
> `baseVersion`은 클라이언트가 인지한 마지막 버전이며, 서버의 `currentVersion`과 불일치 시 409를 반환한다.  
> `patchId`는 멱등성 키로 동일 patchId의 중복 처리를 방지한다.

**Request Body**
```json
{
  "clientId": "cli_abc123",
  "patchId": "p_1710598325_001",
  "baseVersion": 128,
  "timestamp": "2026-03-29T14:32:05.123Z",
  "patches": [
    {
      "op": "add",
      "nodeId": "uuid-new",
      "data": { "parentId": "uuid-parent", "text": "New Node", "orderIndex": 1.5 }
    },
    {
      "op": "update",
      "nodeId": "uuid-...",
      "data": { "text": "Updated Text" }
    },
    {
      "op": "delete",
      "nodeId": "uuid-..."
    },
    {
      "op": "move",
      "nodeId": "uuid-...",
      "data": { "parentId": "uuid-...", "orderIndex": 2.0 }
    }
  ]
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|:---:|------|
| `clientId` | string | ✅ | 클라이언트 식별자 |
| `patchId` | string | ✅ | 멱등성 키 (중복 처리 방지) |
| `baseVersion` | number | ✅ | 클라이언트가 인지한 마지막 버전 |
| `timestamp` | string (ISO 8601) | ❌ (optional) | 패치 생성 시각 — 실물 DTO 에서 선택 필드 |
| `patches` | Array | ✅ | 변경 작업 목록 |
| `patches[].op` | `"add"` \| `"update"` \| `"delete"` \| `"move"` | ✅ | 작업 종류 |
| `patches[].nodeId` | string | ✅ | 대상 노드 UUID |
| `patches[].data` | Partial\<NodeObject\> | ❌ | `"delete"` 시 생략, 나머지는 변경 필드만 포함 |

**Response** `200 OK`
```json
{
  "newVersion": 129,
  "conflicts": []
}
```

| 필드 | 타입 | 설명 |
|------|------|------|
| `newVersion` | number | 서버 반영 후의 새 버전 번호 |
| `conflicts` | string[] | 충돌 발생 nodeId 목록 (LWW 적용 후 패배한 항목) |

**버전 충돌 시** `409 Conflict`
```json
{ "error": "VERSION_CONFLICT", "currentVersion": 130 }
```

**중복 패치 시** `409 Conflict`
```json
{ "error": "DUPLICATE_PATCH", "patchId": "p_1710598325_001" }
```

---

## 3. Nodes `[구현됨]`

> 정규화 노드 경로는 **실존·가동 중**이다 (스냅샷 경로와 병행 — 프런트는
> 현재 스냅샷 경로만 사용). "현재 구현" 절의 표 21~26 참조.

### POST /maps/{mapId}/nodes
노드 생성

**Request Body**
```json
{
  "parentId": "uuid-...",
  "text": "New Node",
  "layoutType": "tree-right",
  "orderIndex": 1.5
}
```

**Response** `201 Created` → NodeObject

---

### PATCH /nodes/{nodeId}
노드 속성 업데이트

**Request Body** (변경 필드만)
```json
{
  "text": "Updated Text",
  "layoutType": "radial-bidirectional",
  "collapsed": false,
  "style": {
    "fillColor": "#FFE08A",
    "fontSize": 16
  }
}
```

> API: `style` 키 사용 / DB 컬럼: `style_json` — 서비스 레이어에서 변환

---

### DELETE /nodes/{nodeId}
노드 삭제 (하위 subtree cascade)

**Response** `204 No Content`

---

### PATCH /nodes/{nodeId}/move
노드 이동 (부모 변경)

**Request Body**
```json
{
  "newParentId": "uuid-...",
  "orderIndex": 2.0
}
```

---

### PATCH /nodes/{nodeId}/layout
노드 레이아웃 변경

**Request Body**
```json
{ "layoutType": "tree-down" }
```

**Edge 자동 결정 정책**

`layoutType` 변경 시 서버/클라이언트는 별도 파라미터 없이 아래 규칙으로 연결선(Edge) 타입을 **자동 전환**한다.

| layoutType 계열 | Edge 타입 (자동) | 연결선 형태 |
|---|---|---|
| `radial-*` | `curve-line` | Cubic Bezier 곡선 |
| `tree-*` / `hierarchy-*` / `process-tree-*` / `freeform` / `kanban` | `tree-line` | 직각선 (Orthogonal) |

> - `line_type` / `connector_style` 파라미터는 불필요 — 레이아웃값으로 자동 결정  
> - `straight`(대각선) 타입은 사용하지 않음  
> - 참조: `docs/03-editor-core/edge-policy.md §3`

---

## 4. Export `[미구현]`

> 상세 동작 정의: `docs/04-extensions/import-export/20-export.md`

### POST /maps/{mapId}/export
Export 작업 요청 (Markdown 또는 HTML)

**Request Body**
```json
{
  "format": "markdown",
  "exportMode": "basic",
  "includeCollapsed": true,
  "includeTags": true,
  "includeNotes": true,
  "includeLinks": true,
  "imageHandling": "omit",
  "scope": "full",
  "rootNodeId": null
}
```

> 상세 동작 정의는 `docs/04-extensions/import-export/20-export.md` 참조
| 필드 | 타입 | 필수 | 설명 |
|------|------|:---:|------|
| `format` | `"markdown"` \| `"html"` | ✅ | 내보내기 포맷 |
| `exportMode` | `"basic"` \| `"extended"` | ❌ | Markdown 전용. `"extended"` 시 YAML Front Matter 포함 (기본: `"basic"`) |
| `includeCollapsed` | boolean | ❌ | 접힌 노드 포함 여부 (기본: true) |
| `includeTags` | boolean | ❌ | 태그 포함 여부 (기본: true) |
| `includeNotes` | boolean | ❌ | 노드 메모 포함 여부 (기본: true) |
| `includeLinks` | boolean | ❌ | 링크 포함 여부 (기본: true) |
| `imageHandling` | `"omit"` \| `"alt-text"` \| `"link"` \| `"embed"` | ❌ | 배경 이미지 처리 (Markdown 기본: `"omit"`, HTML 기본: `"embed"`) |
| `scope` | `"full"` \| `"subtree"` | ❌ | 내보내기 범위 (기본: `"full"`) |
| `rootNodeId` | string \| null | ❌ | `scope="subtree"` 시 기준 노드 UUID |

**Response** `202 Accepted` (비동기 Job)
```json
{
  "jobId": "uuid-...",
  "status": "pending"
}
```

> 소형 맵(≤ 200 nodes)은 즉시 변환하여 `200 OK`로 반환 (`Content-Disposition: attachment`).

---

### GET /maps/{mapId}/export/{jobId}
Export 작업 상태 조회

**Response** `200 OK`
```json
{
  "jobId": "uuid-...",
  "status": "done",
  "downloadUrl": "https://storage.../exports/map.md",
  "expiresAt": "2026-03-30T00:00:00Z"
}
```

> 상세 동작 정의는 `docs/04-extensions/import-export/20-export.md` 참조
`status`: `pending` | `processing` | `done` | `error`

---

## 4-1. Import `[미구현]`

> 상세 동작 정의: `docs/04-extensions/import-export/21-import.md`

### POST /maps/{mapId}/import
현재 맵에 노드 추가 (Markdown 가져오기)

**Request Body**
```json
{
  "nodes": { }
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|:---:|------|
| `nodes` | NodeTree | ✅ | 클라이언트에서 파싱한 노드 트리 (Markdown → AST → NodeTree 변환 결과) |

**Response** `200 OK`
```json
{
  "importedCount": 24
}
```

> `POST /maps` 에 `nodes` 파라미터를 추가하면 새 맵 생성과 동시에 가져오기가 가능하다 (아래 참조).

---

> **`POST /maps` 업데이트 — `nodes` 파라미터 추가**
>
> 새 맵 생성과 동시에 Markdown 가져오기를 처리하는 경우, 기존 `POST /maps` 요청 Body에 `nodes` 필드를 포함한다.
>
> ```json
> {
>   "title": "가져온 맵 제목",
>   "workspaceId": "uuid-...",
>   "defaultLayoutType": "radial-bidirectional",
>   "nodes": { }
> }
> ```
>
> `nodes` 가 포함된 경우 서버는 맵 생성 후 `POST /maps/{mapId}/import` 와 동일한 방식으로 노드 트리를 삽입한다.

---

## 5. 노드 배경 이미지 (Node Background Image) `[미구현]`

### PATCH /nodes/{nodeId}/background-image
노드 배경 이미지 설정 (preset 또는 업로드된 이미지 적용)

**Request Body — preset 타입**
```json
{
  "type": "preset",
  "assetId": "preset_img_102",
  "url": "https://cdn.example.com/assets/preset/102.png",
  "fit": "cover",
  "position": "center",
  "overlayOpacity": 0.28,
  "overlayColor": "#000000"
}
```

**Request Body — upload 타입**
```json
{
  "type": "upload",
  "fileId": "file_abc123",
  "url": "https://storage.example.com/uploads/node/bg.png",
  "fit": "cover",
  "position": "center",
  "overlayOpacity": 0.2,
  "overlayColor": "#000000"
}
```

**Response** `200 OK`
```json
{
  "nodeId": "uuid-...",
  "backgroundImage": {
    "type": "upload",
    "fileId": "file_abc123",
    "url": "https://storage.example.com/uploads/node/bg.png",
    "fit": "cover",
    "position": "center",
    "overlayOpacity": 0.2,
    "overlayColor": "#000000"
  }
}
```

> 저장 위치: `nodes.style_json` 내 `backgroundImage` 키 (MVP)

---

### DELETE /nodes/{nodeId}/background-image
노드 배경 이미지 제거

**Response** `204 No Content`

> `nodes.style_json` 에서 `backgroundImage` 키 삭제

---

### POST /nodes/{nodeId}/background-image/upload
배경 이미지 파일 직접 업로드

**Request** `multipart/form-data`
```
file: (binary)
```

**Response** `201 Created`
```json
{
  "fileId": "file_abc123",
  "url": "https://storage.example.com/uploads/nodes/{nodeId}/bg.png",
  "width": 1280,
  "height": 720,
  "mimeType": "image/png",
  "fileSizeBytes": 204800
}
```

> Supabase Storage `uploads` 버킷에 저장

---

### GET /assets/presets/background-images
배경 이미지 프리셋 목록 조회 (인증 불필요)

**Response** `200 OK`
```json
{
  "presets": [
    {
      "assetId": "preset_img_101",
      "name": "Blue Sky",
      "thumbnailUrl": "https://cdn.example.com/assets/preset/101_thumb.png",
      "url": "https://cdn.example.com/assets/preset/101.png"
    }
  ]
}
```

---

## 6. 태그 (Tags) `[미구현]`

### GET /tags
내 태그 목록 조회 (개인 태그 + 멤버인 워크스페이스 공유 태그 포함)

**Query Parameters**

| 파라미터 | 필수 | 설명 |
|---------|:---:|------|
| `workspaceId` | ❌ | 특정 워크스페이스의 공유 태그만 조회 |

**Response** `200 OK`
```json
{
  "tags": [
    { "tagId": "uuid-...", "name": "중요", "color": "#FF5733", "workspaceId": null },
    { "tagId": "uuid-...", "name": "팀공유태그", "color": "#3399FF", "workspaceId": "uuid-..." }
  ]
}
```

---

### POST /tags
태그 생성

> - `workspaceId` 생략 시: 개인 태그 생성 (`tags.workspace_id = NULL`)
> - `workspaceId` 지정 시: 워크스페이스 공유 태그 생성 (멤버 전원 사용 가능)

**Request Body**
```json
{
  "name": "중요",
  "color": "#FF5733",
  "workspaceId": "uuid-..."  // optional — 생략 시 개인 태그
}
```

**Response** `201 Created`
```json
{
  "tagId": "uuid-...",
  "name": "중요",
  "color": "#FF5733",
  "workspaceId": "uuid-..."  // null if 개인 태그
}
```
```

---

### PATCH /tags/{tagId}
태그 수정 (이름/색상)

**Request Body** (변경 필드만)
```json
{ "color": "#33A1FF" }
```

---

### DELETE /tags/{tagId}
태그 삭제 (node_tags cascade 포함)

**Response** `204 No Content`

---

### POST /nodes/{nodeId}/tags
노드에 태그 추가

**Request Body**
```json
{ "tagId": "uuid-..." }
```

**Response** `201 Created`
```json
{
  "nodeId": "uuid-...",
  "tagId": "uuid-...",
  "createdAt": "2026-03-29T00:00:00Z"
}
```

---

### DELETE /nodes/{nodeId}/tags/{tagId}
노드에서 태그 제거

**Response** `204 No Content`

---

### GET /nodes/{nodeId}/tags
노드에 붙은 태그 목록 조회

**Response** `200 OK`
```json
{
  "tags": [
    { "tagId": "uuid-...", "name": "중요", "color": "#FF5733" }
  ]
}
```

---

### GET /maps/{mapId}/tags
맵에 사용된 태그 전체 조회 (필터링용)

**Response** `200 OK`
```json
{
  "tags": [ ...Tag[] ],
  "usageCount": { "uuid-...": 5, "uuid-...": 2 }
}
```

---

## 7. Node Indicator `[미구현]`

Indicator = 노드 하단에 표시되는 요약 배지 (메모/링크/첨부/미디어/태그 수)

### GET /nodes/{nodeId}/indicator
노드 Indicator 데이터 조회

**Response** `200 OK`
```json
{
  "nodeId": "uuid-...",
  "hasNote": true,
  "notePreview": "첫 줄 미리보기...",
  "linkCount": 2,
  "attachmentCount": 1,
  "hasMedia": false,
  "tagCount": 3,
  "tags": [
    { "tagId": "uuid-...", "name": "중요", "color": "#FF5733" }
  ]
}
```

---

### GET /nodes/{nodeId}/note
노드 메모 조회

**Response** `200 OK`
```json
{
  "nodeId": "uuid-...",
  "content": "메모 내용...",
  "updatedAt": "2026-03-29T00:00:00Z"
}
```

---

### PUT /nodes/{nodeId}/note
노드 메모 저장 (upsert)

**Request Body**
```json
{ "content": "메모 내용..." }
```

**Response** `200 OK`

---

### DELETE /nodes/{nodeId}/note
노드 메모 삭제

**Response** `204 No Content`

---

### GET /nodes/{nodeId}/links
노드 링크 목록 조회

**Response** `200 OK`
```json
{
  "links": [
    { "linkId": "uuid-...", "url": "https://example.com", "label": "참고 자료" }
  ]
}
```

---

### POST /nodes/{nodeId}/links
링크 추가

**Request Body**
```json
{ "url": "https://example.com", "label": "참고 자료" }
```

**Response** `201 Created`

---

### DELETE /nodes/{nodeId}/links/{linkId}
링크 삭제

**Response** `204 No Content`

---

### GET /nodes/{nodeId}/attachments
첨부파일 목록 조회

**Response** `200 OK`
```json
{
  "attachments": [
    {
      "attachmentId": "uuid-...",
      "filename": "report.pdf",
      "mimeType": "application/pdf",
      "fileSizeBytes": 1048576,
      "url": "https://storage.example.com/attachments/..."
    }
  ]
}
```

---

### POST /nodes/{nodeId}/attachments
첨부파일 업로드

**Request** `multipart/form-data`
```
file: (binary)
```

**Response** `201 Created`

---

### DELETE /nodes/{nodeId}/attachments/{attachmentId}
첨부파일 삭제

**Response** `204 No Content`

---

## 8. Publish (퍼블리싱 — 2026-09-04 구현 · 2026-09-05 상태 셋)

> **용어**: 행위·상태는 **퍼블리싱**이다(퍼블리싱 등록 · 퍼블리싱 중 ·
> 퍼블리싱 취소). "공개 URL · 공개 뷰" 는 결과물의 성질을 가리키는 말로만
> 남는다 (2026-09-05 사용자 결정, `27-publish-share.md` 머리말).
>
> ★ **등록과 노출은 다르다** (2026-09-05). `POST` 는 **등록**이고
> `PATCH` 는 **상태 전환**(비공개 ↔ 무료공개)이다. **주소는 등록에
> 붙으므로 상태를 오가도 그대로다.** 주소를 죽이는 것은 `DELETE`
> (등록 취소) 하나뿐이고, 그 뒤 다시 등록하면 새 주소다.

설계: `docs/04-extensions/publish/27-publish-share.md`

브라우저 주소는 `/p/{publishId}` 이고 **API 경로는 `/published/{publishId}`** 다.
`publishId` 는 소문자·숫자 12자(헷갈리는 글자 `0 o 1 l i` 제외).

### GET /maps/{mapId}/publish-status
퍼블리싱 상태. 맵을 **볼 수 있는 사람**이면 누구나.

**Response** `200 OK`
```json
{ "available": true, "publishId": "abcdefghjkmn", "publishedAt": "2026-09-04T00:00:00Z",
  "hasPreview": true, "publishable": true,
  "visibility": "public", "canSetVisibility": true }
```

* `visibility` — 지금 상태. **등록돼 있을 때만** 온다.
  `private` 비공개(보관) · `public` 무료공개 · `paid` 유료공개(준비 중).
* `canSetVisibility` — 이 서버가 상태 전환을 할 수 있는가
  (`published_maps.visibility` 칸이 있는가). `false` 면 화면은 전환 단추를
  **아예 그리지 않는다** — 눌러 보고 나서야 실패를 만나지 않게. 칸이 없는
  서버에서는 등록된 것이 전부 `public` 이다(지금까지의 동작).
* `hasPreview` — 미리보기 실루엣이 올라와 있는가 (27a §2).
* `publishable` — 이 맵을 **새로 퍼블리싱할 수 있는가**. **협업맵이면 `false`**
  이고 `blockedReason` 에 사람이 읽는 이유가 함께 온다 (2026-09-05 결정,
  `27-publish-share.md` §6). 규칙과 문장을 서버가 갖는 이유는 화면이 같은
  판정을 한 벌 더 가지면 언젠가 서버와 다른 말을 하기 때문이다.
  이미 퍼블리싱 중인 맵은 이 값이 `false` 여도 **링크는 살아 있다**.
* `available:false` 는 **오류가 아니라 값**이다 — 이 서버에 `published_maps`
  표가 없다(스키마 델타 미적용). 화면은 이 값을 보고 버튼 대신 안내를 낸다.
* 퍼블리싱 중이 아니면 `publishId` · `publishedAt` 이 `null`.

---

### POST /maps/{mapId}/publish
맵을 **퍼블리싱 문서함에 등록**한다. **맵 주인만.** (편집자·열람자는 `403`,
볼 수 없는 맵은 `404` — 없는 맵과 구분하지 않는다.)

**Request Body** (선택)
```json
{ "visibility": "private" }
```
API 기본은 `"public"`(무료공개) — 하위호환이고, `visibility` 칸이 없는
서버에서 등록이 막히지 않게 하기 위해서다. **화면은 언제나 명시적으로
`"private"` 을 보낸다**(등록은 보관으로 시작한다 — `27-publish-share.md` §6.6).
`"private"` 이면 **주소만 만들고 남에게는 열지 않는다**(보관).

**협업맵은 `403`** — 퍼블리싱은 단독맵만 된다(2026-09-05 결정).
**중단**과 **미리보기 올리기**는 협업맵이어도 된다: 이미 열린 것을 닫는
길까지 막으면 되돌릴 수 없다.

**멱등** — 이미 퍼블리싱 중이면 **그 링크를 그대로** 돌려준다. 두 번
눌렀다고 이미 보낸 링크를 죽이지 않는다.

★ **등록을 취소한 뒤 다시 부르면 새 주소다.** 옛 주소는 되살아나지 않는다.
잠시 내리는 것은 이것이 아니라 아래 `PATCH` 다 (`27-publish-share.md` §6.4).

★ **무료공개 중이면 그 맵은 읽기 전용이 된다** — `PUT /maps/{id}/document`
가 `403` 이다. 고치려면 **비공개(보관)로 바꾼다**(§6.2). `GET …/document`
응답의 `published: true` 가 그 사실을 알려 준다 — 그 값은 "등록됐다" 가
아니라 **"지금 남에게 열려 있다"** 는 뜻이다.

**Response** `200 OK` — `publish-status` 와 같은 모양
```json
{ "available": true, "publishId": "abcdefghjkmn", "publishedAt": "2026-09-04T00:00:00Z" }
```

`503` — 이 서버에 퍼블리싱 표가 없다(이유 문장을 함께 준다).

---

### PATCH /maps/{mapId}/publish
**상태 전환** — 비공개(보관) ↔ 무료공개. **맵 주인만.**

**Request Body**
```json
{ "visibility": "private" }
```

**Response** `200 OK` — `publish-status` 와 같은 모양

* ★ **주소는 그대로다.** 홈페이지에 걸어 둔 링크가 죽지 않는다.
* `private` 이면 `GET /published/{publishId}` · 미리보기 · 공개 첨부가
  **모두 404** 가 된다(본문만 닫고 사진을 남기면 내용이 짐작된다).
  그리고 그 맵을 **다시 고칠 수 있게 된다**.
* `404` — 등록돼 있지 않다(먼저 `POST` 로 등록해야 한다).
* `400` — `paid` 또는 모르는 값. **유료공개는 이 문으로 바꾸지 않는다** —
  값 매기기(`PATCH …/publish/price`)가 값과 상태를 함께 움직인다
  (2026-09-21). 이 문으로도 되게 두면 **값 없는 유료 맵**이 생긴다.
* `503` — 이 서버에 `published_maps.visibility` 칸이 없다(이유를 말한다).

협업맵 여부는 여기서 보지 않는다 — 이미 등록된 것을 **닫는 쪽**으로
움직이는 길까지 막으면 되돌릴 수 없다(`DELETE` 와 같은 이유).

---

### PATCH /maps/{mapId}/publish/listed
**지식창고에 올린다 / 내린다** (2026-09-12 · 동작 정리 2026-09-18). **맵 주인만.**

**Request Body**
```json
{ "listed": true }
```

**Response** `200 OK` — `publish-status` 와 같은 모양 (`listed`·`canSetListed` 포함)

★ **퍼블리싱과 지식창고는 목적이 다른 두 기능이다** (2026-09-18 사용자 정리).

| | 퍼블리싱 | 지식창고 |
|---|---|---|
| 무엇 | `/p/{id}` **주소를 만든다** | **불특정 다수**에게 공개한다 |
| 쓰는 자리 | 내 블로그에 붙이거나 특정인에게 메일로 보낸다 | 둘러보는 사람이 찾게 한다 |
| 주소 | 만든다 | **따로 만들지 않는다** — 같은 주소를 쓴다 |
| 하위 구분 | 비공개(보관) ↔ **링크 공개** | **무료공개** / **유료공개** |

> 그래서 화면에서 `visibility='public'` 을 **"무료공개" 라고 부르지 않는다** —
> **"링크 공개"** 다. 무료/유료는 지식창고의 구분이라, 둘 다 "공개" 라고
> 부르면 저자는 무엇이 다른지 알 수 없다(실제로 "같은 개념 아니냐" 는 물음을
> 받았다). **DB 값은 그대로** `'public'` 이다 — 바꾼 것은 사람에게 보이는 말뿐.

★ **켤 때는 앞 단계를 서버가 해 준다** (2026-09-18). 지식창고에 올리려면
주소가 있어야 하고(등록) 남이 열 수 있어야 한다(공개). 그래서 `listed:true`
하나로:

1. 등록이 없으면 **등록한다**(`publish()` 를 거치므로 협업맵 거절 같은
   규칙은 그대로 한 곳에 있다)
2. 비공개(보관)면 **공개로 바꾼다**

전에는 등록이 없으면 `404 "먼저 퍼블리싱해 주세요"` 였는데, 그건 **우리
내부 순서를 사용자에게 외우게 하는** 것이었다. 올리기를 누른 뜻이 이미
"손님에게 보여 달라" 다. 넓어지는 쪽이라 조심스럽지만 **저자가 직접 누른
경우에만** 일어난다.

★ **내릴 때는 아무것도 되돌리지 않는다.** 목록에서만 빠지고 주소는 살아
있어 링크를 가진 사람은 그대로 읽는다. 주소를 죽이는 것은 [퍼블리싱 취소]다.

* 켜면 `/p/{id}` 카드의 `robots` 가 **`index, follow`** 로 바뀐다
  (끄면 `noindex, nofollow`).
* `400` — `listed` 가 없거나 참/거짓이 아니다.
* `403` — 퍼블리싱할 수 없는 맵이다(협업맵 등) — `publish()` 의 규칙이 그대로 온다.
* `404` — 내릴 때 등록이 없다. (켤 때는 위 ①이 만들어 주므로 나지 않는다.)
* `503` — 이 서버에 `published_maps.listed` 칸이 없다(이유를 말한다).

검증: e2e277 — 등록 없는 맵을 한 번에 올려 목록에 뜨는 것까지.

★ **유료 맵을 올려도 값이 내려가지 않는다** (2026-09-21). 위 ②는
**비공개(보관)일 때만** 공개로 바꾼다. `!== 'public'` 으로 두면 유료 맵을
지식창고에 올리는 순간 값이 조용히 내려가, 판다고 올린 것이 공짜가 된다 —
그 사이에 받아 간 사람이 있어 되돌릴 수도 없다.

---

### PATCH /maps/{mapId}/publish/price
**값 매기기 · 값 내리기** (2026-09-21, 27b §4.1). **맵 주인만.**

**Request Body**
```json
{ "priceKrw": 4900 }     // 값을 매긴다 → visibility 가 'paid' 로
{ "priceKrw": null }     // 값을 내린다 → visibility 가 'public' 로
```

**Response** `200 OK` — `publish-status` 와 같은 모양 (`priceKrw`·`canSetPrice` 포함)

★ **값과 상태가 한 문으로 함께 움직인다.** "유료로 바꾼다" 와 "값을 넣는다"
를 둘로 두면 그 사이에 창을 닫은 맵이 **값 없는 유료 맵**으로 남는다 —
손님에게는 "판다" 고 하면서 살 수는 없는 상태다.

★ **`paid_at` 은 처음 유료가 된 시각이다.** 무료로 내렸다 다시 올려도
덮어쓰지 않는다 — "언제부터 팔았나" 는 이력이라, 값을 한 번 내렸다는
이유로 지워질 것이 아니다.

* 값 범위는 **1,000 ~ 100,000원**. 상한이 없으면 자릿수를 하나 더 쳐서
  `49,000,000원` 짜리 맵이 지식창고 첫 줄에 걸린다 (27b §8.3).
* `400` — 정수가 아니다 · 범위를 벗어났다 · 숫자도 null 도 아니다.
* `403` — 협업맵이다(단독맵만 판다 — 27a §5.0 여럿의 몫을 나누는 문제를
  만들지 않는다). **값을 내리는 쪽은 이 검사를 하지 않는다** — 되돌리는
  길까지 막으면 안 된다.
* `404` — 퍼블리싱 등록이 없다.
* `503` — 이 서버에 `published_maps.price_krw` 칸이 없다.
  (값을 **내리는** 쪽은 503 을 내지 않는다 — 칸이 없는 서버에서 "무료" 는
  이미 이루어진 일이다. 멱등.)

★ **값을 매겨도 팔 수 있는 것은 아니다.** 결제·정산은 유료 모듈(pro)의
일이라, 화면은 `GET /v1/features` 의 `map-sales` 가 켜져 있을 때만 값
칸을 그린다. 코어가 하는 일은 **자르는 것**뿐이다 (27b §9).

검증: e2e294.

---

### DELETE /maps/{mapId}/publish
퍼블리싱 **등록 취소** (`unpublished_at` 설정). **맵 주인만.**
이미 취소돼 있어도 성공이다(멱등).

★ **공개 중에는 취소할 수 없다 — `409`** (2026-09-05 사용자 결정).
먼저 `PATCH` 로 **비공개(보관)** 로 바꿔야 한다. 취소는 주소를 영구히
죽이는 일이고 되돌릴 수 없어서, **한 단계를 먼저 지나게** 한다 — 비공개로
바꾸는 순간 이미 남에게는 닫히므로 급한 일은 그 한 걸음으로 해결된다
(`27-publish-share.md` §6.5). `visibility` 칸이 없는 서버에서는 이 문을
세우지 않는다(그 서버에는 비공개로 바꾸는 길 자체가 없다).

★ **이것만이 주소를 죽인다 — 영구히.** 다시 등록하면 새 주소가 나온다.
미리보기 실루엣 파일도 링크를 따라가므로 함께 사라진다.
**잠시 내리는 것은 위의 `PATCH` 다.**

**Response** `204 No Content`

---

### GET /published
**진열대 목록** (**인증 불필요**, 2026-09-12).

**Query** `limit`(1~100, 기본 24) · `cursor`(앞 응답의 `nextCursor`) ·
`q`(검색어, 100자에서 자름)

**Response** `200 OK`
```json
{
  "items": [
    { "publishId": "9v7tucudzufy", "title": "…", "publishedAt": "2026-09-12T…",
      "hasPreview": true, "nodeCount": 166, "matchCount": 3,
      "priceKrw": null }
  ],
  "nextCursor": "2026-09-12T03:44:48.921Z|9v7tucudzufy"
}
```

★ **`q` 는 이름 + 맵 내용을 찾는다** (2026-09-17 사용자 요청). 문서함 검색
(`GET /maps?q=`)과 **같은 색인**(`map_documents.search_text` — 저장할 때
트리거가 노드·노트·태그·링크·첨부 이름을 한 줄씩 모아 둔다)을 쓴다. 두
검색이 다른 결과를 내면 사용자는 어느 쪽이 맞는지 알 수 없다.

* `matchCount` 는 **검색 중일 때만** 온다 — 그 맵의 **내용**에서 맞은 줄 수다.
  이름이 맞은 것은 화면이 글자를 강조해 보여 주므로 건수로 말하지 않는다.
  색인은 뿌리 노드(= 맵 이름)도 한 줄로 담으므로, 이름이 맞으면 그 한 줄도
  건수에 든다.
* **검색이 진열 조건을 넓히지 않는다.** 내용을 훑는 CTE 안에서도
  `published_maps` 로 조인해 **진열된 맵만** 본다 — 바깥 WHERE 가 한 번 더
  거르지만, 비인증 문에서 "어차피 밖에서 거른다" 는 기대에 기대지 않는다.
* 검색어는 `common/search-term.ts` 한 벌로 다듬는다: **제어문자를 지우고**
  (NUL 한 글자로 `22021` 500 이 났다 — 2026-09-17 실측), 100자에서 자르고,
  ILIKE 패턴 문자(`%`·`_`·`\`)를 이스케이프한다. 공백뿐이면 검색이 아니다.
* 이 서버에 `map_documents.search_text` 칸이 없으면 **이름만** 찾는다
  (검색이 통째로 죽는 것보다 반쪽이라도 도는 쪽이 낫다).
* ★ **유료 맵은 2레벨 색인만 훑는다** (2026-09-21, 27b §5.3). 전문을 색인해
  두면 내용 자체는 안 나가도 **"이 맵 안에 그 말이 있다" 는 사실**이
  `내용 12건` 으로 샌다 — 사지 않은 사람이 검색어를 바꿔 가며 잘라 낸
  부분을 **스무고개로 확인**할 수 있다. 그래서 유료 맵은
  `map_documents.preview_text`(중심 + 1레벨의 글자·태그만, 노트·링크·첨부명
  제외)를 보고, `matchCount` 도 그 색인으로 센다. 제목·목차로는 여전히
  찾히므로 **발견 자체는 된다** — 파는 물건의 목차가 검색되는 것과 같다.
  그 칸이 없는 서버에서는 유료 맵을 내용 검색에서 **아예 뺀다**(전문으로
  되돌리지 않는다 — 틀렸을 때 손해가 작은 쪽).

★ **여는 조건이 본문 조회보다 하나 더 좁다** — `listed` 가 켜져 있어야
한다. 느슨하면 링크로만 나누려던 맵이 목록에 뜬다(이 기능의 가장 나쁜 실패).
거르는 것 넷: **진열 안 함 · 비공개(보관) · 등록 취소 · 휴지통 맵.**
유료공개(`paid`)는 **거르지 않는다** — 값을 붙여 목록에 올린다
(2026-09-21). 카드에 `priceKrw` 가 실린다(무료면 `null`).

★ **문서 본문(`doc`)을 주지 않는다.** 카드에 필요한 것만 준다 — 목록 하나로
남의 맵 내용을 통째로 긁어 가는 길을 만들지 않는다.

* `nodeCount` 는 옛 저장본에서 `null` 이다(화면이 `—` 로 그린다).
* 커서는 `published_at|publish_id` 다. **같은 시각이 둘일 수 있어** 두 번째
  열쇠를 둔다 — 아니면 그 경계의 한 줄이 영영 안 나온다.
* 이 서버에 `listed` 칸이 없으면 **빈 목록**이다(500 이 아니다).
* 라우트 선언은 `:publishId` **보다 먼저** 와야 한다 — 뒤에 두면 `/published`
  가 슬러그 하나로 잡혀 404 가 된다.

---

### GET /published/{publishId}
공개 맵 데이터 조회 (**인증 불필요**)

**Response** `200 OK`
```json
{
  "publishId": "abcdefghjkmn",
  "mapId": "uuid-...",
  "title": "My Map",
  "doc": { "v": 2, "map": { }, "editor": { } },
  "publishedAt": "2026-09-04T00:00:00Z",
  "updatedAt": "2026-09-04T00:00:00Z",
  "locked": false,
  "priceKrw": null
}
```

★ **유료 맵이면 `locked: true` 이고 `doc` 이 잘려 온다** (2026-09-21, 27b §5.1).

```json
{
  "locked": true,
  "priceKrw": 4900,
  "doc": { "map": { } },
  "stats": { "nodeCount": 166, "maxDepth": 7, "attachmentCount": 3,
             "noteCount": 12, "imageCount": 2, "hiddenCount": 143 }
}
```

* 남는 것: **중심 + 1레벨 가지**의 글자·색·모양·레이아웃·형제 순서.
* 지우는 것: **3레벨 이하 전부**, 그리고 깊이와 무관하게 **모든 노트 ·
  첨부 · 링크 · 사진**. 2레벨 노드의 노트 안에 본문이 통째로 들어 있는
  맵이 흔해서, 깊이만 보고 자르면 *잘라 낸 줄 알고 전문을 내보낸다.*
* `stats` 는 **자르기 전**의 규모다 — 손님이 살지 정하는 근거이므로
  숨기지 않는다 (27b §8.2).
* 자르는 쪽이 **코어**에 있다. 유료 모듈이 안 실린 서버에서 유료 맵을
  열면 *"전문이 새는 것이 아니라 미리보기만 나오는"* 것이 옳다 —
  반대로 두면 모듈이 빠진 순간 전부 공개된다 (27a §7.1).
* 구현은 `publish/trim-for-preview.ts`. **남길 칸만 적는다**(allowlist) —
  노드에 새 내용 칸이 늘어도 기본이 '안 내보낸다' 다.

* `doc` 은 `GET /maps/{mapId}/document` 와 **같은 저장 스냅샷**이다
  (노드 표를 따로 열지 않는다 — 열어 주는 문은 하나다).
* **무료공개·유료공개일 때만 열린다** (2026-09-05 · 유료 2026-09-21).
  보관(비공개)이면 주소가 살아 있어도 `404` 다 — 없는 링크와 **같은
  문장**이다. 유료를 닫아 버리면 손님이 살 물건을 볼 수 없어서 연다 —
  대신 잘라서 준다. 이 조건은 네 길(`본문` · `og.html` · `preview.png` ·
  지식창고 목록)이 **같은 한 줄**(`openWhere`)을 쓴다: 하나만 느슨해도
  전부 새고, 그 하나가 어디인지 찾을 방법이 없다 (27b §5.2).
* **공개하는 동안 이 판은 바뀌지 않는다.** 공개 중에는 편집이 막히기
  때문이다 — 저자가 고치려면 비공개로 바꿔야 하고, 그러면 이 주소도 함께
  닫힌다. 독자가 보는 판은 **열려 있는 동안 하나**다.
* `404` — 없는 링크 · 취소된 링크 · 휴지통에 든 맵을 **구분하지 않는다.**
* `400` — 슬러그 모양(`[a-z0-9]{6,20}`)이 아니다.

---

### GET /published/{publishId}/og.html
**링크 카드·검색이 읽는 `<head>` 조각** (인증 불필요, `text/html`).
2026-09-06 · 설계 `27-publish-share.md` §5.6.

nginx 가 `/p/{id}` 를 낼 때 **SSI 로 이것만 끼워 넣는다** — 페이지를 통째로
서버가 만들지 않으므로 번들 파일 이름(해시)을 서버가 알 필요가 없다.

**Response** `200 OK` (조각, 완전한 문서가 아니다)
```html
<title>맵 이름 · EasyMindMap</title>
<meta name="description" content="중심 주제 — 가지1 · 가지2 · …" />
<meta name="robots" content="noindex, nofollow" />
<link rel="canonical" href="https://app.example.com/p/abcdefghjkmn" />
<meta property="og:type" content="article" /> … og:title · og:description · og:url
<meta property="og:image" content="https://api.example.com/v1/published/abcdefghjkmn/preview.png" />
<meta name="twitter:card" content="summary_large_image" /> …
```

* **여는 조건은 본문과 같다** — 무료공개 중일 때만. 보관(비공개)·등록 취소·
  휴지통은 **404** 이고, nginx 는 조용히 넘어간다(`ssi_silent_errors`).
* 소개(`description`)는 **중심 주제와 첫 가지 이름들**까지다 — 맵 속내용은
  싣지 않는다. 미리보기 그림은 **글자를 한 자도 그리지 않은** 실루엣이다(27a §2.1).
* 미리보기가 없으면 `og:image` 를 빼고 `twitter:card` 는 `summary` 다.
* `robots` 는 **`noindex`** — 링크 카드는 이것과 무관하게 뜬다. 검색 노출은
  저자가 고를 칸(`listed`)이 생긴 뒤에 연다.
* 주소는 `PUBLIC_APP_URL`(사람이 여는 곳)과 **이미 있던** `PUBLIC_API_URL`
  (우리 API 의 공개 주소)이 알려 준다. 없으면 프록시가 준
  `X-Forwarded-Host`·`Host` 로 짐작한다.

---

### GET /maps/{mapId}/publish/preview
**주인이 보는** 미리보기 실루엣 (인증 필요). `image/png`.

★ **보관(비공개)여도 열린다** — 아래 비인증 주소는 무료공개일 때만 열리는데,
저자는 공개하기 전에 실루엣을 확인하고 다시 만들 수 있어야 한다. 그 문이
없으면 대화상자의 그림이 **깨진 채로** 뜬다(실측 2026-09-05).
`<img src>` 는 인증 헤더를 못 붙이므로 화면은 이 응답을 **blob 으로 받아**
그린다.

`404` — 등록돼 있지 않거나 미리보기가 아직 없다.

---

### PUT /maps/{mapId}/publish/preview
미리보기 실루엣 올리기 (`multipart/form-data`, 필드 이름 `file`). **맵 주인만.**

그림은 **저자의 브라우저가 만든다**(`apps/frontend/src/export/silhouette.ts`) —
서버에는 헤드리스 브라우저도 이미지 라이브러리도 없다. 여기서 하는 일은
받아서 두는 것뿐이다. 설계: `27a-paid-publish.md` §2.

* **PNG 만** 받는다. 확장자·`Content-Type` 이 아니라 **파일 앞 8바이트**로
  확인한다 — 그 둘은 보내는 쪽이 정하는 값이다.
* 최대 2MB. 게시 중이 아니면 `404`(올릴 자리가 없다).

**Response** `200 OK` — `publish-status` 와 같은 모양(`hasPreview: true`)

---

### GET /published/{publishId}/preview.png
미리보기 실루엣 (**인증 불필요**). 링크 카드(Open Graph)와 목록 썸네일이
이 주소를 그대로 쓴다.

여는 조건은 맵 본문과 같다 — 지금 그 링크로 공개 중이고, 맵이 휴지통에
있지 않아야 한다. 게시를 취소하면 파일까지 지워지므로 `404` 가 된다.

`Cache-Control: public, max-age=300` — 저자가 "다시 만들기" 를 누르면 같은
주소의 내용이 바뀌므로 길게 잡지 않는다.

**Response** `200 OK` — `image/png`

---

### GET /published/{publishId}/attachments/{attachmentId}
공개된 맵의 **사진·첨부** (**인증 불필요**). `Range` 지원.

이 문이 없으면 공개된 맵은 사진 자리마다 깨진 채로 열린다 — 사진은 대부분
서버 저장소에 있고 `GET /attachments/{id}` 는 인증을 요구한다.

여는 조건 — 셋을 모두 만족해야 한다.
1. 그 첨부가 **그 맵의 것**(`attachments.map_id`)
2. 그 맵이 **지금 그 링크로 무료공개 중**(`unpublished_at IS NULL`
   **AND `visibility = 'public'`**)
3. 맵이 휴지통에 있지 않다(`deleted_at IS NULL`)

**Response** `200 OK` (또는 `206 Partial Content`) — 파일 바이트
`404` — 위 조건 중 하나라도 아니다.

### POST /published/{publishId}/attachment
**산 사람**의 사진·첨부 (2026-09-27, 27b §8.2.2). `Range` 지원.

```json
{ "attachmentId": "uuid", "token": "emm_dl_…" }
```

위 GET 은 **무료공개(`public`)만** 연다 — 값을 매긴 맵의 사진이 주소만으로
새면 미리보기를 자른 의미가 없다. 산 사람에게는 열어야 하므로 문을 따로 둔다.

★ **POST 인 이유** — 열쇠를 주소에 실으면 주소창·referrer·프록시 로그에
남는다(27b §7.2). 본문으로만 받는다.

여는 조건 — 넷을 모두 만족해야 한다.
1. 그 첨부가 **그 맵의 것**(`attachments.map_id`)
2. 그 맵이 **유료공개 중**(`visibility = 'paid'` · `unpublished_at IS NULL`)
3. 맵이 휴지통에 있지 않다
4. ★ **유료 모듈이 "이 열쇠가 이 맵을 산 사람의 것"이라고 답한다**
   (`ProContract.saleGrantsMap` — 유료 모듈이 없거나 구현하지 않았으면 **닫는다**)

판정 **순서**가 규칙의 일부다: 1~3 을 먼저 보고 **그다음에** 4 를 묻는다.
반대로 하면 남의 맵 첨부 id 로 물어도 산 사람이면 열린다.

**Response** `200 OK` (또는 `206`) — 파일 바이트.
`Cache-Control: no-store` · `Referrer-Policy: no-referrer`
`400` — `attachmentId` 가 UUID 가 아니다
`404` — 위 조건 중 하나라도 아니다 (**없는 것과 못 여는 것을 구분하지 않는다**)

---

## 9. AI Generation `[미구현]`

### POST /ai/generate
AI 마인드맵 자동 생성

**Request Body**
```json
{
  "prompt": "Explain Kubernetes architecture",
  "maxDepth": 3,
  "maxChildrenPerNode": 5,
  "targetMapId": "uuid-..."
}
```

**Response** `200 OK` (MVP: 즉시 응답)
```json
{
  "nodes": [ ...NodeObject[] ],
  "tokensUsed": 1200
}
```

확장 시 비동기 Job:
```
POST /ai/generate → 202 { jobId }
GET  /ai/jobs/{jobId} → { status, nodes }
```

---

### POST /ai/expand
선택 노드 하위 AI 확장

**Request Body**
```json
{
  "nodeId": "uuid-...",
  "prompt": "더 자세하게",
  "maxChildren": 5
}
```

---

### POST /ai/summarize
맵 요약 텍스트 생성

**Request Body**
```json
{ "mapId": "uuid-..." }
```

**Response** `200 OK`
```json
{ "summary": "이 맵은 Kubernetes 아키텍처를 설명합니다..." }
```

---

## 10. Users (사용자 프로필 & UI 환경설정) `[미구현]`

### GET /users/me
현재 로그인 사용자 프로필 조회

**Response** `200 OK`
```json
{
  "id": "uuid-...",
  "email": "user@example.com",
  "displayName": "홍길동",
  "preferredLanguage": "ko",
  "secondaryLanguages": ["ja"],
  "skipEnglishTranslation": true,
  "defaultLayoutType": "radial-bidirectional",
  "uiPreferences": {
    "showTranslationIndicator": true,
    "showTranslationOverrideIcon": true,
    "showTagBadge": true
  },
  "createdAt": "2026-01-01T00:00:00Z"
}
```

---

### PATCH /users/me/ui-preferences
UI 표시 환경설정 업데이트 (인디케이터 ON/OFF 등)

**Request Body** (부분 업데이트 가능)
```json
{
  "showTranslationIndicator": false,
  "showTranslationOverrideIcon": true,
  "showTagBadge": true
}
```

**Response** `200 OK`
```json
{
  "showTranslationIndicator": false,
  "showTranslationOverrideIcon": true,
  "showTagBadge": true
}
```

> - `users.ui_preferences_json` JSONB 컬럼에 저장
> - 참조: `docs/03-editor-core/node/03-node-indicator.md` §23 (NODE-15)

---

## 11. Translation (다국어 번역, V2) `[미구현]`

### GET /maps/{mapId}/translations
맵 전체 노드의 번역 캐시 일괄 조회 (맵 오픈 시 배치 번역 TRANS-06)

**Query Parameters**
| 파라미터 | 필수 | 설명 |
|---------|:---:|------|
| `lang` | ✅ | 대상 언어 코드 (예: `ko`, `ja`, `en`) |

**Response** `200 OK`
```json
{
  "translations": [
    {
      "nodeId": "uuid-...",
      "targetLang": "ko",
      "translatedText": "AI 전략",
      "sourceTextHash": "a1b2c3d4",
      "modelVersion": "deepl-v2"
    }
  ]
}
```

---

### GET /maps/{mapId}/nodes/{nodeId}/translations
특정 노드의 모든 언어 번역 캐시 조회

**Response** `200 OK`
```json
{
  "nodeId": "uuid-...",
  "translations": [
    {
      "targetLang": "ko",
      "translatedText": "AI 전략",
      "sourceTextHash": "a1b2c3d4",
      "modelVersion": "deepl-v2",
      "updatedAt": "2026-04-16T00:00:00Z"
    }
  ]
}
```

---

### PUT /maps/{mapId}/nodes/{nodeId}/translations/{lang}
특정 노드의 특정 언어 번역 저장 (upsert)

> 편집자/owner 전용. 수동 번역 교정 또는 강제 번역 저장 용도.

**Request Body**
```json
{
  "translatedText": "AI 전략 수정본",
  "sourceTextHash": "a1b2c3d4"
}
```

**Response** `200 OK`
```json
{
  "nodeId": "uuid-...",
  "targetLang": "ko",
  "translatedText": "AI 전략 수정본",
  "sourceTextHash": "a1b2c3d4",
  "updatedAt": "2026-04-16T00:00:00Z"
}
```

---

### DELETE /maps/{mapId}/nodes/{nodeId}/translations/{lang}
특정 노드의 특정 언어 번역 캐시 삭제

> 삭제 후 다음 열람 시 재번역 트리거됨.

**Response** `204 No Content`

---

### POST /maps/{mapId}/translate
맵 전체 AI 일괄 번역 요청 (BullMQ 'translation' 큐)

> 번역 엔진 업그레이드 또는 맵 전체 재번역 시 사용. owner 전용.

**Request Body**
```json
{
  "targetLang": "ko",
  "forceRetranslate": false
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|:---:|------|
| `targetLang` | string | ✅ | 대상 언어 코드 |
| `forceRetranslate` | boolean | ❌ | true 시 기존 캐시 무시 후 전체 재번역 (기본: false) |

**Response** `202 Accepted`
```json
{
  "jobId": "uuid-...",
  "nodeCount": 42,
  "targetLang": "ko",
  "status": "pending"
}
```

---

### POST /maps/{mapId}/translations/batch
미번역 노드 배치 번역 요청 (TRANS-06)

**Request Body**
```json
{
  "targetLang": "ko",
  "nodeIds": ["uuid-1", "uuid-2"]
}
```

**Response** `202 Accepted`
```json
{ "jobId": "uuid-...", "nodeCount": 2 }
```

> 번역 완료 시 WebSocket `translation:ready` 이벤트로 클라이언트에 푸시 (TRANS-07)

---

### GET /maps/{mapId}/translation-policy
맵 번역 정책 조회

**Response** `200 OK`
```json
{
  "mapId": "uuid-...",
  "translationPolicy": {
    "skipLanguages": ["en"],
    "skipEnglish": true
  }
}
```

> `translationPolicy` 가 `null` 이면 사용자 기본 설정을 따름 (3단계 계층 레벨 2).

---

### PUT /maps/{mapId}/translation-policy
맵 번역 정책 저장 (전체 교체)

> owner/collab_creator 전용. `null` 전송 시 맵 정책 제거 → 사용자 기본값 복원.

**Request Body**
```json
{
  "skipLanguages": ["en", "fr"],
  "skipEnglish": null
}
```

| 필드 | 타입 | 설명 |
|------|------|------|
| `skipLanguages` | string[] | 이 맵에서 번역 생략할 언어 목록 |
| `skipEnglish` | boolean \| null | null = 사용자 기본 설정 따름 |

**Response** `200 OK`
```json
{
  "mapId": "uuid-...",
  "translationPolicy": {
    "skipLanguages": ["en", "fr"],
    "skipEnglish": null
  }
}
```

---

### PATCH /nodes/{nodeId}/translation-override
편집자 전용 — 노드 번역 강제 설정 (NODE-14, 번역 상태 인디케이터)

**Request Body**
```json
{
  "translationOverride": "force_on"
}
```

| 값 | 의미 |
|---|---|
| `"force_on"` | 강제 번역 ON (⛔ 설정도 무시) |
| `"force_off"` | 강제 번역 OFF (모든 열람자 원문) |
| `null` | 자동 정책으로 복원 |

**Response** `200 OK`
```json
{
  "nodeId": "uuid-...",
  "translationOverride": "force_on"
}
```

> - 권한: 해당 맵의 `editor` 또는 `owner`만 가능
> - 즉시 autosave 트리거
> - 참조: `docs/03-editor-core/node/03-node-indicator.md` §16 (편집자 override 아이콘 ⛔/🔁)

---

## 12. AI Workflow `[미구현]`

> 관련 PRD: `docs/04-extensions/ai/19-ai-workflow.md`

**정책**: 동시 접속자가 2명 이상인 협업 상태에서는 모든 AI Workflow API 호출을 차단한다 (`403 FORBIDDEN`).

### POST /ai/workflow/generate
step 기반 workflow 생성

**Request Body**
```json
{
  "prompt": "Ubuntu 24.04에 Apache 설치 및 Let's Encrypt SSL 발급 절차를 초보자 수준으로 설명해줘",
  "mapId": "uuid-...",
  "language": "ko"
}
```

**Response** `200 OK`
```json
{
  "nodes": [
    {
      "id": "uuid-...",
      "text": "Step 1: 패키지 업데이트",
      "workflowType": "executable",
      "stepState": "not_started",
      "note": "```bash\nsudo apt update && sudo apt upgrade -y\n```"
    }
  ],
  "tokensUsed": 1500
}
```

---

### POST /ai/workflow/resolve
특정 step node의 오류 해결

**Request Body**
```json
{
  "nodeId": "uuid-...",
  "errorMessage": "E: Package 'apache2' has no installation candidate",
  "context": "step 문맥 요약 (선택)"
}
```

**Response** `200 OK`
```json
{
  "resolution": "sudo add-apt-repository universe && sudo apt update 후 재시도",
  "updatedNote": "```bash\nsudo add-apt-repository universe\nsudo apt update\nsudo apt install apache2 -y\n```",
  "tokensUsed": 400
}
```

---

### POST /ai/workflow/cleanup
중간 실패 이력 제거 및 최종 절차 정제

**Request Body**
```json
{
  "mapId": "uuid-...",
  "nodeIds": ["uuid-1", "uuid-2"]
}
```

**Response** `200 OK`
```json
{
  "cleanedNodes": [
    { "nodeId": "uuid-1", "finalNote": "최종 성공 절차..." }
  ],
  "removedNodeIds": ["uuid-temp-1", "uuid-temp-2"]
}
```

---

### PATCH /nodes/{nodeId}/step-status
step 상태 변경

**Request Body**
```json
{
  "stepState": "in_progress"
}
```

| stepState 값 | 의미 |
|---|---|
| `not_started` | 아직 실행 안 함 |
| `in_progress` | 현재 실행 중 |
| `blocked` | 오류 등으로 진행 막힘 |
| `resolved` | blocking 해결됨 |
| `done` | 완료 |

**Response** `200 OK`
```json
{
  "nodeId": "uuid-...",
  "stepState": "in_progress",
  "updatedAt": "2026-03-31T00:00:00Z"
}
```

---


## 13. Collaboration — 협업맵 `[미구현]`

> **2026-08-18 실물 추가 — 맵 참가자(`map_members`)와 접근 판정.**
> 아래 §13-1 이후의 초대 API 는 여전히 미구현이지만, **참가자로 등록된
> 사용자는 이제 맵을 실제로 열고 저장할 수 있다.**
>
> | | 소유자 | `editor` | `viewer` |
> |---|---|---|---|
> | `GET /maps/:id`, `GET /maps/:id/document`, `GET /maps/:id/versions[/:v]` | ✅ | ✅ | ✅ |
> | `PUT /maps/:id/document`, `POST /maps/:id/edit-heartbeat`·`edit-release` | ✅ | ✅ | **403** |
> | `GET /v1/attachments/:id` (그 맵에 달린 첨부) | ✅ | ✅ | ✅ |
> | `PATCH`·`DELETE /maps/:id`, `DELETE /v1/attachments/:id` | ✅ | **404** | **404** |
>
> **2026-08-18 2차 — 공유받은 맵 목록.** `GET /v1/maps/shared` 가
> **나를 참가자로 넣은 맵**을 준다(`ownerEmail`·`role`·`shared:true` 포함).
> `GET /v1/maps` 와 **합치지 않는다**: 공유받은 맵의 `folder_id` 는
> **소유자의 폴더**라, 내 문서함 트리에 섞으면 있지도 않은 폴더 안에
> 파일이 있는 것처럼 보인다. 참가자 표가 없는 서버는 **빈 목록**(503 아님).
> `?q=` 는 **제목 + 맵 안(노드·노트·태그·링크·첨부명)** 을 찾는다
> (2026-09-07 — 전에는 제목만). 결과 항목에 `matchCount`(맵 안에서 맞은
> 건수, 0 = 이름만 맞음)가 `GET /maps?q=` 와 같은 모양으로 실린다.
> `%`·`_`·`\` 이스케이프·200자 절단도 같다. `?limit=` 기본 100, 최대 200.
>
> **참가자를 넣고 빼는 API 는 유료 모듈**이 가져온다
> (`POST/GET/DELETE /v1/collab/maps/:mapId/members`) — 코어는 표를 읽어
> 권한을 판정하기만 한다(open-core-boundary.md §6.1).
>
> 권한이 없으면 **404**(없는 맵과 구분하지 않는다 — 구분하면 맵 id 의
> 존재 여부를 알려 주는 셈이다). 열람자의 쓰기만 **403 + "이 맵에는 읽기
> 권한만 있습니다."** 로 답한다.
> 참가자 행을 만드는 **초대 API 는 유료 모듈에 있다**(`/v1/collab/maps/:id/members`).
> 설계: `../04-extensions/collaboration/27-sync-model.md` §14
>
> **2026-09-05** — 초대장(미가입자)·나가기·소유권 이전의 정본은
> [`29-invite-and-ownership-transfer.md`](../04-extensions/collaboration/29-invite-and-ownership-transfer.md)
> §6 이다. 아래 §13-1·13-5·13-6·13-7 은 그 이전의 설계본이며 경로·응답이 다르다.
>
> ⚠️ 협업 API(초대·scope·Soft Lock 등)는 전부 미구현이다. **실제 잠금은
> `map_edit_locks` 기반 단일 세션 편집 잠금 모델**로 구현되어 있다 —
> `GET /maps/:id/document?editSession=`(`editLock: 'acquired'|'busy'`) +
> `POST /maps/:id/edit-heartbeat`(TTL 60초) + `edit-release`, 저장 시 다른
> 세션 잠금이면 409. 노드 단위 Soft Lock(§13-9/13-10)과는 다른 모델이다.

> **Base URL**: `https://api.example.com/v1`  
> **인증**: 모든 엔드포인트 `Authorization: Bearer {accessToken}` 필수  
> 전체 WS 이벤트 및 상세 정책: 본 문서 §13 Collaboration / `docs/04-extensions/collaboration/25-map-collaboration.md`

### 권한 모델

| 역할 | 설명 |
|------|------|
| `collab_creator` | full scope — 맵 내 모든 노드 수정/삭제, 협업자 초대/탈퇴, 소유권 이양 가능 |
| `collab_editor` | level/node scope 내 **본인 작성 노드**만 수정/삭제 |

---

### 13-1. 협업자 초대

```
POST /maps/:mapId/collaborators
```

> `collab_creator` 권한 필요

**Request Body**
```json
{
  "email": "b@example.com",
  "scope_type": "level",
  "scope_level": 3,
  "scope_node_id": null
}
```

| 필드 | 타입 | 필수 | 설명 |
|---|---|:---:|---|
| `email` | string | ✅ | 초대할 사용자 이메일 |
| `scope_type` | `"level"` \| `"node"` | ✅ | `"full"` 선택 불가 (editor 전용 제한) |
| `scope_level` | number | scope_type=level 시 | depth ≥ scope_level 편집 가능 |
| `scope_node_id` | string(UUID) | scope_type=node 시 | 해당 노드+하위 편집 가능 |

**Response `201 Created`**
```json
{
  "id": "collab-uuid",
  "map_id": "map-uuid",
  "email": "b@example.com",
  "role": "editor",
  "scope_type": "level",
  "scope_level": 3,
  "scope_node_id": null,
  "status": "pending",
  "invite_expires_at": "2026-04-12T00:00:00Z"
}
```

**Error**
```json
// 400 — full scope 요청 시
{ "error": "INVALID_SCOPE", "message": "editor에게 full scope를 배정할 수 없습니다." }
// 403 — creator 아닌 경우
{ "error": "FORBIDDEN", "message": "협업자 초대는 creator만 가능합니다." }
// 409 — 이미 초대된 사용자
{ "error": "ALREADY_INVITED", "message": "이미 초대된 사용자입니다." }
```

---

### 13-2. 협업자 목록 조회

```
GET /maps/:mapId/collaborators
```

> 해당 맵 참여자 누구나 조회 가능

**Response `200 OK`**
```json
{
  "collaborators": [
    {
      "id": "collab-uuid",
      "user_id": "user-uuid",
      "display_name": "홍길동",
      "email": "b@example.com",
      "avatar_url": "https://...",
      "role": "editor",
      "scope_type": "level",
      "scope_level": 3,
      "scope_node_id": null,
      "status": "active",
      "invited_at": "2026-04-05T10:00:00Z",
      "accepted_at": "2026-04-05T11:00:00Z"
    }
  ]
}
```

---

### 13-3. 편집 범위(scope) 변경

```
PATCH /maps/:mapId/collaborators/:collaboratorId
```

> `collab_creator` 권한 필요

**Request Body**
```json
{
  "scope_type": "node",
  "scope_node_id": "node-uuid"
}
```

> `scope_type: "full"` 불가. 에러: `400 INVALID_SCOPE`

**Response `200 OK`**: 업데이트된 collaborator 객체

---

### 13-4. 협업자 강제 탈퇴

```
DELETE /maps/:mapId/collaborators/:collaboratorId
```

> `collab_creator` 권한 필요

**Response `200 OK`**
```json
{
  "removed_user_id": "user-uuid",
  "map_is_collaborative": false
}
```

**처리 내역**:
- `map_collaborators.status = 'removed'`, `removed_at = now()`
- WS 이벤트: `collab:member_removed { userId }` → 해당 유저 소켓 강제 퇴장
- 잔류 노드 삭제하지 않음 (`nodes.created_by` 기록 유지)
- 모든 editor가 removed 되면 `maps.is_collaborative = false`

---

### 13-5. 초대 수락

```
POST /invite/accept
```

> 인증 불필요 (토큰 기반), 단 로그인 상태 확인 후 처리

**Request Body**
```json
{
  "token": "invite-token-string"
}
```

**Response `200 OK`**
```json
{
  "map_id": "map-uuid",
  "map_title": "우리 팀 기획서",
  "role": "editor",
  "scope_type": "level",
  "scope_level": 3,
  "redirect_url": "https://example.com/maps/map-uuid"
}
```

**Error**
```json
// 401 — 미로그인 시
{ "error": "LOGIN_REQUIRED", "redirectAfterLogin": "/invite/accept?token=..." }
// 410 — 만료된 토큰
{ "error": "INVITE_EXPIRED", "message": "초대 링크가 만료되었습니다. 다시 초대를 요청하세요." }
// 404 — 유효하지 않은 토큰
{ "error": "INVITE_NOT_FOUND" }
```

---

### 13-6. 소유권 이양

```
PATCH /maps/:mapId/transfer-ownership
```

> 현재 `collab_creator`만 호출 가능

**Request Body**
```json
{
  "to_user_id": "editor-uuid",
  "note": "장기 출장으로 인해 이양합니다."
}
```

**Response `200 OK`**
```json
{
  "map_id": "map-uuid",
  "previous_creator_id": "a-uuid",
  "new_creator_id": "b-uuid",
  "transferred_at": "2026-04-05T12:00:00Z"
}
```

**Error**
```json
// 400 — to_user_id가 active editor가 아닌 경우
{ "error": "INVALID_TARGET", "message": "대상 사용자가 이 맵의 active editor가 아닙니다." }
// 403 — creator 아닌 경우
{ "error": "FORBIDDEN" }
```

**WS 이벤트**: `collab:ownership_transferred { newCreatorId }` — 전체 참여자에게 전송

---

### 13-7. 소유권 이양 이력 조회

```
GET /maps/:mapId/ownership-history
```

**Response `200 OK`**
```json
{
  "history": [
    {
      "from_user": { "id": "a-uuid", "display_name": "김철수" },
      "to_user":   { "id": "b-uuid", "display_name": "이영희" },
      "transferred_at": "2026-04-05T12:00:00Z",
      "note": "장기 출장으로 인해 이양합니다."
    }
  ]
}
```

---

### 13-8. 내 편집 권한 조회

```
GET /maps/:mapId/my-permissions
```

> 클라이언트는 이 응답을 캐시하여 편집 가능 노드에만 편집 UI를 표시한다.

**Response `200 OK`**
```json
{
  "role": "editor",
  "scope_type": "level",
  "scope_level": 3,
  "scope_node_id": null,
  "can_invite": false,
  "can_transfer_ownership": false,
  "can_modify_others_nodes": false
}
```

---

### 13-9. Soft Lock 획득

```
POST /maps/:mapId/soft-lock
```

> 노드 편집 시작 시 Soft Lock을 획득한다. Redis Key: `lock:node:{nodeId}`, TTL: 5초.

**Request Body**
```json
{
  "nodeId": "node-uuid"
}
```

**Response `200 OK`**
```json
{
  "nodeId": "node-uuid",
  "lockedBy": "user-uuid",
  "lockedAt": "2026-04-16T10:00:00.000Z",
  "expiresAt": "2026-04-16T10:00:05.000Z"
}
```

**Error**
```json
// 409 — 다른 사용자가 이미 Lock 보유 중
{
  "error": "LOCK_CONFLICT",
  "lockedBy": "other-user-uuid",
  "displayName": "홍길동",
  "lockedAt": "2026-04-16T10:00:00.000Z",
  "expiresAt": "2026-04-16T10:00:05.000Z"
}
```

> WS 이벤트: `collab:soft_lock { nodeId, lockedBy, displayName }` — 동일 맵 참여자에게 브로드캐스트

---

### 13-10. Soft Lock 해제

```
DELETE /maps/:mapId/soft-lock
```

> 편집 완료 후 즉시 Lock을 해제한다. TTL 만료(5초) 전 명시적 해제.

**Request Body**
```json
{
  "nodeId": "node-uuid"
}
```

**Response `200 OK`**
```json
{
  "nodeId": "node-uuid",
  "released": true
}
```

> WS 이벤트: `collab:soft_lock_released { nodeId }` — 동일 맵 참여자에게 브로드캐스트

---

## 14. Collaboration Chat / Node Thread / AI Assist (V2~V3) `[미구현]`

> 상세 엔드포인트는 본 문서 §14를 기준으로 한다.

### GET /maps/{mapId}/chat/messages
최근 map-room chat 메시지 조회

**Query**
- `before={cursor}` — 커서 페이징: 해당 messageId 이전 메시지 조회
- `limit=50` (기본 30, 최대 100)
- `includeTranslations=true`
- `recipientFilter=all|mine` (v1.1) — `all`: 전체 공개 메시지만 / `mine`: 전체 공개 + 나의 DM 포함 (기본: `mine`)

**Response** `200 OK`
```json
{
  "messages": [ ...ChatMessage[] ],
  "hasMore": false
}
```

### POST /maps/{mapId}/chat/messages
REST fallback 또는 초기 송신용 메시지 저장

**Request Body**
```json
{
  "clientMsgId": "cmsg_1712300000000_001",
  "content": "이 노드 구조 다시 봐주세요",
  "nodeId": "uuid-node-optional",
  "recipientId": null,
  "mentionedUserIds": ["uuid-user-1"]
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|:---:|------|
| `clientMsgId` | string | ✅ | 멱등성 키 (중복 전송 방지) |
| `content` | string | ✅ | 메시지 본문 |
| `nodeId` | string \| null | ❌ | null = map-room, UUID = node thread |
| `recipientId` | string \| null | ❌ | null = 전체 공개, UUID = DM 수신자 (v1.1) |
| `mentionedUserIds` | string[] | ❌ | @멘션 대상 userId 목록 (`chat_mentions` INSERT 트리거) |

**Response** `201 Created` → ChatMessage

### GET /nodes/{nodeId}/threads/messages
특정 node thread 메시지 조회

### POST /nodes/{nodeId}/threads/messages
특정 node에 연결된 댓글/대화 생성

### POST /nodes/{nodeId}/threads/ai/summarize
thread 요약 preview 생성

### POST /nodes/{nodeId}/threads/ai/tasks
thread action item 추출 preview 생성

### POST /nodes/{nodeId}/threads/ai/task-nodes
승인된 action item을 child node 생성 preview 또는 apply

**Request Body**
```json
{
  "mode": "preview",
  "messageIds": ["uuid-1", "uuid-2"],
  "approvedTaskIndexes": [0, 2]
}
```

> `mode=preview`가 기본이며, 실제 문서 반영은 명시적 승인 요청에서만 수행한다.

### WebSocket 추가 이벤트

| 방향 | 이벤트 | 설명 |
|------|--------|------|
| C→S | `chat:message:send` | map-room / node thread 메시지 송신 (`recipientId` 포함 가능, v1.1) |
| S→C | `chat:message` | 원문 메시지 수신 (`recipientId`, `isDm` 필드 포함, v1.1) |
| S→C | `chat:translation:ready` | targetLang 번역 결과 수신 |
| S→C | `chat:mention:new` | 본인에게 온 멘션/DM 알림 (`unreadCount` 포함, v1.1) |
| C→S | `chat:mention:read` | 멘션/DM 읽음 처리 (`mentionIds[]`, v1.1) |
| S→C | `node:thread:updated` | 댓글 수 / 최신 시각 갱신 |
| C→S | `node:thread:ai:run` | AI preview 요청 |
| S→C | `node:thread:ai:preview` | AI 요약 / 작업 후보 preview |

---

## 15. Redmine 연동 (V1 WBS) `[미구현]`

> 참조: `docs/04-extensions/integrations/31-redmine-integration.md`  
> BullMQ 'redmine-sync' 큐, Exponential Backoff 재시도 (1s → 2s → 4s, 최대 3회)  
> Redmine API Key는 AES-256-GCM 암호화 후 `redmine_project_maps.api_key_encrypted` 에 저장

### POST /maps/{mapId}/redmine/connect
Redmine 연동 설정 (URL / API Key / 프로젝트 ID)

**Request Body**
```json
{
  "redmineBaseUrl": "https://redmine.example.com",
  "redmineProjectId": 42,
  "apiKey": "plain-text-api-key",
  "syncDirection": "bidirectional",
  "autoCreateIssues": true,
  "defaultTrackerId": 1,
  "defaultStatusId": 1
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|:---:|------|
| `redmineBaseUrl` | string | ✅ | Redmine 서버 URL |
| `redmineProjectId` | number | ✅ | Redmine project.id |
| `apiKey` | string | ✅ | 평문 API Key (서버에서 AES-256-GCM 암호화 저장) |
| `syncDirection` | `pull_only` \| `push_only` \| `bidirectional` | ❌ | 기본: `bidirectional` |
| `autoCreateIssues` | boolean | ❌ | 노드 생성 시 Issue 자동 생성 여부 (기본: true) |
| `defaultTrackerId` | number | ❌ | 기본 Tracker ID |
| `defaultStatusId` | number | ❌ | 기본 Status ID |

**Response** `201 Created`
```json
{
  "mapId": "uuid-...",
  "redmineBaseUrl": "https://redmine.example.com",
  "redmineProjectId": 42,
  "syncDirection": "bidirectional",
  "autoCreateIssues": true,
  "createdAt": "2026-04-16T00:00:00Z"
}
```

---

### PATCH /maps/{mapId}/redmine/config
Redmine 연동 설정 부분 수정

**Request Body** (변경 필드만)
```json
{
  "syncDirection": "pull_only",
  "autoCreateIssues": false
}
```

**Response** `200 OK`
```json
{
  "mapId": "uuid-...",
  "syncDirection": "pull_only",
  "autoCreateIssues": false,
  "updatedAt": "2026-04-16T00:00:00Z"
}
```

---

### POST /maps/{mapId}/redmine/sync
수동 동기화 요청 (BullMQ 큐에 즉시 추가)

**Request Body**
```json
{
  "direction": "pull"
}
```

| `direction` 값 | 의미 |
|---|---|
| `"pull"` | Redmine Issues → 맵 노드 가져오기 |
| `"push"` | 맵 노드 → Redmine Issues 반영 |

**Response** `202 Accepted`
```json
{
  "jobId": "bullmq-job-id",
  "direction": "pull",
  "status": "pending"
}
```

---

### GET /maps/{mapId}/redmine/status
Redmine 연동 상태 조회

**Response** `200 OK`
```json
{
  "connected": true,
  "redmineBaseUrl": "https://redmine.example.com",
  "redmineProjectId": 42,
  "syncDirection": "bidirectional",
  "lastSyncedAt": "2026-04-16T09:00:00Z",
  "pendingNodes": 3
}
```

---

### GET /maps/{mapId}/redmine/logs
Redmine 동기화 이력 조회 (`redmine_sync_log`)

**Query Parameters**
| 파라미터 | 필수 | 설명 |
|---------|:---:|------|
| `limit` | ❌ | 최대 반환 건수 (기본: 20, 최대: 100) |
| `direction` | ❌ | `pull` 또는 `push` 필터 |

**Response** `200 OK`
```json
{
  "logs": [
    {
      "id": "uuid-...",
      "direction": "pull",
      "action": "full_sync",
      "status": "success",
      "redmineIssueId": 101,
      "nodeId": "uuid-...",
      "httpStatus": 200,
      "createdAt": "2026-04-16T09:00:00Z"
    }
  ],
  "total": 10
}
```

---

## 16. Dashboard (V3) `[미구현]`

> 참조: `docs/04-extensions/dashboard/22-dashboard.md`

### GET /maps/{mapId}/dashboard/data
대시보드 모드에서 최신 노드 데이터 조회 (Redis 캐시 적용)

> `refresh_interval_seconds` 기반 polling 용도. 캐시 TTL = `refresh_interval_seconds × 0.8` (최소 30초).

**Response** `200 OK`
```json
{
  "mapVersion": 42,
  "refreshIntervalSeconds": 30,
  "nodes": [
    {
      "id": "uuid-...",
      "text": "98.5%",
      "text_lang": "ko",
      "text_hash": "a1b2c3d4",
      "updatedAt": "2026-04-16T09:00:00Z"
    }
  ]
}
```

---

### PATCH /maps/{mapId}/view-mode
대시보드 모드 전환

**Request Body**
```json
{
  "viewMode": "dashboard"
}
```

| `viewMode` 값 | 의미 |
|---|---|
| `"edit"` | 기본 편집 모드 |
| `"dashboard"` | Read-only 대시보드, 자동 갱신 활성화 가능 |
| `"kanban"` | Kanban 레이아웃 보기 |
| `"wbs"` | WBS 모드 (node_schedule / node_resources 인디케이터 활성화) |

**Response** `200 OK`
```json
{
  "mapId": "uuid-...",
  "viewMode": "dashboard"
}
```

---

### PATCH /maps/{mapId}/refresh-interval
대시보드 갱신 주기 설정

**Request Body**
```json
{
  "refreshIntervalSeconds": 30
}
```

허용값: `0`(off) | `10` | `30` | `60` | `300` | `600`

**Response** `200 OK`
```json
{
  "mapId": "uuid-...",
  "refreshIntervalSeconds": 30
}
```

---

### PATCH /maps/{mapId}/data
외부 시스템에서 노드 값 일괄 업데이트 (DASH-05)

> Dashboard 외부 업데이트 전용 엔드포인트.  
> `Authorization: Bearer` 대신 **`X-API-Key`** 헤더로 인증한다 (API Key는 `SETT-07`에서 발급).  
> Redis 캐시를 무효화하여 다음 polling 시 즉시 반영된다.

**Headers**
```
X-API-Key: {apiKey}
```

**Request Body**
```json
{
  "nodes": [
    {
      "nodeId": "uuid-...",
      "value": "98.5%",
      "label": "가용성"
    },
    {
      "nodeId": "uuid-...",
      "value": 42,
      "label": null
    }
  ]
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|:---:|------|
| `nodes` | Array | ✅ | 업데이트할 노드 목록 |
| `nodes[].nodeId` | string | ✅ | 대상 노드 UUID |
| `nodes[].value` | string \| number \| null | ✅ | 노드에 표시할 값 (`nodes.text` 업데이트) |
| `nodes[].label` | string | ❌ | 노드 레이블 변경 (생략 시 기존 유지) |

**Response** `200 OK`
```json
{
  "updatedCount": 2,
  "refreshedAt": "2026-04-16T10:00:00Z"
}
```

**Error**
```json
// 401 — API Key 인증 실패
{ "error": "UNAUTHORIZED", "message": "Invalid or missing API Key." }
// 403 — API Key가 해당 맵에 대한 권한 없음
{ "error": "FORBIDDEN" }
```

---

### GET /api/dashboard/schema/node-fields
편집 가능 필드 메타 목록 (`field_registry` 테이블 조회, 인증 불필요)

**Response** `200 OK`
```json
{
  "fields": [
    {
      "id": "uuid-...",
      "entityType": "node",
      "fieldKey": "text",
      "labelKo": "노드 텍스트",
      "tableName": "nodes",
      "columnName": "text",
      "dataType": "text",
      "isEditable": true,
      "isJsonPath": false,
      "displayOrder": 1
    }
  ]
}
```

---

## 17. Chat (V2) — 채팅 REST 인터페이스 `[미구현]`

> 협업 맵 내 map-room 채팅 REST 인터페이스.  
> WebSocket(`chat:message:send`) 미지원 환경용 REST fallback.  
> **v1.1**: `recipientId` (DM), 오프라인 멘션/DM 확인 API 추가.

### POST /maps/{mapId}/chat
채팅 메시지 전송 (REST fallback)

> WebSocket 연결이 없는 환경에서 메시지를 전송하거나 초기 메시지를 저장할 때 사용한다.

**Request Body**
```json
{
  "clientMsgId": "cmsg_1712300000000_001",
  "content": "이 부분을 더 상세하게 다듬어봅시다.",
  "nodeId": null,
  "recipientId": null
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|:---:|------|
| `clientMsgId` | string | ✅ | 클라이언트 생성 멱등성 키 (중복 전송 방지) |
| `content` | string | ✅ | 메시지 본문 |
| `nodeId` | string \| null | ❌ | null = map-room, UUID = 특정 node thread 연결 |
| `recipientId` | string \| null | ❌ | null = 전체 공개, UUID = DM 수신자 (v1.1) |

**Response** `201 Created`
```json
{
  "id": "uuid-...",
  "mapId": "uuid-...",
  "nodeId": null,
  "userId": "uuid-...",
  "clientMsgId": "cmsg_1712300000000_001",
  "content": "이 부분을 더 상세하게 다듬어봅시다.",
  "recipientId": null,
  "isDm": false,
  "sourceLang": "ko",
  "createdAt": "2026-04-16T10:00:00Z"
}
```

---

### GET /maps/{mapId}/chat/history
채팅 메시지 히스토리 조회

**Query Parameters**
| 파라미터 | 필수 | 설명 |
|---------|:---:|------|
| `limit` | ❌ | 반환 건수 (기본: 30, 최대: 100) |
| `beforeMessageId` | ❌ | 페이징: 해당 messageId 이전 메시지 조회 |
| `nodeId` | ❌ | null 생략 시 map-room, UUID 지정 시 node thread |
| `includeTranslations` | ❌ | true 시 번역 캐시 포함 (기본: false) |
| `recipientFilter` | ❌ | `all` = 전체 공개만 / `mine` = DM 포함 (기본: `mine`, v1.1) |

**Response** `200 OK`
```json
{
  "messages": [
    {
      "id": "uuid-...",
      "userId": "uuid-...",
      "displayName": "홍길동",
      "content": "이 부분을 더 상세하게 다듬어봅시다.",
      "recipientId": null,
      "isDm": false,
      "sourceLang": "ko",
      "createdAt": "2026-04-16T10:00:00Z",
      "translations": []
    }
  ],
  "hasMore": false
}
```

---

### GET /maps/{mapId}/chat/mentions/unread
미읽음 멘션/DM 목록 조회 (v1.1 신규)

> 재접속 시 미읽음 멘션·DM 수를 뱃지로 표시하기 위해 호출.  
> 최근 50건 우선 반환.

**Response** `200 OK`
```json
{
  "unreadCount": 3,
  "mentions": [
    {
      "id": "mention-uuid",
      "messageId": "msg-uuid",
      "mentionedAt": "2026-04-16T10:00:00Z",
      "content": "@홍길동 이 부분 확인 부탁드립니다...",
      "senderName": "Alice",
      "isRead": false
    }
  ]
}
```

| 필드 | 타입 | 설명 |
|------|------|------|
| `messageId` | string | 멘션이 포함된 메시지의 ID |
| `mentionedAt` | string (ISO 8601) | 멘션 발생 시각 (`chat_mentions.created_at`) |
| `content` | string | 메시지 본문 미리보기 |
| `senderName` | string | 발신자 표시 이름 |
| `isRead` | boolean | 읽음 여부 (`chat_mentions.is_read`) |

---

### PATCH /maps/{mapId}/chat/mentions/{messageId}/read
단일 메시지의 멘션/DM 읽음 처리 (v1.1 신규)

> `messageId`에 해당하는 `chat_mentions` row를 읽음 처리한다 (`is_read = true`, `read_at = NOW()`).  
> 멱등 처리: 이미 읽음 상태이면 변경 없이 `{ ok: true }` 반환.

**Response** `200 OK`
```json
{ "ok": true }
```

---

### PATCH /maps/{mapId}/chat/mentions/read
멘션/DM 일괄 읽음 처리 (v1.1 신규)

**Request Body**
```json
{
  "mentionIds": ["mention-uuid-1", "mention-uuid-2"],
  "readAll": false
}
```

| 필드 | 타입 | 설명 |
|------|------|------|
| `mentionIds` | string[] | 읽음 처리할 chat_mentions.id 목록 |
| `readAll` | boolean | true 시 해당 맵의 본인 미읽음 전체 읽음 처리 |

**Response** `200 OK`
```json
{ "updatedCount": 2, "remainingUnread": 1 }
```

---

## 18. Layout 변경 API `[미구현]`

> **[v2.4 신규]** Layout 변경 및 Bulk Node Update Atomic 처리

### PATCH /maps/{mapId}/layout

맵 또는 루트 노드의 layoutType을 변경하고, 재배치 결과를 반영한다.

**Request Body**
```json
{
  "layoutType": "tree-right",
  "scope": "entire-map"
}
```

| 필드 | 타입 | 설명 |
|------|------|------|
| `layoutType` | string | 변경할 layoutType (허용 값: `08-layout.md §4.1` 참조) |
| `scope` | `"entire-map"` \| `"subtree"` | 적용 범위. `"subtree"` 시 `nodeId` 필드 필요 |
| `nodeId` | string? | `scope="subtree"` 시 Subtree root 노드 ID |

**Response** `200 OK`
```json
{
  "mapId": "uuid",
  "layoutType": "tree-right",
  "affectedNodeCount": 42,
  "revisionId": "uuid"
}
```

**Rule**

* Edge Style은 layoutType에서 자동 결정된다.
  * `radial-*` → `curve-line`
  * 그 외 → `orthogonal-line`
* MVP에서는 edge style 수동 변경을 지원하지 않는다.
* layoutType 변경은 즉시 autosave 대상이 된다.

---

## 19. Bulk Node Update API `[미구현]`

### PATCH /nodes/bulk

여러 노드의 `parent_id`, `order_index`, `path`, `depth`, `manual_position` 등을 한 번에 갱신한다.  
레이아웃 변경, subtree 이동 등 다수 노드의 구조 정보를 동시에 업데이트해야 할 때 사용한다.

**Request Body**
```json
{
  "mapId": "uuid",
  "transactionId": "client-generated-id",
  "nodes": [
    {
      "id": "node-1",
      "parentId": "node-root",
      "orderIndex": 10,
      "path": "root.n_node1",
      "depth": 1,
      "manualPosition": null
    }
  ]
}
```

| 필드 | 타입 | 설명 |
|------|------|------|
| `mapId` | string | 대상 맵 ID |
| `transactionId` | string | 클라이언트 생성 멱등성 키 |
| `nodes` | object[] | 업데이트할 노드 목록 |
| `nodes[].id` | string | 노드 ID |
| `nodes[].parentId` | string? | 변경할 부모 노드 ID (null = 루트) |
| `nodes[].orderIndex` | number? | 형제 간 정렬 순서 |
| `nodes[].path` | string? | ltree 경로 |
| `nodes[].depth` | number? | 계층 깊이 |
| `nodes[].manualPosition` | object? | `{ x, y }` Freeform 좌표, null 시 초기화 |

**Response** `200 OK`
```json
{
  "status": "success",
  "updatedNodeCount": 1,
  "revisionId": "uuid"
}
```

**Atomic Rule**

Bulk Node Update는 반드시 atomic transaction으로 처리한다.

* 모든 노드 업데이트 성공 → commit
* 하나라도 실패 → rollback, `409 BULK_UPDATE_PARTIAL_FAILURE` 반환
* rollback 시 클라이언트는 이전 상태를 유지하거나 `GET /maps/{mapId}` 재조회한다

> **이유**: 레이아웃 변경이나 subtree 이동은 여러 노드의 `path`, `depth`, `order_index`를 동시에 변경한다.  
> 일부만 저장되면 맵 구조(ltree 경로, depth 계층)가 깨지므로 atomic 처리가 필수다.

---

## 공통 에러 응답

> **⚠️ 실물 정정 (2026-08-04)** — 실물 API 는 아래 커스텀 형식이 아니라
> **NestJS 기본 HttpException 형식**을 쓴다:
>
> ```json
> { "statusCode": 404, "message": "맵을 찾을 수 없거나 권한이 없습니다.", "error": "Not Found" }
> ```
>
> - `message` 는 한국어 문장 (ValidationPipe 검증 실패 시 문자열 배열).
> - `error` 는 NestJS 표준 상태 문구(`"Not Found"`, `"Conflict"` 등)이며
>   아래 표의 커스텀 코드가 아니다. autosave 충돌만 409 body 에
>   `VERSION_CONFLICT`/`DUPLICATE_PATCH` 식별자를 담는다.
> - 남의 리소스 접근은 403 대신 **404 로 숨긴다**.
> - 실물 추가 상태코드: **413**(저장 쿼터 초과 — B9),
>   **503**(첨부 저장소 접근 불가), 409(제목 중복·편집 잠금·폴더 비우기).
> - 429 Rate Limit 은 미구현.

(설계본 형식 — 참고용)

```json
{
  "error": "ERROR_CODE",
  "message": "Human-readable message",
  "statusCode": 400
}
```

| Code | 에러 코드 | 의미 |
|------|-----------|------|
| 400 | `BAD_REQUEST` | 입력값 오류 |
| 401 | `UNAUTHORIZED` | 인증 필요 또는 토큰 만료 |
| 403 | `FORBIDDEN` | 권한 없음 (실물은 404 로 숨김) |
| 404 | `NOT_FOUND` | 리소스 없음 |
| 409 | `VERSION_CONFLICT` | Autosave 버전 충돌 (baseVersion != currentVersion) |
| 409 | `DUPLICATE_PATCH` | 동일 patchId 중복 처리 |
| 409 | `DUPLICATE_TAG_NAME` | 같은 이름의 태그 이미 존재 (태그 API 미구현) |
| 413 | (쿼터 초과) | 저장 용량 쿼터 초과 — 실물 구현됨 (B9) |
| 429 | `RATE_LIMIT_EXCEEDED` | 요청 한도 초과 (미구현) |
| 500 | `INTERNAL_SERVER_ERROR` | 서버 내부 오류 |

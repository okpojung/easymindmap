# easymindmap — DB Schema (Supabase PostgreSQL)

> 최종 업데이트: 2026-08-04 — 실물 스키마(`apps/api/database/schema.sql`)
> 대조 현행화. 실물 기준 요약은 아래 "현재 구현" 절 참조.

> ### ⚠️ 현행화 안내 (2026-08-04)
>
> 이 문서는 **구현 전 설계본**이다. V1~V3 확장(번역·협업·WBS·Redmine·
> 채팅 등)까지 포함해 미리 그린 스키마이며, 본문 DDL 상당수는 아직 실물
> DB 에 없다.
>
> - **실물 기준(단일 원본)**: `apps/api/database/schema.sql` — 코드와 함께
>   버전 관리되며 `npm run db:apply` 로 DB 에 적용된다.
> - 실물과 설계본의 차이·실물 전용 테이블은 **바로 아래 "현재 구현
>   (2026-08-04 기준)" 절을 먼저 보라.**
> - 본문에서 실물에 없는 절에는 "(planned)" 를 부기했다.

---

## 현재 구현 (2026-08-04 기준)

### 실물 테이블 목록 (`apps/api/database/schema.sql`)

| 테이블 | 상태 | 비고 |
|---|---|---|
| `users` | ✅ | `id, display_name, preferred_language, default_layout_type, quota_bytes(B9), plan(요금제, 2026-08-06), created_at, updated_at` — 설계본의 번역/UI 설정 컬럼 없음 |
| `workspaces` / `workspace_members` | ✅ | 스키마만 존재, API 미사용 |
| `map_folders` | ✅ | 문서함(폴더) 트리 — 2026-08-02 |
| `maps` | ✅ | + `folder_id`, `kind('solo'\|'collab')`. `translation_policy_json` **없음**, `view_mode` 는 `'edit'\|'dashboard'`(DDL 주석 기준, API 는 `'kanban'` 도 허용). **`owner_id` 는 `ON DELETE RESTRICT`** (2026-09-04 스키마 정비 A — CASCADE 였을 때는 탈퇴 한 번으로 협업맵 참여자의 작업까지 사라졌다. 탈퇴 흐름은 앱이 단독맵(참여자 없는 맵)을 먼저 지우고, 협업맵(`kind='collab'` 또는 참여자가 있는 맵) 개설자는 409 로 막는다 — [schema-overhaul-plan.md §2](../90-architecture/schema-overhaul-plan.md)) |
| `map_revisions` | ✅ | patch 기반 autosave 이력 (정규화 노드 경로) |
| **`map_documents`** | ✅ 실물 전용 | **문서 전체 스냅샷(JSONB, 맵당 1건)** — `map_id PK, doc, updated_at` + 목록 통계 `node_count`/`attach_count`/`attach_bytes`(2026-08-04, 저장 시 서버 계산 — 구행은 NULL, 다음 저장 때 채워짐). 현재 프런트가 실제 사용하는 저장 경로. ⚠️ `maps.doc` 컬럼이 아니라 **별도 테이블**이다 |
| **`map_document_versions`** | ✅ 실물 전용 | 저장 시점별 히스토리(B8) + `layout_type`/`node_count`/`attach_bytes`/`attach_count` 상세 컬럼 + **영구보관 `pinned`(기본 false)·`label`·`pinned_by`(SET NULL)·`pinned_at`** 과 부분 인덱스 `idx_versions_prune (map_id, created_at DESC) WHERE pinned = FALSE`(2026-09-04 스키마 정비 B — 컬럼만 있고 정리 워커·UI 는 아직 없다. 근거 [13a-version-retention.md §4.5](../03-editor-core/history/13a-version-retention.md)) |
| `nodes` | ✅ | ltree 정규화 경로 — **현재도 실존·가동 중**(스냅샷 경로와 병행, 프런트는 스냅샷 경로만 사용). `note` 컬럼 **없음**, `layout_type NOT NULL DEFAULT 'radial-bidirectional'`, **CHECK 제약 0건**, 번역 컬럼은 `text_lang`/`text_hash` 만 |
| `tags` / `node_tags` | ✅ | `tags` 는 **owner_id 기반 개인 태그만** (`UNIQUE(owner_id, name)`) — `workspace_id` 없음 |
| `node_notes` / `node_links` / `node_attachments` / `node_media` | ✅ | 노드 부가 정보. `node_media.media_type` 은 `DEFAULT 'image'`(설계본의 audio/video CHECK 없음) |
| **`published_maps`** | ✅ | **퍼블리싱** (2026-09-04 구현 · 2026-09-05 `visibility`) — 맵당 활성 등록 1개(`unpublished_at IS NULL`). `visibility` 가 비공개(보관)·무료공개·유료공개(준비 중)를 가른다 — **주소는 등록에 붙으므로 상태를 오가도 그대로다**. `storage_path` 는 미리보기 실루엣 키다. `27-publish-share.md` |
| `exports` | ✅ | 스키마만 존재, API 미사용 |
| `ai_jobs` / `node_translations` / `field_registry` | ✅ | 스키마만 존재, API 미사용 |
| **`attachments`** | ✅ 실물 전용 | 첨부 저장소 메타(B9) — 파일 원본은 로컬 디스크 `StorageService` |
| **`map_edit_locks`** | ✅ 실물 전용 | 단일 세션 편집 잠금 (2026-08-04) — session_key + heartbeat TTL 60초 |
| **`map_ownership_transfers`** | ✅ 실물 전용 | **맵 소유권 이전 제안**(제안→수락) — `map_id`(CASCADE)·`from_user`·`to_user`·`status pending\|accepted\|declined\|expired`(CHECK)·`expires_at`(기본 14일). 부분 유니크 `idx_transfer_one_open (map_id) WHERE status='pending'` 이 한 맵에 열린 제안을 하나로 묶고, `idx_transfer_to_user (to_user, status)` 가 "나에게 온 제안" 경로다 (2026-09-04 스키마 정비 C — **표만 있고 API·UI 는 아직 없다**). 협업맵 개설자가 탈퇴하려면 이 표로 넘기거나 맵을 지워야 한다 |
| **`plan_quotas.version_days` · `max_pinned`** | ✅ 실물 전용 컬럼 | 요금제별 버전 보관 일수·영구보관 상한 (2026-09-04 스키마 정비 B). **NULL = 무제한.** 씨앗 free 7/3 · basic 90/20 · pro 365/50 · team 365/100 — **컬럼을 처음 만드는 순간에만** 심는다(DO 블록). 그 뒤의 NULL 은 관리자의 무제한 설정일 수 있어 재적용이 건드리지 않는다. 정본 수치는 13a §4.5 |
| **`map_members`** | ✅ 실물 전용 | **맵 참가자 — 협업의 권한 판정** (2026-08-18). `(map_id, user_id) PK` + `role 'editor'\|'viewer'` + `invited_by`. **소유자는 넣지 않는다**(`maps.owner_id` 가 이미 답한다 — 같은 사실을 두 곳에 두면 어긋난다). 행을 넣는 초대 흐름은 **유료 모듈** 쪽이고, 표가 비어 있으면 코어는 예전과 똑같이 **소유자 전용**으로 돈다 |
| **`users.plan`** | ✅ 실물 전용 컬럼 | 요금제 — `free`\|`basic`\|`pro`\|`team` (CHECK 제약). **저장 용량의 단일 기준.** 기본 `free` |
| **`users.quota_bytes`** | ✅ 실물 전용 컬럼 | 저장 용량 쿼터(B9) — 문서(DB)+첨부 합산. **`plan` 이 정하고 `users_sync_quota` 트리거가 동기화한다.** 직접 UPDATE 는 특별 계약용 탈출구 (`../04-extensions/attachment-storage.md` §8.1) |

### 설계본 DDL 과의 주요 차이

- **users**: 설계본의 `secondary_languages`·`skip_english_translation`·
  `ui_preferences_json` 없음. 실물엔 `quota_bytes` 가 있다.
- **maps**: `translation_policy_json` 없음. `view_mode` 실물 주석은
  `'edit' | 'dashboard'` (CHECK 제약 없음).
- **nodes**: `note` 컬럼 없음(`node_notes` 로 단일화), `layout_type` 은
  `NOT NULL DEFAULT`(NULL 상속 방식 아님), `path` 는 DEFAULT 없이 앱이
  계산, **CHECK 제약 0건**(translation_mode·sync_status·depth 제한 등
  모두 없음). 번역·배경이미지·Redmine 컬럼 없음.
- **tags**: owner_id 기반 개인 태그만 — workspace 공유 태그는 planned.
- **저장소**: Supabase Storage 버킷 대신 **로컬 디스크 `StorageService`**
  (`STORAGE_LOCAL_DIR`, S3 호환 드라이버는 향후) — 첨부 메타는
  `attachments` 테이블.
- **연결**: API 는 **`DATABASE_URL` 로 pg Pool 직결**(NestJS, raw SQL).
  supabase-js·Redis·BullMQ 미사용. Supabase 는 Auth(GoTrue JWT)만.
- **RLS**: 실물에도 정책이 있으나 **2차 방어선**이다 — API 는 superuser
  급 직결이라 RLS 를 타지 않으며, 1차 격리는 모든 쿼리의
  `owner_id = 현재 사용자` 조건이다.
- **미존재 테이블**: 설계본의 workspace 태그·협업(map_collaborators 등)·
  채팅·WBS(node_schedule/node_resources)·Redmine·map_ownership_history 등
  V1~V3 테이블은 실물에 없다. (소유권 이전은 `map_ownership_transfers` 로
  실물에 들어왔다 — 2026-09-04, 표만.)

---

## Supabase 사용 결정 배경

| 항목 | 별도 PostgreSQL | **Supabase** |
|------|----------------|--------------|
| DB | 직접 설치/관리 | PostgreSQL (동일 엔진) |
| 인증 | NestJS JWT 직접 구현 | **Auth 내장** → 구현 공수 제거 |
| 파일 저장 | MinIO VM 별도 | **Storage 내장** → VM6 제거 |
| 실시간 | WebSocket 서버 별도 | **Realtime 내장** → Phase 3 준비 완료 |
| VM 수 | VM4 + VM5 + VM6 = 3대 | **0대** (Supabase Self-hosted (ESXi VM)) |
| 초기 비용 | VM 운영비 | **Free tier로 시작** |
| RLS | 직접 구현 | **Row Level Security 내장** |

**결론**: VM4(PostgreSQL) + VM6(MinIO)를 Supabase로 대체. VM5(Redis)만 유지.

---

## 변경된 서버 구조

```
기존:  VM1(Nginx) + VM2(Frontend) + VM3(NestJS) + VM4(PG) + VM5(Redis) + VM6(MinIO)
변경:  VM1(Nginx) + VM2(Frontend) + VM3(NestJS) + VM5(Redis) + [Supabase Cloud]
```

### [변경 주석]
- 위의 "Supabase Cloud" 표기는 초기 설명 단계의 표현이다.
- 현재 저장소의 최신 아키텍처 문맥은 **Supabase Self-hosted (ESXi VM)** 기준으로 더 많이 정리되어 있다.
- 따라서 실제 구현/운영 기준은 다음처럼 이해하는 것이 맞다.

```
권장 최종 해석:
VM1(Nginx) + VM2(App) + VM3(Supabase Self-hosted) + VM4(Redis) + VM5(Worker)
```

- 즉, 이 문서의 상단 배경 설명은 "Supabase로 통합한다"는 취지는 유지하되,
  실제 배포 형태는 Self-hosted 기준으로 읽어야 한다.

---

## Supabase 프로젝트 설정

```
Project URL: https://xxxxxxxxxxxx.supabase.co
Anon Key:    eyJ...  (공개 가능, RLS로 보호)
Service Key: eyJ...  (서버에서만 사용, 절대 클라이언트 노출 금지)
```

### NestJS 연결 설정
```typescript
// .env
SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
SUPABASE_SERVICE_KEY=<SERVICE_ROLE_KEY>   // 서버 전용
DATABASE_URL=postgresql://postgres:<PASSWORD>@<HOST>:5432/postgres
```

---

## 테이블 DDL

> **필수 Extension**: `nodes.path` 컬럼(LTREE 타입)을 사용하기 위해 ltree 확장이 활성화되어야 한다.
>
> ```sql
> -- PostgreSQL ltree 확장 활성화 (1회, Supabase 대시보드 또는 마이그레이션에서 실행)
> CREATE EXTENSION IF NOT EXISTS ltree;
> ```
>
> GIST 인덱스(`idx_nodes_path_gist`)는 이 확장이 활성화된 후에만 생성 가능하다.

### 1. users (Supabase Auth 연동)

> Supabase Auth를 사용하면 `auth.users` 테이블이 자동 생성됨.  
> 아래 `public.users`는 추가 프로필 정보를 저장하는 확장 테이블.

```sql
CREATE TABLE public.users (
  id                      UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name            VARCHAR(100),
  preferred_language      VARCHAR(10)  DEFAULT 'ko',
  default_layout_type     VARCHAR(50)  DEFAULT 'radial-bidirectional',

  -- 다국어 번역 설정 (V2)
  secondary_languages     TEXT[]       NOT NULL DEFAULT '{}',  -- 최대 3개 언어 코드
  skip_english_translation BOOLEAN     NOT NULL DEFAULT TRUE,  -- 영어 번역 건너뜀

  -- UI 표시 환경설정 (JSON, V2)
  ui_preferences_json     JSONB        NOT NULL DEFAULT '{"showTranslationIndicator":true,"showTranslationOverrideIcon":true,"showTagBadge":true}',

  created_at              TIMESTAMPTZ  DEFAULT NOW(),
  updated_at              TIMESTAMPTZ  DEFAULT NOW()
);

-- auth.users 생성 시 자동으로 public.users row 생성하는 트리거
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.users (id)
  VALUES (NEW.id);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
```

---

### 2. maps

```sql
CREATE TABLE public.maps (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- RESTRICT (2026-09-04 스키마 정비 A): 맵이 남아 있으면 users 를 지울 수 없다.
  -- 탈퇴 흐름(account.service.ts)이 단독맵을 먼저 지우고, 협업맵 개설자는 막는다.
  owner_id                  UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  workspace_id              UUID REFERENCES public.workspaces(id) ON DELETE SET NULL,
  title                     VARCHAR(255) NOT NULL DEFAULT 'Untitled',
  default_layout_type       VARCHAR(50)  NOT NULL DEFAULT 'radial-bidirectional',
  view_mode                 VARCHAR(20)  NOT NULL DEFAULT 'edit',  -- 'edit' | 'dashboard' | 'kanban' | 'wbs'
  -- ⚠️ 'kanban'은 nodes.layout_type 기반 kanban 레이아웃을 사용하는 맵의 보기 모드
  -- ⚠️ 'wbs': WBS 모드 — node_schedule·node_resources 인디케이터 활성화
  --           redmine_project_maps row 존재 시 Redmine 양방향 동기화 활성화
  --    kanban 맵은 depth 0=board / 1=column / 2=card 매핑을 따르고,
  --    depth 3+는 카드 하위 트리로 표시 (깊이 제한 없음 — 08-layout.md §6.6)
  refresh_interval_seconds  INT          NOT NULL DEFAULT 0,       -- 0: off
  current_version           INT          NOT NULL DEFAULT 0,

  -- 문서함 (2026-08-02) — apps/api/database/schema.sql 이 실제 기준
  folder_id                 UUID REFERENCES public.map_folders(id) ON DELETE SET NULL, -- NULL = 홈
  kind                      VARCHAR(20)  NOT NULL DEFAULT 'solo',  -- 'solo'(단독맵) | 'collab'(협업맵)

  -- 번역 정책 (V2, 맵 단위 오버라이드)
  -- null: 사용자 기본 설정 따름 / 설정 시 해당 맵의 번역 정책 재정의
  -- 예: {"mode":"off"} | {"allowedTargetLanguages":["ko","ja"]}
  translation_policy_json   JSONB,

  deleted_at                TIMESTAMPTZ,  -- soft delete
  created_at                TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at                TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_maps_owner_id ON public.maps(owner_id);
CREATE INDEX idx_maps_workspace_id ON public.maps(workspace_id);
CREATE INDEX idx_maps_deleted_at ON public.maps(deleted_at) WHERE deleted_at IS NULL;
CREATE INDEX idx_maps_folder ON public.maps(owner_id, folder_id) WHERE deleted_at IS NULL;
```

### 2-0. map_folders (문서함 — 2026-08-02)

```sql
CREATE TABLE public.map_folders (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id   UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  parent_id  UUID REFERENCES public.map_folders(id) ON DELETE CASCADE,  -- NULL = 최상위(홈)
  name       VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_map_folders_owner ON public.map_folders(owner_id, parent_id);
```

- 폴더 삭제는 **비어 있을 때만** API 가 허용한다(CASCADE 는 사용자 삭제 시 정리 경로).
- **같은 폴더 안 맵 제목 중복 금지는 API 검사**다 — 유니크 인덱스는 기존
  중복 데이터가 있으면 생성이 실패해 스키마 적용을 멈춘다(backlog B13).
- 설계·규칙: [document-library.md](../04-extensions/document-library.md)

### [owner_id vs created_by 구분]

> **실물 (2026-09-04)**: 소유권 이전은 `map_ownership_transfers`(제안→수락, 위 표 목록 참조)로 구현한다. 아래 `map_ownership_history` 는 설계본이며 실물에 없다.

- `owner_id` = 현재 맵 소유자. ownership transfer 후 변경 가능.
- 원래 creator는 `map_ownership_history` 테이블의 첫 번째 레코드(`transferred_by IS NULL`)로 추적.
- `maps` 테이블에 `created_by` 컬럼은 없음 — 최초 생성자 추적은 `map_ownership_history` 를 통해서만 조회.

```sql
CREATE TABLE public.map_ownership_history (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  map_id       UUID NOT NULL REFERENCES public.maps(id) ON DELETE CASCADE,
  owner_id     UUID NOT NULL REFERENCES public.users(id),
  transferred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  transferred_by UUID REFERENCES public.users(id)  -- NULL = 최초 생성
);
```

> 첫 번째 레코드(`transferred_by IS NULL`)가 원래 creator다.  
> 이 테이블은 `collaboration-schema.sql`에서 `map_ownership_history` 이름으로 별도 정의되어 있으나,  
> 해당 버전은 `from_user_id / to_user_id` 방식의 이양 이력 구조를 사용한다.  
> 위 DDL은 최초 생성자 추적을 위한 단순 버전이며, 운영 시 협업 스키마 버전을 우선한다.

### [변경 주석]
- 기존 문서에는 maps 테이블이 `owner_id`, `title`, `default_layout_type`, `deleted_at` 정도로만 설명되어 있었음.
- 최신 schema.sql 기준으로는 아래 항목이 추가 반영되어야 함:
  - workspace_id
  - view_mode
  - refresh_interval_seconds
  - current_version
- 특히 `current_version`은 patch 기반 autosave / 충돌 처리의 핵심 필드이므로 문서에서 빠지면 안 된다.
- `translation_policy_json` (V2): 맵 단위 번역 정책 오버라이드. null이면 사용자 기본 설정을 따른다.

---

### 2-1. workspaces / workspace_members

```sql
CREATE TABLE public.workspaces (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id    UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name        VARCHAR(255) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.workspace_members (
  workspace_id  UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id       UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role          VARCHAR(20) NOT NULL DEFAULT 'editor', -- 'owner' | 'editor' | 'viewer'
  joined_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (workspace_id, user_id)
);
```

### [변경 주석]
- 기존 문서에는 workspace 관련 설명이 없었지만,
  최신 schema.sql에는 workspaces / workspace_members 구조가 포함되어 있다.
- 협업 기능(V1+)까지 고려하면 이 테이블은 더 이상 선택사항이 아니라
  기본 도메인 구조에 포함되는 편이 맞다.

---

### 3. nodes

```sql
CREATE TABLE public.nodes (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  map_id           UUID NOT NULL REFERENCES public.maps(id) ON DELETE CASCADE,
  parent_id        UUID REFERENCES public.nodes(id) ON DELETE CASCADE,

  -- 콘텐츠 (note 컬럼 없음 — node_notes 별도 테이블로 단일화, §3-1 확정)
  text             TEXT NOT NULL DEFAULT '',

  -- 트리 구조
  depth            INTEGER NOT NULL DEFAULT 0,
  -- order_index: FLOAT 채택 — 중간 삽입 O(1) (예: 1.0↔2.0 사이 → 1.5)
  -- 재정규화 트리거: |prev - next| < 0.001 이면 renormalizeOrderIndex() 실행
  -- 자세한 정책: docs/02-domain/node-hierarchy-storage-strategy.md § order_index 전략
  order_index      FLOAT NOT NULL DEFAULT 0.0,
  -- path: ltree 계층 경로 (예: 'root.n_a1b2.n_c3d4')
  -- DB에만 존재하며 서버 서브트리 쿼리 전용 (path <@ $target)
  -- 클라이언트 childIds는 이 경로가 아닌 parent_id 역전으로 구성
  path             LTREE NOT NULL DEFAULT 'root',

  -- 레이아웃
  -- NULL = 부모 노드 layout_type 상속 (서브트리 변경 UX를 위해 NULL 허용)
  -- 루트 노드는 애플리케이션 레이어에서 기본값 'radial-bidirectional' 보장
  -- NOT NULL을 쓰면 "부모 상속" 상태를 DEFAULT 값과 구분할 수 없음
  layout_type      VARCHAR(50) NULL,
  collapsed        BOOLEAN NOT NULL DEFAULT FALSE,

  -- 도형 & 스타일
  shape_type       VARCHAR(50) NOT NULL DEFAULT 'rounded-rectangle',
  style_json       JSONB NOT NULL DEFAULT '{}',

  -- 노드 타입 (V3 대시보드 대비)
  node_type        VARCHAR(30) NOT NULL DEFAULT 'text',  -- 'text' | 'data-live'

  -- 다국어 번역 (V2)
  text_lang                 VARCHAR(20),   -- 원문 언어 코드 (ISO 639-1)
  text_hash                 VARCHAR(128),  -- 원문 해시 (번역 캐시 유효성 검증)
  translation_mode          VARCHAR(20)  NOT NULL DEFAULT 'auto'
                              CHECK (translation_mode IN ('auto', 'manual', 'skip')),
                              -- 'auto'  : 자동 번역 (기본값)
                              -- 'manual': 수동 번역만 (AI 자동 번역 비활성)
                              -- 'skip'  : 이 노드 번역 완전 제외
  translation_override      VARCHAR(20),   -- null | 'force_on' | 'force_off'
  author_preferred_language VARCHAR(10),   -- 작성자 선호 언어 (번역 건너뜀 여부 결정)

  -- 노드 배경 이미지 (IMG-01~09, node_media와 역할 구분)
  -- node_media = 오디오/비디오 인디케이터, background_image = 노드 도형 배경
  background_image_path    VARCHAR(500),              -- Supabase Storage 경로 (NULL = 배경 없음)
  background_image_fit     VARCHAR(20) DEFAULT 'cover',  -- 'cover' | 'contain' | 'stretch' | 'original'
  background_image_opacity NUMERIC(3,2) DEFAULT 1.0,    -- 0.00 ~ 1.00 (오버레이 불투명도)

  -- 자유배치
  manual_position  JSONB,   -- { x: number, y: number }

  -- 캐시
  size_cache       JSONB,   -- { width: number, height: number }

  -- Redmine 연동 (V1 WBS)
  redmine_issue_id INTEGER      DEFAULT NULL,
  sync_status      VARCHAR(20)  DEFAULT NULL
    CHECK (sync_status IN ('synced', 'pending', 'error', 'failed')),

  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_nodes_map_id      ON public.nodes(map_id);
CREATE INDEX idx_nodes_parent_id   ON public.nodes(parent_id);
CREATE INDEX idx_nodes_map_order   ON public.nodes(map_id, order_index);
-- ltree GIST 인덱스: 서브트리 조회 (path <@ $target) 최적화
CREATE INDEX idx_nodes_path_gist   ON public.nodes USING GIST (path);
-- ltree BTREE 인덱스: 정확한 경로 매칭 및 정렬
CREATE INDEX idx_nodes_path_btree  ON public.nodes(path);
-- 번역 스킵 인덱스: translation_mode='auto' & translation_override IS NULL 조회 최적화 (V2)
CREATE INDEX idx_nodes_translation_skip
  ON public.nodes(map_id, translation_mode, translation_override)
  WHERE translation_mode = 'auto' AND translation_override IS NULL;
-- Redmine 연동 인덱스 (V1 WBS)
CREATE INDEX idx_nodes_redmine_issue
  ON public.nodes(redmine_issue_id)
  WHERE redmine_issue_id IS NOT NULL;
CREATE INDEX idx_nodes_sync_status
  ON public.nodes(map_id, sync_status)
  WHERE sync_status IS NOT NULL;
```
### Kanban Layout 사용 시 depth 규칙
Kanban layout에서는 nodes.depth를 다음처럼 해석한다.

- depth 0: board
- depth 1: column
- depth 2: card
- depth 3+: 카드 하위 트리로 표시 — **깊이 제한 없음**
  (v1.1에서 "3 이상 금지" 폐기 — 본 문서 §⑧, 08-layout.md §6.6 과 동일)
 
#### style JSONB 구조 예시
```json
{
  "fillColor": "#FFE08A",
  "borderColor": "#D9A400",
  "textColor": "#333333",
  "fontSize": 16,
  "fontWeight": 500,
  "fontStyle": "normal",
  "borderWidth": 1,
  "borderStyle": "solid",
  "backgroundImage": null,
  "backgroundImageOpacity": 1.0
}
```

### [변경 주석]
- 기존 문서의 nodes 정의에는 아래 "배열/단일 FK" 필드가 직접 들어 있었음:
  - tags UUID[]
  - hyperlink_ids UUID[]
  - attachment_ids UUID[]
  - multimedia_id UUID
- 최신 schema.sql 기준에서는 이 구조를 **정규화 관계 테이블 방식**으로 변경한다.
- 따라서 nodes 본문에서는 위 필드를 제거하고,
  아래 별도 테이블(node_tags, node_links, node_attachments, node_media)로 설명해야 한다.
- 또한 style 컬럼명도 기존 `style` 대신 최신 schema.sql 기준으로 `style_json`으로 맞춘다.
- size 컬럼도 `size` 대신 `size_cache`로 맞춘다.
- **V2 번역 컬럼 추가**: `translation_mode`, `translation_override`, `author_preferred_language`
  - `translation_mode`: 'auto'(기본) | 'manual' | 'skip' — 노드별 번역 동작 방식
  - `translation_override`: null(기본) | 'force_on' | 'force_off' — 편집자 강제 재정의
  - `author_preferred_language`: 작성자 선호 언어 — 영어 원문 번역 건너뜀 여부 판단에 사용
  - 3-레벨 번역 정책: node.translation_override > map.translation_policy_json > user(preferred_language, secondary_languages)

---

### 3-1. node_notes

```sql
CREATE TABLE public.node_notes (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  node_id     UUID NOT NULL UNIQUE REFERENCES public.nodes(id) ON DELETE CASCADE,
  content     TEXT NOT NULL DEFAULT '',
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### [확정 — 2026-03-31]
- **물리 DB 저장 원천: `public.node_notes` 테이블로 단일화 확정.**
- `nodes.note` 컬럼은 존재하지 않는다. schema.sql에서 `node_notes` 별도 테이블이 공식 저장 원천.
- ~~nodes.note 단일 컬럼 방안 (취소)~~
- 프론트엔드/API 응답에서는 `NodeObject.note` 논리 필드로 노출하되, DB 읽기/쓰기는 `node_notes` 테이블을 통한다.
- API: `GET /nodes/{nodeId}/note`, `PUT /nodes/{nodeId}/note`, `DELETE /nodes/{nodeId}/note`

---

### 3-2. node_tags

```sql
CREATE TABLE public.node_tags (
  node_id     UUID NOT NULL REFERENCES public.nodes(id) ON DELETE CASCADE,
  tag_id      UUID NOT NULL REFERENCES public.tags(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (node_id, tag_id)
);
```

### 3-3. node_links

```sql
CREATE TABLE public.node_links (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  node_id    UUID NOT NULL REFERENCES public.nodes(id) ON DELETE CASCADE,
  url        TEXT NOT NULL,
  label      VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### 3-4. node_attachments

```sql
CREATE TABLE public.node_attachments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  node_id         UUID NOT NULL REFERENCES public.nodes(id) ON DELETE CASCADE,
  storage_path    VARCHAR(500) NOT NULL,
  filename        VARCHAR(255) NOT NULL,
  mime_type       VARCHAR(100),
  file_size_bytes INT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### 3-5. node_media

```sql
CREATE TABLE public.node_media (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  node_id         UUID NOT NULL UNIQUE REFERENCES public.nodes(id) ON DELETE CASCADE,
  storage_path    VARCHAR(500) NOT NULL,
  -- 'audio' | 'video' 만 허용 — 이미지 배경은 nodes.background_image_path 사용
  -- ⚠️ 'image'를 기본값으로 쓰면 node_background_image 기능과 역할 혼용됨
  media_type      VARCHAR(20) NOT NULL CHECK (media_type IN ('audio', 'video')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### [변경 주석]
- node의 부가요소(tag/link/attachment/media)는 이제 nodes 테이블 본문에 넣지 않고 별도 정규화 테이블로 분리한다.
- 이유:
  - 검색/필터링/통계 처리 쉬움
  - 다중 링크/다중 첨부 자연스럽게 지원
  - node indicator UI와 실제 저장 구조 분리 가능
- 프론트엔드에서는 응답 조립 시 다시 NodeObject에 합쳐서 쓸 수 있다.
- **⚠️ node_media 역할 명확화 (v3.1)**: `media_type`을 `'audio' | 'video'`만 허용하도록 CHECK 제약 추가.
  - 이미지 배경(`background_image`)은 nodes 테이블의 `background_image_path` 컬럼으로 분리 저장.
  - node_media = 오디오/비디오 인디케이터(▶), background_image = 노드 도형 배경 렌더링 — 역할이 완전히 다름.
  - 참고: `docs/03-editor-core/node/05-node-style.md` § 정합성 보완

---

### 4. revisions → map_revisions

```sql
CREATE TABLE public.map_revisions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  map_id      UUID NOT NULL REFERENCES public.maps(id) ON DELETE CASCADE,
  version     INT  NOT NULL,
  patch_json  JSONB NOT NULL,
  client_id   VARCHAR(100),
  patch_id    VARCHAR(200) UNIQUE,
  created_by  UUID REFERENCES public.users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_map_revisions_map_id ON public.map_revisions(map_id, version DESC);
```

### [변경 주석]
- 기존 문서에는 `revisions` 테이블과 `change_type = snapshot | patch` 구조가 설명돼 있었음.
- 최신 autosave / backend 문맥은 **snapshot 중심이 아니라 patch 중심**이므로,
  최신 schema.sql 기준의 `map_revisions` 구조로 맞추는 것이 더 정확하다.
- 핵심 변경점:
  - revisions → map_revisions
  - snapshot/patch 혼합 설명 → patch_json + version 중심 구조
  - patch_id(unique)로 멱등성(idempotency) 보장

---

### 5. published_maps

```sql
CREATE TABLE public.published_maps (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  map_id          UUID NOT NULL REFERENCES public.maps(id) ON DELETE CASCADE,
  publish_id      VARCHAR(20) UNIQUE NOT NULL,  -- URL slug (랜덤 12자)
  storage_path    VARCHAR(500),                 -- 미리보기 실루엣 키
  -- 퍼블리싱 문서함 안의 상태 (2026-09-05 델타)
  visibility      VARCHAR(10) NOT NULL DEFAULT 'public'
                  CHECK (visibility IN ('private', 'public', 'paid')),
  published_at    TIMESTAMPTZ DEFAULT NOW(),
  unpublished_at  TIMESTAMPTZ                   -- NOT NULL = 등록 취소(주소 소멸)
);

CREATE INDEX idx_published_maps_publish_id ON public.published_maps(publish_id);
```

**2026-09-04 — 실제로 쓰기 시작했다** (`apps/api/src/publish/`).

**2026-09-05 — `visibility` 를 더했다** (더하는 델타 ·
`deltas/2026-09-05-publish-visibility.sql`).

* **행이 있는 동안 주소는 산다.** `visibility` 는 그 주소를 **남에게 여는가**
  만 정한다 — `private`(보관)은 주소를 그대로 두고 404 로 닫는다.
  주소를 죽이는 것은 `unpublished_at`(등록 취소) 하나뿐이다.
* 기존 행은 전부 `public` 이 된다 — 지금까지의 동작 그대로다.
* 칸이 없는 서버에서도 앱은 죽지 않는다: 서버가 **모두 무료공개로 보고**
  전환 기능만 끈다(`common/table-ready.ts` 의 `columnReady`).
* RLS 의 익명 읽기 정책도 `visibility = 'public'` 을 함께 본다.

* `publish_id` 는 서버가 **소문자·숫자 12자**로 뽑는다. 헷갈리는 글자
  (`0 o 1 l i`)를 뺀 31자 집합 — 링크를 눈으로 옮겨 적는 사람이 있고,
  그때 틀리면 404 를 만난다.
* **활성 링크는 맵당 1개**다(`unpublished_at IS NULL` 인 행). 게시를
  취소하면 행은 남고 `unpublished_at` 만 채워진다 — 지운 적 없는 기록이다.
* **조회는 `maps` 와 조인해 `deleted_at IS NULL` 을 직접 본다.** 우리 맵
  삭제는 soft-delete 라 `ON DELETE CASCADE` 가 돌지 않는다. 이걸 빠뜨리면
  휴지통에 있는 맵이 계속 공개된다.
* `storage_path` 는 **아직 쓰지 않는다.** 공개 화면은 저장 스냅샷
  (`map_documents.doc`)을 받아 브라우저가 그린다.
* 이 표가 **없는 서버에서도 앱은 산다** — 게시 기능만 꺼진다
  (`apps/api/src/common/table-ready.ts`).

---

### 6. tags

> **[v3.1 수정]** workspace 협업 시 태그 공유를 지원하기 위해 `workspace_id` 컬럼 추가.
> - `workspace_id = NULL` : 개인 태그 (워크스페이스 없이 사용하는 사용자)
> - `workspace_id = UUID` : 워크스페이스 공유 태그 (멤버 모두 사용 가능)
> - UNIQUE 제약도 `(workspace_id, name)` 기준으로 변경하여 워크스페이스별 중복 방지

```sql
CREATE TABLE public.tags (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- 생성자 (ON DELETE CASCADE: 사용자 탈퇴 시 개인 태그 삭제)
  owner_id      UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  -- 워크스페이스 태그 (NULL = 개인 태그, NOT NULL = 워크스페이스 공유 태그)
  workspace_id  UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name          VARCHAR(50) NOT NULL,
  color         VARCHAR(7) NOT NULL DEFAULT '#888888',  -- hex
  created_at    TIMESTAMPTZ DEFAULT NOW(),

  -- workspace_id 기준 중복 방지
  --   개인 태그 (workspace_id IS NULL): owner_id + name 조합 유일
  --   워크스페이스 태그: workspace_id + name 조합 유일
  UNIQUE(owner_id, name),
  UNIQUE(workspace_id, name)
);

CREATE INDEX idx_tags_owner_id      ON public.tags(owner_id);
CREATE INDEX idx_tags_workspace_id  ON public.tags(workspace_id) WHERE workspace_id IS NOT NULL;
```

---

### 7. exports

```sql
CREATE TABLE public.exports (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  map_id        UUID NOT NULL REFERENCES public.maps(id) ON DELETE CASCADE,
  user_id       UUID REFERENCES public.users(id),
  format        VARCHAR(20) NOT NULL,  -- 'markdown' | 'html'
  status        VARCHAR(20) NOT NULL DEFAULT 'pending',
  storage_path  VARCHAR(500),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### [변경 주석]
- 기존 문서에는 exports 테이블 설명이 없었지만,
  최신 schema.sql에는 export 작업 이력 관리용 exports 테이블이 추가되어 있다.
- export가 즉시 다운로드형에서 background job형으로 커질 가능성을 생각하면
  이 테이블은 문서에 반드시 반영하는 편이 맞다.

---

### 8. ai_requests / ai_jobs

```sql
CREATE TABLE public.ai_jobs (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID NOT NULL REFERENCES public.users(id),
  map_id           UUID REFERENCES public.maps(id),
  job_type         VARCHAR(30) NOT NULL,   -- 'generate' | 'expand' | 'summarize'
  prompt           TEXT NOT NULL,
  result_markdown  TEXT,
  model            VARCHAR(100),
  tokens_used      INTEGER,
  status           VARCHAR(20) NOT NULL DEFAULT 'pending',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### [변경 주석]
- 기존 문서에는 `ai_requests` 테이블로 설명했으나,
  최신 schema.sql은 작업 큐/비동기 처리 관점을 반영한 `ai_jobs` 형태다.
- Worker/BullMQ 구조와 더 잘 맞는 것은 ai_jobs 쪽이다.
- 따라서 최신 구현 기준 설명은 ai_jobs로 통일하는 것이 좋다.

---

### 9. node_translations (V2)

```sql
CREATE TABLE public.node_translations (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  node_id           UUID NOT NULL REFERENCES public.nodes(id) ON DELETE CASCADE,
  target_lang       VARCHAR(20) NOT NULL,
  translated_text   TEXT NOT NULL,
  source_text_hash  VARCHAR(128) NOT NULL,
  model_version     VARCHAR(60),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (node_id, target_lang)
);
```

---

### 10. field_registry (V3)

```sql
CREATE TABLE public.field_registry (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type     VARCHAR(50)  NOT NULL,
  field_key       VARCHAR(100) NOT NULL,
  label_ko        VARCHAR(200) NOT NULL,
  table_name      VARCHAR(100) NOT NULL,
  column_name     VARCHAR(200) NOT NULL,
  data_type       VARCHAR(50)  NOT NULL,
  is_editable     BOOLEAN NOT NULL DEFAULT TRUE,
  is_json_path    BOOLEAN NOT NULL DEFAULT FALSE,
  json_path       VARCHAR(200),
  display_order   INT NOT NULL DEFAULT 0,
  description     TEXT
);
```

---

### 11. node_schedule — WBS 일정/마일스톤/진척률 (planned — V1)

```sql
-- WBS 일정 정보 (1:1 optional, node_id = PK)
CREATE TABLE public.node_schedule (
  node_id       UUID     PRIMARY KEY REFERENCES public.nodes(id) ON DELETE CASCADE,
  start_date    DATE     DEFAULT NULL,
  end_date      DATE     DEFAULT NULL,
  is_milestone  BOOLEAN  NOT NULL DEFAULT FALSE,
  progress      SMALLINT DEFAULT 0
                CHECK (progress BETWEEN 0 AND 100),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- 유효성 제약
  CONSTRAINT chk_wbs_date_order CHECK (
    end_date IS NULL OR start_date IS NULL
    OR end_date >= start_date
  ),
  CONSTRAINT chk_milestone_single_date CHECK (
    NOT is_milestone
    OR (start_date = end_date)
    OR end_date IS NULL
  )
);

CREATE INDEX idx_node_schedule_dates
  ON public.node_schedule(start_date, end_date)
  WHERE start_date IS NOT NULL;
```

> **설계 결정 이유**: WBS 비활성 노드는 row 자체가 없어 NULL 컬럼 낭비 없음. 독립적 마이그레이션 가능.

---

### 12. node_resources — 리소스(사람) 할당 (WBS · Kanban 공통) (planned — V1)

```sql
-- 노드에 사람(리소스)을 할당하는 테이블
-- WBS 모드: Activity 담당자/검토자 / Kanban 모드: 카드 담당자 공통 사용
CREATE TABLE public.node_resources (
  id                UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  node_id           UUID         NOT NULL REFERENCES public.nodes(id) ON DELETE CASCADE,

  -- 내부 사용자 (easymindmap 계정)
  user_id           UUID         REFERENCES public.users(id) ON DELETE SET NULL,

  -- 외부 사용자 (Redmine 연동 시)
  redmine_user_id   INTEGER      DEFAULT NULL,   -- Redmine user.id
  redmine_user_name VARCHAR(100) DEFAULT NULL,  -- 캐시 (API 호출 최소화)

  -- 역할
  role              VARCHAR(30)  NOT NULL DEFAULT 'assignee',
  -- 'assignee'  : 담당자 (메인 책임자)
  -- 'reviewer'  : 검토자
  -- 'observer'  : 참관자 (알림만)

  -- WBS 전용 (Kanban에서는 NULL 허용)
  allocated_hours   NUMERIC(6,2) DEFAULT NULL,  -- 할당 공수 (시간)

  created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

  -- 동일 노드에 동일 사용자를 동일 역할로 중복 할당 불가
  CONSTRAINT uq_node_resource_user
    UNIQUE NULLS NOT DISTINCT (node_id, user_id, role),
  CONSTRAINT uq_node_resource_redmine_user
    UNIQUE NULLS NOT DISTINCT (node_id, redmine_user_id, role),

  -- user_id 또는 redmine_user_id 중 하나는 반드시 있어야 함
  CONSTRAINT chk_resource_identity CHECK (
    user_id IS NOT NULL OR redmine_user_id IS NOT NULL
  )
);

CREATE INDEX idx_node_resources_node_id ON public.node_resources(node_id);
CREATE INDEX idx_node_resources_user_id ON public.node_resources(user_id)
  WHERE user_id IS NOT NULL;
```

| 모드 | 사용 방식 |
|------|----------|
| WBS 모드 | Activity 담당자/검토자 할당, `allocated_hours` 입력 가능 |
| Kanban 모드 | 카드(Level 3 노드) 담당자 할당, `allocated_hours` 미사용 (NULL) |
| 일반 mindmap | 선택적 사용 가능 (view_mode 무관) |

---

### 13. redmine_project_maps — 맵 ↔ Redmine 프로젝트 연결 (planned — V1)

```sql
CREATE TABLE public.redmine_project_maps (
  id                         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  map_id                     UUID        NOT NULL UNIQUE REFERENCES public.maps(id) ON DELETE CASCADE,
  redmine_base_url           VARCHAR(500) NOT NULL,        -- 예: https://redmine.example.com
  redmine_project_id         INTEGER     NOT NULL,          -- Redmine project.id
  redmine_project_identifier VARCHAR(100),                  -- Redmine project.identifier (slug)
  api_key_encrypted          VARCHAR(500) NOT NULL,         -- AES-256 암호화 저장 (절대 평문 보관 금지)
  sync_direction             VARCHAR(20) NOT NULL DEFAULT 'bidirectional',
  -- 'pull_only'     : Redmine → Mindmap 단방향
  -- 'push_only'     : Mindmap → Redmine 단방향
  -- 'bidirectional' : 양방향 (기본값)
  auto_create_issues         BOOLEAN     NOT NULL DEFAULT TRUE,
  -- TRUE: 노드 생성 시 Redmine Issue 자동 생성
  default_tracker_id         INTEGER     DEFAULT NULL,
  default_status_id          INTEGER     DEFAULT NULL,
  last_synced_at             TIMESTAMPTZ DEFAULT NULL,
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

---

### 14. redmine_sync_log — 동기화 이력 (planned — V1)

```sql
CREATE TABLE public.redmine_sync_log (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  map_id           UUID        NOT NULL REFERENCES public.maps(id) ON DELETE CASCADE,
  node_id          UUID        REFERENCES public.nodes(id) ON DELETE SET NULL,
  direction        VARCHAR(10) NOT NULL,   -- 'pull' | 'push'
  action           VARCHAR(20) NOT NULL,   -- 'create' | 'update' | 'delete' | 'full_sync'
  status           VARCHAR(20) NOT NULL,   -- 'success' | 'failed'
  redmine_issue_id INTEGER     DEFAULT NULL,
  http_status      SMALLINT    DEFAULT NULL,  -- Redmine API 응답 HTTP 코드
  error_detail     TEXT        DEFAULT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_sync_log_map_id
  ON public.redmine_sync_log(map_id, created_at DESC);
CREATE INDEX idx_sync_log_node_id
  ON public.redmine_sync_log(node_id)
  WHERE node_id IS NOT NULL;
```

---

### [설계 노트] map_themes 테이블 미포함 사유

> 다른 검토 문서에서 `map_themes` 테이블이 언급되었으나, 현재 easymindmap MVP/V1 설계 범위에는 포함되지 않습니다.

| 항목 | 내용 |
|------|------|
| **제외 사유** | 노드 스타일은 `nodes.style_json` JSONB 컬럼에 개별 저장. 맵 전체 테마는 현재 구현 범위 외 (V2+ 후보) |
| **현재 대안** | 사용자가 개별 노드 색상/폰트/도형을 직접 설정. 루트→자식 스타일 상속 규칙으로 일관성 유지 |
| **향후 확장** | V2 이후 `map_themes` 테이블 추가 검토 가능: `{id, name, stylePresets: JSONB, isPublic, ownerId}` |

#### 향후 관리 테이블 (Supabase 연동 시 — 시스템 관리자 설정 메뉴에서 CRUD)

현재 프론트엔드에 하드코딩된 두 목록은 서버 연동 시 아래 테이블로 이관하고,
시스템 관리자 설정 메뉴(32-settings.md)에서 추가·수정·삭제한다.

```sql
-- 노트 코드 블록의 언어 목록
-- (현재: NoteTagTab.tsx의 CODE_LANGUAGES 상수)
CREATE TABLE code_languages (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        VARCHAR(50) NOT NULL UNIQUE,   -- 표시명 (Shell, PHP, Node …)
  sort_order  INT NOT NULL DEFAULT 0,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE, -- 삭제 대신 비활성화 (기존 노트 보존)
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 노드 아이콘 카탈로그
-- (현재: IconTab.tsx의 CATEGORIES 상수 — 분류별 이모지 목록)
CREATE TABLE icon_catalog (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category    VARCHAR(50) NOT NULL,          -- 아이콘 분류 (상태, 사물, 기호 …)
  glyph       VARCHAR(50) NOT NULL,          -- 아이콘 그림 (이모지 또는 이미지 URL)
  name        VARCHAR(100) NOT NULL,         -- 아이콘 명칭 (검색·툴팁용)
  sort_order  INT NOT NULL DEFAULT 0,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

* `nodes.icon`은 glyph 값을 그대로 저장(비정규화)하므로, 카탈로그 항목을
  삭제해도 기존 맵의 아이콘 표시는 깨지지 않는다 (is_active로만 관리).
* 노트 블록의 `lang`도 표시명 문자열을 저장 — 언어 비활성화 시 기존 노트는
  유지되고 선택 목록에서만 사라진다.

```sql
-- 시스템 전역 기본값 (관리자 설정 메뉴에서 수정)
-- 예: 노트 뷰어 팝업 창의 기본 크기
CREATE TABLE system_settings (
  key         VARCHAR(80) PRIMARY KEY,       -- 'note_viewer.width' 등
  value       JSONB NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 초기값 예시
-- ('note_viewer.size', '{"width": 300, "maxHeightPct": 62}')
```

* **노트 뷰어 창 크기 우선순위**: 사용자 설정
  (`users.ui_preferences_json.noteViewer = {width, maxHeightPct}`) →
  시스템 기본값(`system_settings['note_viewer.size']`) → 프론트 하드코딩
  (현재 NoteViewerPopover.tsx: 300 × 62%).
* MVP 프론트엔드는 하드코딩 값을 사용하며, 서버 연동 시 위 우선순위로
  이관한다 (32-settings.md §4.2, §4.3.1 참조).

```sql
-- 글꼴 카탈로그 (맵 설정 > 레벨별 폰트의 글꼴 선택 목록)
-- (현재: MapSettingsPanel.tsx의 FONT_FAMILIES 상수 — 하드코딩 6종)
CREATE TABLE font_catalog (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  label       VARCHAR(80) NOT NULL,          -- 표시명 (맑은 고딕, 명조 …)
  css_stack   VARCHAR(300) NOT NULL,         -- CSS font-family 문자열
  sort_order  INT NOT NULL DEFAULT 0,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

* **맵 설정(레벨별 폰트) 저장 위치**: `maps.settings_json.levelFonts`
  (`[{size?, family?} × 5]` — index 0=Root … 4=Level4+, 현재 프론트
  `map.settings.levelFonts`). `family`에는 css_stack 문자열을 비정규화
  저장하므로 카탈로그 항목 비활성화 후에도 기존 맵 표시는 유지된다.
* **맵 설정(레벨별 레이아웃)**: `maps.settings_json.levelLayouts`
  (`[(layoutType|null) × 5]` — index 1=Level1 … 4=Level4+, 0=Root는 맵
  전체 레이아웃). 선택 시 해당 레벨 노드 전체에 서브트리 레이아웃을 일괄
  적용(각 노드의 layoutType에도 기록됨 — 뷰어·내보내기 호환). 맵 전체
  레이아웃 변경 시 함께 초기화.

```sql
-- 사용자 템플릿 (템플릿 패널 '내 템플릿' — 편집 중인 맵을 템플릿으로 등록)
-- (현재: 프론트 localStorage 'easymindmap.userTemplates.v1' — 서버 연동 시
--  최초 로그인 때 이 로컬 등록분을 서버로 이관한다)
CREATE TABLE templates (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id UUID REFERENCES workspaces(id),    -- NULL = 개인 템플릿
  name         VARCHAR(120) NOT NULL,
  node_count   INT NOT NULL DEFAULT 0,            -- 목록 표시용
  map_json     JSONB NOT NULL,                    -- SampleMap 직렬화 (settings 포함)
  is_shared    BOOLEAN NOT NULL DEFAULT FALSE,    -- 워크스페이스 공유 여부
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

---

---

### [v3.3 추가] 협업맵 관련 테이블 (planned — 협업 단계)

> 상세 DDL: `docs/02-domain/collaboration-schema.sql`
> ⚠️ 아래 컬럼·테이블은 실물 스키마에 없다. 실물 `maps.kind='collab'` 는
> 현재 분류 표식일 뿐이며, 실제 협업 컬럼은 협업 단계에서 추가된다.

#### maps 컬럼 추가
| 컬럼 | 타입 | 설명 |
|---|---|---|
| `is_collaborative` | BOOLEAN DEFAULT false | 협업맵 여부 |
| `collab_owner_id` | UUID FK → users | 현재 creator (소유권 이양 시 업데이트) |

#### nodes 컬럼 추가
| 컬럼 | 타입 | 설명 |
|---|---|---|
| `created_by` | UUID FK → users | 노드 최초 생성자 (수정/삭제 권한 판단 기준) |

#### map_collaborators (신규)
| 컬럼 | 타입 | 설명 |
|---|---|---|
| `id` | UUID PK | |
| `map_id` | UUID FK → maps | |
| `user_id` | UUID FK → users | |
| `role` | VARCHAR(20) | `'creator'` \| `'editor'` |
| `scope_type` | VARCHAR(20) | `'full'`(creator전용) \| `'level'` \| `'node'` |
| `scope_level` | INT NULL | depth ≥ scope_level 편집 가능 |
| `scope_node_id` | UUID NULL FK → nodes | 해당 노드+하위 편집 가능 |
| `status` | VARCHAR(20) | `pending\|active\|rejected\|removed` |

#### map_ownership_history (신규)
| 컬럼 | 타입 | 설명 |
|---|---|---|
| `id` | UUID PK | |
| `map_id` | UUID FK → maps | |
| `from_user_id` | UUID FK → users | 이양한 creator |
| `to_user_id` | UUID FK → users | 이양받은 editor |
| `transferred_at` | TIMESTAMPTZ | |

---

## Row Level Security (RLS) 정책

> **⚠️ 정정 (2026-08-04)**: RLS 는 **2차 방어선**이다. 현행 API 는
> `DATABASE_URL` 로 pg Pool 직결(superuser 급)이라 RLS 를 타지 않으며,
> **1차 격리는 모든 쿼리의 `owner_id = 현재 사용자` 조건**이다. 저장
> 격리·인증(JWT 검증)은 앱 책임이다. RLS 는 향후 PostgREST/Realtime 등
> Supabase 스택 경유 접근을 열 때를 위한 안전망으로 스키마에 유지한다.
>
> 실물 스키마에는 아래 maps/nodes/published_maps 정책 외에 실물 전용
> 테이블 4종의 정책이 추가로 있다:
> - `map_folders` — "users can manage own folders"
> - `map_documents` — "owners can manage own map document"
> - `map_document_versions` — "owners can manage own map document versions"
> - `attachments` — "users can manage own attachments"

```sql
-- maps 테이블 RLS
ALTER TABLE public.maps ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users can view own maps"
  ON public.maps FOR SELECT
  USING (auth.uid() = owner_id AND deleted_at IS NULL);

-- 워크스페이스 멤버도 maps 조회 가능 (V1 협업)
CREATE POLICY "workspace members can view maps"
  ON public.maps FOR SELECT
  USING (
    deleted_at IS NULL AND
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = maps.workspace_id
        AND wm.user_id = auth.uid()
    )
  );

CREATE POLICY "users can insert own maps"
  ON public.maps FOR INSERT
  WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "users can update own maps"
  ON public.maps FOR UPDATE
  USING (auth.uid() = owner_id);

-- 워크스페이스 editor 역할은 맵 업데이트 가능
CREATE POLICY "workspace editors can update maps"
  ON public.maps FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = maps.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'editor')
    )
  );

CREATE POLICY "users can delete own maps"
  ON public.maps FOR DELETE
  USING (auth.uid() = owner_id);

-- nodes 테이블 RLS (소유자 + 워크스페이스 멤버 접근)
-- ⚠️ MVP에서는 소유자 전용으로 시작, V1 협업 활성화 시 아래 두 정책 추가
ALTER TABLE public.nodes ENABLE ROW LEVEL SECURITY;

-- 소유자: 모든 조작 허용
CREATE POLICY "map owners can manage all nodes"
  ON public.nodes FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.maps
      WHERE maps.id = nodes.map_id
        AND maps.owner_id = auth.uid()
    )
  );

-- 워크스페이스 editor: 노드 읽기 + 쓰기 허용 (V1)
CREATE POLICY "workspace editors can manage nodes"
  ON public.nodes FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.maps m
      JOIN public.workspace_members wm ON wm.workspace_id = m.workspace_id
      WHERE m.id = nodes.map_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'editor')
    )
  );

-- 워크스페이스 viewer: 노드 읽기만 허용 (V1)
CREATE POLICY "workspace viewers can read nodes"
  ON public.nodes FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.maps m
      JOIN public.workspace_members wm ON wm.workspace_id = m.workspace_id
      WHERE m.id = nodes.map_id
        AND wm.user_id = auth.uid()
        AND wm.role = 'viewer'
    )
  );

-- published_maps는 퍼블리시된 항목을 누구나 읽기 가능
ALTER TABLE public.published_maps ENABLE ROW LEVEL SECURITY;

CREATE POLICY "published maps are publicly readable"
  ON public.published_maps FOR SELECT
  USING (unpublished_at IS NULL);

CREATE POLICY "owners can manage publish"
  ON public.published_maps FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.maps
      WHERE maps.id = published_maps.map_id
        AND maps.owner_id = auth.uid()
    )
  );
```

---

## 첨부 파일 저장소 — 로컬 디스크 (Supabase Storage 미사용)

> **정정 (2026-08-04)**: Supabase Storage 버킷은 **사용하지 않는다.**
> 실물 구현(B9)은 다음과 같다.

- 첨부 원본은 API 서버의 **`StorageService` 추상화 + local 드라이버**
  (`apps/api/src/storage/storage.service.ts`)가 `STORAGE_LOCAL_DIR`
  디렉터리에 파일로 저장한다 (dev 서버는 NAS NFS 마운트를 지정).
- 메타데이터(소유자·이름·MIME·크기·storage key)는 `public.attachments`
  테이블에 저장한다. storage key 는 서버가 UUID 로만 조립(경로 주입 차단).
- 업로드는 `POST /v1/attachments?mapId=` (multipart, 1개당 기본 200MB —
  `ATTACHMENT_MAX_MB`), 다운로드는 `GET /v1/attachments/:id`
  (`?access_token=` 쿼리 폴백 허용).
- **8MB 초과는 청크 업로드**(`/v1/attachments/uploads` 5종, 상한 1GB) —
  조각을 스트림으로 받아 이어붙인다. **완료 시점에만** `attachments` 에
  INSERT 하므로 미완성 업로드는 목록·쿼터 집계에 나타나지 않는다.
  진행 상태는 DB 가 아니라 `STORAGE_LOCAL_DIR/tmp/<userId>/<uploadId>/`
  의 `meta.json` 에 둔다 — 테이블을 더 만들지 않았다
  (`../04-extensions/attachment-storage.md` §12).
- 쿼터: 사용자의 문서(`map_documents` + `map_document_versions`) + 첨부
  합산이 `users.quota_bytes` 이하 — 초과 시 413.
- **요금제(2026-08-06 확정, 가격 미정)**: Free 10MB · Basic 10GB ·
  Pro 30GB · Team 20GB/사용자. 용량 숫자는 **DB 표 `public.plan_quotas`
  한 곳**에만 있고(2026-08-14: 함수 본문에서 표로 옮겼다 — 관리자 콘솔에서
  바꿀 수 있게), 함수 `public.plan_quota_bytes()` 가 그 표를 읽으며
  `users_sync_quota` 트리거가 `plan` → `quota_bytes` 를 맞춘다 —
  **결제는 `plan` 만 바꾸면 된다.**
  씨앗 INSERT 는 **`ON CONFLICT DO NOTHING`** 이다. `DO UPDATE` 였다면
  `schema.sql` 을 다시 적용할 때마다 **관리자가 콘솔에서 바꾼 값이 조용히
  되돌아간다.**
  API·프런트에는 요금제 **이름만** 있고 숫자는 없다(두 곳에 적으면
  어긋난다).
- 신규 가입은 컬럼 기본값 **`free`(10MB)**, **2026-08-06 12:00 UTC 이전
  가입 계정은 `basic`(10GB)** — `schema.sql` 의 일회성 UPDATE.
  **고정 시각 + `NOT EXISTS(plan <> 'free')`** 두 겹으로 막아 재적용해도
  다시 돌지 않는다(조건이 없으면 재적용마다 신규 무료 사용자까지 올라간다).
- S3 호환 드라이버(MinIO·R2 등)는 향후 인터페이스 구현체 추가로 대응.
  Supabase Storage 버킷 설계(uploads/attachments/exports/published/media)는
  **planned 로만 남긴다** (실물 schema.sql 의 버킷 INSERT 도 주석 처리 상태).

---

## Supabase Realtime (Phase 3 대비 — 스키마에만 존재, 앱 미사용)

```sql
-- nodes 테이블에 Realtime 활성화
ALTER PUBLICATION supabase_realtime ADD TABLE public.nodes;
ALTER PUBLICATION supabase_realtime ADD TABLE public.maps;
```

> **현재 상태 (2026-08-04)**: 위 퍼블리케이션 등록은 실물 schema.sql 에
> 포함되어 있으나 **스키마에만 존재하며 앱은 사용하지 않는다** — Realtime
> 서버가 배포되어 있지 않고, API·프런트 어느 쪽도 구독하지 않는다.

Phase 3에서 실시간 협업 구현 시 Supabase Realtime을 활용하면  
별도 WebSocket 서버 없이 노드 변경 이벤트를 구독/브로드캐스트 가능.

---

## ERD 요약

```
auth.users (Supabase 관리)
    │ 1:1
public.users (프로필 확장)
    │ 1:N
public.maps
    │ 1:N
    ├── public.nodes (트리 구조, self-join)
    ├── public.map_revisions
    ├── public.exports
    ├── public.published_maps
    └── public.redmine_project_maps   (1:0..1, Redmine 연동 설정)

public.users
    │ 1:N
    └── public.tags

public.nodes
    ├── public.node_tags
    ├── public.node_links
    ├── public.node_attachments
    ├── public.node_media
    ├── public.node_notes
    ├── public.node_schedule           (1:0..1, WBS 일정)
    ├── public.node_resources          (1:N, WBS·Kanban 리소스 할당)
    └── (redmine_issue_id → Redmine Issue, 외부 참조)

public.redmine_sync_log
    ├── → public.maps
    └── → public.nodes
```

### [변경 주석]
- 기존 ERD 요약의 `public.nodes.tags[] → public.tags.id (배열 참조)` 설명은 최신 구조와 맞지 않는다.
- 최신 구조는 node_tags를 통한 N:N 관계로 이해해야 한다.
- V1 WBS/Redmine 연동 테이블 4종 추가: `node_schedule`, `node_resources`, `redmine_project_maps`, `redmine_sync_log`

---

## 주요 쿼리 패턴

### 맵 전체 로딩 (노드 포함)
```sql
SELECT * FROM public.nodes
WHERE map_id = $1
ORDER BY depth ASC, order_index ASC;
```

### 노드 일괄 upsert (Autosave)
```sql
INSERT INTO public.nodes (id, map_id, parent_id, text, ...)
VALUES (...)
ON CONFLICT (id) DO UPDATE SET
  text = EXCLUDED.text,
  updated_at = NOW();
```

### Soft delete 맵 조회 (삭제된 것 제외)
```sql
SELECT * FROM public.maps
WHERE owner_id = auth.uid()
  AND deleted_at IS NULL
ORDER BY updated_at DESC;
```

### [변경 주석]
- autosave가 patch 기반으로 가더라도,
  실제 내부 처리에서 일부 node upsert 패턴은 여전히 유효하다.
- 다만 문서상 API 설명은 snapshot 중심보다 patch/version 중심으로 함께 기술하는 것이 정확하다.


---

## 17. 협업 채팅 / Node Thread / AI Preview 저장 구조 (V2~V3)

기존 `node_translations`는 **문서 노드 번역**용이다.  
실시간 협업 채팅과 node thread는 별도의 저장 구조를 둔다.

### 17-1. chat_messages (v1.1 변경)

> **v1.1 변경 사항** (`26-realtime-chat.md` v1.1 반영)
> - `recipient_id` 컬럼 추가: NULL = 전체 공개, UUID = 특정 사용자 DM
> - `client_msg_id` 멱등성 키 추가 (중복 전송 방지)
> - `content` 필드명 통일 (기존 `text` → `content`)
> - DM 수신자 조회 인덱스 추가

```sql
CREATE TABLE public.chat_messages (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  map_id          UUID NOT NULL REFERENCES public.maps(id) ON DELETE CASCADE,
  node_id         UUID REFERENCES public.nodes(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,

  -- v1.1: 전송 대상 지정
  -- NULL     = 전체 협업자에게 공개 (브로드캐스트)
  -- UUID     = 특정 사용자에게만 보이는 DM 메시지
  recipient_id    UUID REFERENCES public.users(id),

  client_msg_id   VARCHAR(80) NOT NULL,     -- 멱등성 키 (중복 전송 방지)
  content         TEXT NOT NULL,
  source_lang     VARCHAR(20),
  source_text_hash VARCHAR(128),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (map_id, user_id, client_msg_id)
);

CREATE INDEX idx_chat_messages_map_created
  ON public.chat_messages(map_id, created_at DESC);
CREATE INDEX idx_chat_messages_node_created
  ON public.chat_messages(node_id, created_at DESC)
  WHERE node_id IS NOT NULL;
-- v1.1: DM 수신자 조회 인덱스
CREATE INDEX idx_chat_messages_recipient
  ON public.chat_messages(recipient_id, map_id, created_at DESC)
  WHERE recipient_id IS NOT NULL;
```

- `node_id IS NULL` → map-room chat
- `node_id IS NOT NULL` → node thread 연결 메시지
- `recipient_id IS NULL` → 전체 공개 메시지 (모든 협업자 조회 가능)
- `recipient_id IS NOT NULL` → DM 메시지 (발신자·수신자만 조회 가능, RLS 적용)
- 채팅 메시지는 autosave revision / undo history 대상이 아님

### 17-1-1. chat_messages RLS 정책 (v1.1 신규)

```sql
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

-- 전체 공개 메시지: 해당 맵 협업자 전원 조회 가능
-- DM 메시지: 발신자(user_id) 또는 수신자(recipient_id)만 조회 가능
CREATE POLICY "chat_messages_select"
  ON public.chat_messages FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.map_collaborators mc
      WHERE mc.map_id = chat_messages.map_id
        AND mc.user_id = auth.uid()
        AND mc.status = 'active'
    )
    AND (
      recipient_id IS NULL                   -- 전체 공개
      OR user_id = auth.uid()                -- 내가 보낸 DM
      OR recipient_id = auth.uid()           -- 내가 받은 DM
    )
  );

-- 메시지 전송: 해당 맵 협업자 (editor 이상)
CREATE POLICY "chat_messages_insert"
  ON public.chat_messages FOR INSERT
  WITH CHECK (
    auth.uid() = user_id AND
    EXISTS (
      SELECT 1 FROM public.map_collaborators mc
      WHERE mc.map_id = chat_messages.map_id
        AND mc.user_id = auth.uid()
        AND mc.status = 'active'
        AND mc.role IN ('creator', 'editor')
    )
  );
```

### 17-1-2. chat_mentions (v1.1 신규)

> @멘션 및 DM 수신 추적 테이블.  
> 오프라인 재접속 시 미읽음 메시지 확인 기능(`CHAT-06`)의 핵심 저장 구조.

```sql
CREATE TABLE public.chat_mentions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  map_id        UUID NOT NULL REFERENCES public.maps(id) ON DELETE CASCADE,
  message_id    UUID NOT NULL REFERENCES public.chat_messages(id) ON DELETE CASCADE,
  sender_id     UUID NOT NULL REFERENCES public.users(id),
  receiver_id   UUID NOT NULL REFERENCES public.users(id),  -- 멘션 수신자 or DM 수신자
  mention_type  VARCHAR(10) NOT NULL DEFAULT 'mention',
                -- 'mention' : @멘션 메시지
                -- 'dm'      : recipient_id 지정 DM 메시지
  is_read       BOOLEAN NOT NULL DEFAULT FALSE,
  read_at       TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (message_id, receiver_id)              -- 동일 메시지 중복 알림 방지
);

-- 수신자별 미읽음 조회 (재접속 시 뱃지 표시)
CREATE INDEX idx_chat_mentions_receiver
  ON public.chat_mentions(receiver_id, map_id, is_read, created_at DESC);

-- 맵별 미읽음 집계 (부분 인덱스로 is_read=FALSE 건만 관리)
CREATE INDEX idx_chat_mentions_map_unread
  ON public.chat_mentions(map_id, receiver_id, is_read)
  WHERE is_read = FALSE;
```

- `mention_type = 'mention'` → @멘션 메시지 (전체 공개 메시지 중 특정인 태그)
- `mention_type = 'dm'` → DM 메시지 수신 (`chat_messages.recipient_id IS NOT NULL` 연동)
- `is_read = false` → 재접속 시 미읽음 뱃지에 카운트됨
- 맵 삭제 시 CASCADE 삭제, 별도 만료 정책 없음

```sql
-- chat_mentions RLS: 본인의 수신 알림만 조회/수정 가능
ALTER TABLE public.chat_mentions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "chat_mentions_select"
  ON public.chat_mentions FOR SELECT
  USING (receiver_id = auth.uid());

CREATE POLICY "chat_mentions_update"
  ON public.chat_mentions FOR UPDATE
  USING (receiver_id = auth.uid());
```

### 17-1-3. dm_messages (V3)

```sql
-- 1:1 DM (V3)
CREATE TABLE public.dm_messages (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  map_id       UUID NOT NULL REFERENCES public.maps(id) ON DELETE CASCADE,
  sender_id    UUID NOT NULL REFERENCES public.users(id),
  recipient_id UUID NOT NULL REFERENCES public.users(id),
  content      TEXT NOT NULL,
  is_read      BOOLEAN NOT NULL DEFAULT false,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_dm_messages_pair
  ON public.dm_messages(map_id, sender_id, recipient_id, created_at DESC);
```

- `chat_messages.recipient_id` 방식(v1.1 DM)과 달리, dm_messages는 완전 독립 1:1 대화 스레드를 위한 V3 테이블
- CHAT-07 V3에서 활성화

### 17-2. chat_message_translations

```sql
CREATE TABLE public.chat_message_translations (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id        UUID NOT NULL REFERENCES public.chat_messages(id) ON DELETE CASCADE,
  target_lang       VARCHAR(20) NOT NULL,
  translated_text   TEXT NOT NULL,
  source_text_hash  VARCHAR(128) NOT NULL,
  provider          VARCHAR(50),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (message_id, target_lang)
);
```

- 수신자별 저장이 아니라 **언어별 1건 저장**이 원칙
- Redis 핫 캐시와 PostgreSQL 영속 캐시를 병행

### 17-3. node_thread_ai_previews

```sql
CREATE TABLE public.node_thread_ai_previews (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  map_id            UUID NOT NULL REFERENCES public.maps(id) ON DELETE CASCADE,
  node_id           UUID NOT NULL REFERENCES public.nodes(id) ON DELETE CASCADE,
  requested_by      UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  action_type       VARCHAR(30) NOT NULL CHECK (action_type IN ('summarize', 'extract_tasks', 'generate_task_nodes')),
  source_message_ids JSONB NOT NULL DEFAULT '[]',
  result_json       JSONB NOT NULL,
  approval_state    VARCHAR(20) NOT NULL DEFAULT 'preview' CHECK (approval_state IN ('preview', 'approved', 'applied', 'discarded')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_at       TIMESTAMPTZ
);
```

- AI 결과는 바로 문서에 반영하지 않는다.
- preview 결과를 저장한 뒤, 사용자 승인 시에만 note 업데이트 또는 child node 생성 patch를 수행한다.

---

## ERD — 전체 구조 요약

> 이 섹션은 `db-schema.md`(v3.1)의 내용을 통합한 것이다.

### 스키마 변경 이력

| 버전 | 날짜 | 주요 변경 내용 |
|---|---|---|
| v1.0 | — | 초기 설계 |
| v2.0 | — | Map Properties 레벨별 설계 반영 (`map_themes` 신규, `nodes` 변경) |
| v2.1 | — | `users` 테이블 휴대폰 번호 컬럼 추가 |
| v3.0 | 2026-03-29 | `ltree` extension 채택 → `nodes.path` LTREE 컬럼 + GIST/BTREE 인덱스<br>`nodes.order_index` INT → FLOAT<br>`nodes.depth` 컬럼 추가<br>`nodes.manual_position` JSONB 도입<br>`nodes.size_cache` JSONB 추가<br>`maps.deleted_at` soft-delete 추가 (30일 휴지통)<br>`published_maps`, `ai_jobs`, `node_translations`, `field_registry` 테이블 추가 |
| v3.1 | 2026-03-30 | 다국어 번역 V2 스키마 반영<br>`users`: `secondary_languages`, `skip_english_translation` 추가<br>`maps`: `translation_policy_json` JSONB 추가<br>`nodes`: `translation_mode`, `translation_override`, `author_preferred_language` 추가 |
| v3.2 | 2026-03-31 | `tags.workspace_id` 추가<br>`nodes.layout_type` NULL 허용<br>`nodes.background_image_*` 전용 컬럼 3개 분리<br>`maps.view_mode`에 `'kanban'` 추가<br>RLS: workspace_members 기반 공유 접근 정책 추가 |
| v3.3 | 2026-04-05 | 협업맵 스키마 반영<br>`maps`: `is_collaborative`, `collab_owner_id` 추가<br>`nodes`: `created_by` 추가<br>`map_collaborators`, `map_ownership_history` 테이블 신규 |
| v3.4 | 2026-04-16 | 채팅 v1.1 반영<br>`chat_messages`: `recipient_id`, `client_msg_id` 추가, `text` → `content` 필드명 통일<br>`chat_mentions` 테이블 신규 (오프라인 멘션/DM 추적)<br>RLS 정책 추가 (`chat_messages`, `chat_mentions`) |
| v3.x | 2026-09-08 | `users.avatar` TEXT 추가 — 프로필 사진(data URL ≤64KB) 또는 이모지 아바타(`emoji:😀`). 더하는 델타 `deltas/2026-09-08-user-avatar.sql`; 열이 없어도 앱은 살고 사진 저장만 안내로 거절 |
| v3.x | 2026-10-05 | `users.language` TEXT 추가 — 고른 화면 언어(`ko`·`en`·`zh`·`ja`, 앱이 검사·CHECK 없음), 어느 기기에서나 같은 언어. 더하는 델타 `deltas/2026-10-05-user-language.sql`; 열이 없어도 앱은 살고 언어는 브라우저에만 기억 |

---

### 전체 관계 트리

```
auth.users  (Supabase Auth 자동 생성)
 └── public.users  (프로필 확장)
      ├── workspaces  (1:N)
      │    ├── workspace_members  (N:N ↔ users)
      │    └── maps  (1:N)
      │         ├── map_revisions     (1:N, 버전 히스토리)
      │         ├── published_maps    (1:N, 공개 스냅샷)
      │         ├── exports           (1:N, 내보내기 작업)
      │         ├── map_collaborators (1:N, 협업자)
      │         └── nodes             (1:N)
      │              ├── node_notes        (1:1)
      │              ├── node_links        (1:N)
      │              ├── node_attachments  (1:N)
      │              ├── node_media        (1:1)
      │              ├── node_tags         (N:N ↔ tags)
      │              └── node_translations (1:N, 다국어)
      ├── tags     (1:N)
      └── ai_jobs  (1:N)

field_registry  (독립 테이블 — 대시보드 필드 메타)
```

---

### 관계 정의

| 관계 | 카디널리티 | FK / 삭제 정책 | 비고 |
|---|---|---|---|
| `auth.users` → `public.users` | 1:1 | 트리거 `handle_new_user` 자동 동기화 | |
| `users` ↔ `workspaces` | N:N | `workspace_members` 연결 테이블 | role: `'owner'` \| `'editor'` \| `'viewer'` |
| `workspaces` → `maps` | 1:N | `workspace_id` FK, **ON DELETE SET NULL** | 워크스페이스 삭제 시 맵은 유지 |
| `maps` → `nodes` | 1:N | `map_id` FK, **ON DELETE CASCADE** | 맵 삭제 시 전체 노드 cascade |
| `nodes` → `nodes` | self-ref | `parent_id` FK, **ON DELETE CASCADE** | 부모 삭제 시 자식 전체 cascade |
| `maps` → `map_revisions` | 1:N | ON DELETE CASCADE | 서버 영속 패치 히스토리 |
| `maps` → `published_maps` | 1:N | ON DELETE CASCADE | 한 맵에 여러 공개 링크 히스토리 |
| `maps` → `exports` | 1:N | ON DELETE CASCADE | export 작업 이력 |
| `nodes` → `node_notes` | 1:1 | `node_id` UNIQUE | |
| `nodes` → `node_links` | 1:N | ON DELETE CASCADE | |
| `nodes` → `node_attachments` | 1:N | ON DELETE CASCADE | |
| `nodes` → `node_media` | 1:1 | `node_id` UNIQUE | Indicator 표시용 오디오/비디오 |
| `nodes` ↔ `tags` | N:N | `node_tags` 연결 테이블 | |
| `nodes` → `node_translations` | 1:N | (`node_id` + `target_lang`) UNIQUE | |
| `users` → `ai_jobs` | 1:N | | |

---

### 인덱스 전체 목록

| 테이블 | 인덱스명 | 컬럼 / 조건 |
|---|---|---|
| `maps` | `idx_maps_owner_id` | `(owner_id)` |
| `maps` | `idx_maps_workspace_id` | `(workspace_id)` |
| `maps` | `idx_maps_deleted_at` | `(deleted_at) WHERE deleted_at IS NULL` |
| `map_revisions` | `idx_map_revisions_map_id` | `(map_id, version DESC)` |
| `nodes` | `idx_nodes_map_id` | `(map_id)` |
| `nodes` | `idx_nodes_parent_id` | `(parent_id)` |
| `nodes` | `idx_nodes_map_order` | `(map_id, order_index)` |
| `nodes` | `idx_nodes_path_gist` | `(path) USING GIST` — ltree `<@` 연산자 |
| `nodes` | `idx_nodes_path_btree` | `(path) USING BTREE` |
| `nodes` | `idx_nodes_translation_skip` | `(map_id, translation_mode) WHERE translation_mode = 'skip'` |
| `node_translations` | `idx_node_translations_node_id` | `(node_id)` |
| `published_maps` | `idx_published_maps_publish_id` | `(publish_id)` |

---

### 주요 설계 포인트

#### ① ltree path (v3.0)
- UUID 하이픈 제거 → `'n_'` + 첫 8자 형태로 ltree 레이블 생성
- GIST 인덱스로 `<@`, `@>`, `~` 연산자 O(log n) 성능
- 노드 이동 시 path 일괄 UPDATE (`move_node_subtree` PostgreSQL 함수)
- `depth = nlevel(path) - 1` (ltree nlevel은 1-based)

#### ② order_index FLOAT (v3.0)
- 새 노드를 두 노드 사이에 삽입: `order = (prev + next) / 2`
- 정수 충돌 없이 O(1) 삽입 가능
- 값이 너무 가까워지면 주기적으로 `1.0, 2.0, 3.0…` 재정규화

#### ③ manual_position JSONB (v3.0)
- freeform 레이아웃 전용: `{ "x": 120.5, "y": 340.0 }`
- 프론트엔드 접근: `node.manual_position?.x`, `node.manual_position?.y`

#### ④ backgroundImage 저장 위치
- **MVP**: `nodes.style_json` 내 `backgroundImage` 키로 통합 저장
- **확장**: `nodes.background_image_json` JSONB 별도 컬럼 분리 가능

#### ⑤ maps soft-delete + 30일 휴지통
- `deleted_at IS NOT NULL` → 사용자에게 숨김, RLS에서 필터
- 지운 직후 문서함에 [되돌리기] 가 10초 보인다
- 30일이 지나거나 최근 50개를 넘으면 영구 삭제 (2027-01-01 구현, [01-map §6.4.1](../03-editor-core/map/01-map.md))
- 영구 삭제는 `maps` 행 삭제 + CASCADE. `ai_jobs.map_id` 만 CASCADE 가 없어 먼저 NULL 로 비운다

#### ⑥ node_media vs backgroundImage 구분

| 항목 | 저장 위치 | 용도 |
|---|---|---|
| `node_media` | `node_media` 테이블 (1:1) | Indicator에 표시되는 오디오/비디오 |
| `backgroundImage` | `nodes.style_json` 내 키 | 노드 도형 배경 이미지 스타일 |

#### ⑦ map_revisions vs 클라이언트 Undo/Redo

| 항목 | 위치 | 특징 |
|---|---|---|
| Undo/Redo | 클라이언트 메모리 | 빠른 편집 UX, 세션 종료 시 소멸 |
| map_revisions | 서버 DB | 영속 버전 — Diff Viewer / 복구 / 감사 로그 |

#### ⑧ layoutType kebab-case 표준화 (v3.0)
- DB 저장값: kebab-case 영문 소문자 (예: `'radial-bidirectional'`)
- kanban 특수 규칙: depth 0 = board, depth 1 = column, depth 2 = card,
  depth 3+ = 카드 하위 트리로 표시 (v1.1에서 3레벨 제한 폐기 — 깊이 제한 없음)

#### ⑨ 번역 정책 3단계 계층 (V2)

| 레벨 | 적용 범위 | 컬럼 / 필드 |
|---|---|---|
| **레벨 1** (사용자) | 모든 맵 기본값 | `users.preferred_language`, `secondary_languages`, `skip_english_translation` |
| **레벨 2** (맵) | 특정 맵 | `maps.translation_policy_json` — NULL이면 사용자 기본 설정 따름 |
| **레벨 3** (노드) | 개별 노드 | `nodes.translation_override` — `force_on` / `force_off` / null |

> **우선순위**: 레벨 3 (노드) > 레벨 2 (맵) > 레벨 1 (사용자)

#### ⑩ Edge 타입 — DB 컬럼 없음 (레이아웃에서 자동 파생)

Edge(연결선) 스타일은 `nodes.layout_type` 값에서 자동으로 파생되므로, 별도 `connector_style` 컬럼이 필요하지 않다.

| layoutType 계열 | Edge 타입 | 연결선 형태 |
|---|---|---|
| `radial-*` | `curve-line` | Cubic Bezier 곡선 |
| `tree-*` / `hierarchy-*` / `process-tree-*` / `freeform` / `kanban` | `tree-line` | **직각선(Orthogonal Connector)** |

- **`connector_style` 컬럼 불필요** — 레이아웃값으로 서버/클라이언트가 자동 결정
- **`line_type` API 파라미터 불필요** — 레이아웃 변경으로 Edge 자동 전환
- 사용자 수동 선택은 MVP 미제공 (Backlog 항목)
- 참조: `docs/03-editor-core/edge-policy.md §3`, `docs/assets/맵진행방향.pdf`

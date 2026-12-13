-- ============================================================
-- easymindmap — apps/api/database/schema.sql
-- 용도: 실제 DB 초기화 스크립트 (개발/테스트 환경용 단독 실행 가능)
-- 기준: docs/02-domain/schema.sql (설계 문서)와 동일 구조
-- DB : Supabase PostgreSQL 16 (Self-hosted, VM-03)
-- 작성: 2026-03-29
--
-- ※ 프로덕션 마이그레이션은 Supabase CLI를 사용하십시오.
--   npx supabase db push
-- ============================================================

-- ============================================================
-- 0. Extensions
-- ============================================================
-- ltree: 계층 경로(path) 기반 subtree 조회 최적화 (GIST 인덱스 활용)
-- gen_random_uuid()는 PostgreSQL 13+ 내장 → uuid-ossp 불필요
CREATE EXTENSION IF NOT EXISTS ltree;

-- ============================================================
-- 1. 사용자 (Supabase Auth 연동)
-- ============================================================
-- auth.users 는 Supabase Auth 가 자동 생성
-- public.users 는 프로필 확장 테이블

CREATE TABLE IF NOT EXISTS public.users (
    id                   UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    display_name         VARCHAR(100),
    preferred_language   VARCHAR(10)  NOT NULL DEFAULT 'ko',
    default_layout_type  VARCHAR(50)  NOT NULL DEFAULT 'radial-bidirectional',
    created_at           TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- auth.users 생성 시 public.users row 자동 생성
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.users (id)
    VALUES (NEW.id)
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================
-- 2. 워크스페이스
-- ============================================================
CREATE TABLE IF NOT EXISTS public.workspaces (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id    UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    name        VARCHAR(255) NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.workspace_members (
    workspace_id  UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    user_id       UUID NOT NULL REFERENCES public.users(id)  ON DELETE CASCADE,
    role          VARCHAR(20) NOT NULL DEFAULT 'editor',  -- 'owner' | 'editor' | 'viewer'
    joined_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (workspace_id, user_id)
);

-- ============================================================
-- 3. 맵
-- ============================================================

-- map_folders: 사용자별 문서함(폴더) 트리 — 2026-08-02 사용자 요청.
--   맵을 폴더로 나눠 저장한다. parent_id NULL = 최상위("홈").
--   폴더 삭제는 API 에서 **비어 있을 때만** 허용한다(내용까지 지우는
--   실수를 막는다) — CASCADE 는 사용자 삭제 시의 정리 경로다.
CREATE TABLE IF NOT EXISTS public.map_folders (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id    UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    parent_id   UUID REFERENCES public.map_folders(id) ON DELETE CASCADE,
    name        VARCHAR(255) NOT NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_map_folders_owner
    ON public.map_folders(owner_id, parent_id);

CREATE TABLE IF NOT EXISTS public.maps (
    id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- ★ RESTRICT (2026-09-04 스키마 정비 A — schema-overhaul-plan.md §2).
    --   CASCADE 였을 때는 **탈퇴 한 번으로 협업맵 참여자들의 작업까지**
    --   사라졌다. 이제 맵이 남아 있으면 DB 가 users 삭제를 막는다 —
    --   앱(account.service.ts)이 단독맵을 먼저 지우고 협업맵은 탈퇴를
    --   막아 안내한다. 이미 있는 DB 의 제약 교체는 파일 끝 §정비 A 참조.
    owner_id                  UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    workspace_id              UUID REFERENCES public.workspaces(id) ON DELETE SET NULL,
    title                     VARCHAR(255) NOT NULL DEFAULT 'Untitled',
    default_layout_type       VARCHAR(50)  NOT NULL DEFAULT 'radial-bidirectional',
    view_mode                 VARCHAR(20)  NOT NULL DEFAULT 'edit',  -- 'edit' | 'dashboard'
    refresh_interval_seconds  INT          NOT NULL DEFAULT 0,       -- 0: off
    current_version           INT          NOT NULL DEFAULT 0,
    deleted_at                TIMESTAMPTZ,  -- soft-delete: NULL = 활성
    created_at                TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at                TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_maps_owner_id    ON public.maps(owner_id);
CREATE INDEX IF NOT EXISTS idx_maps_workspace_id ON public.maps(workspace_id);
CREATE INDEX IF NOT EXISTS idx_maps_deleted_at  ON public.maps(deleted_at) WHERE deleted_at IS NULL;

-- 문서함(폴더) + 맵 유형 — 2026-08-02 추가. 이미 쓰고 있는 DB 에도
-- 그대로 적용되도록 ADD COLUMN IF NOT EXISTS 로 쓴다(멱등).
--   folder_id : NULL = 최상위("홈")
--   kind      : 'solo'(단독맵) | 'collab'(협업맵) — 지금은 분류 표식이며
--               실제 동시 편집은 협업 단계(V1~V2)에서 붙는다
ALTER TABLE public.maps
    ADD COLUMN IF NOT EXISTS folder_id UUID REFERENCES public.map_folders(id) ON DELETE SET NULL;
ALTER TABLE public.maps
    ADD COLUMN IF NOT EXISTS kind VARCHAR(20) NOT NULL DEFAULT 'solo';

CREATE INDEX IF NOT EXISTS idx_maps_folder
    ON public.maps(owner_id, folder_id) WHERE deleted_at IS NULL;

-- 퍼블리싱 문서함 폴더 — 2026-12-14 사용자 요청("퍼블리싱 > 홈 아래에 폴더").
--   map_folders.scope       : 'library'(내 문서, 기본) | 'publish'(퍼블리싱 문서함).
--                             두 트리는 따로 산다 — 이름이 서로 부딪치지 않는다.
--   maps.publish_folder_id  : 퍼블리싱 문서함 안의 자리. folder_id 는 건드리지 않으므로
--                             퍼블리싱을 취소하면 맵은 원래 폴더에 그대로 다시 나타난다
--                             (2026-09-05 결정 유지). 퍼블리싱 판정은 여전히 publish_id 하나.
ALTER TABLE public.map_folders
    ADD COLUMN IF NOT EXISTS scope VARCHAR(20) NOT NULL DEFAULT 'library';
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'map_folders_scope_check') THEN
        ALTER TABLE public.map_folders
            ADD CONSTRAINT map_folders_scope_check CHECK (scope IN ('library', 'publish'));
    END IF;
END $$;
ALTER TABLE public.maps
    ADD COLUMN IF NOT EXISTS publish_folder_id UUID REFERENCES public.map_folders(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_maps_publish_folder
    ON public.maps(owner_id, publish_folder_id) WHERE deleted_at IS NULL AND publish_folder_id IS NOT NULL;

-- ⚠️ 제목 중복(같은 폴더 안 같은 이름) 금지는 **API 에서** 검사한다.
--    유니크 인덱스를 쓰지 않는 이유: 이미 운영 중인 DB 에 중복 제목이
--    남아 있으면 인덱스 생성이 실패해 스키마 적용 전체가 멈춘다.
--    데이터를 정리한 뒤 유니크 인덱스로 승격하는 것이 다음 단계다(B13).

CREATE TABLE IF NOT EXISTS public.map_revisions (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    map_id      UUID NOT NULL REFERENCES public.maps(id) ON DELETE CASCADE,
    version     INT  NOT NULL,
    patch_json  JSONB NOT NULL,
    client_id   VARCHAR(100),
    patch_id    VARCHAR(200) UNIQUE,  -- idempotency key
    created_by  UUID REFERENCES public.users(id),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_map_revisions_map_id ON public.map_revisions(map_id, version DESC);

-- map_documents: 맵당 1건의 "전체 문서 스냅샷"(JSONB).
--   프론트엔드 문서 트리(임베드 이미지·노트·태그·스타일 포함)를 손실 없이
--   통째로 보관하는 단순 클라우드 저장 경로. 정규화된 nodes/map_revisions
--   (세밀 동기화·협업용)와 병행한다.
CREATE TABLE IF NOT EXISTS public.map_documents (
    map_id      UUID PRIMARY KEY REFERENCES public.maps(id) ON DELETE CASCADE,
    doc         JSONB NOT NULL,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- map_document_versions: 저장 시점별 문서 스냅샷 이력 (히스토리 — B8).
--   확정 규칙(2026-07-31): **명시적 저장·맵 닫기 때마다** 저장일시별로
--   1건 쌓는다(자동저장마다가 아니다 — 이미지가 data URL 로 들어가
--   스냅샷이 크기 때문). 복원은 현재 맵을 덮어쓰지 않고 새 맵으로 연다.
--   클라이언트 되돌리기(Ctrl+Z, 세션 한정)와는 완전히 별개.
--   patch 기반 map_revisions(정규화 노드·협업 경로)와도 별개다.
CREATE TABLE IF NOT EXISTS public.map_document_versions (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    map_id      UUID NOT NULL REFERENCES public.maps(id) ON DELETE CASCADE,
    version     INT  NOT NULL,              -- 맵 안에서 1부터 증가
    title       VARCHAR(255) NOT NULL,      -- 저장 시점의 맵 제목
    doc         JSONB NOT NULL,
    created_by  UUID REFERENCES public.users(id),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (map_id, version)
);

CREATE INDEX IF NOT EXISTS idx_map_doc_versions_map
    ON public.map_document_versions(map_id, version DESC);

-- ============================================================
-- 4. 노드
-- ============================================================
-- ltree path 규칙:
--   루트 노드: 'root'
--   하위 노드: parent.path || 'n_' || left(replace(id::text, '-', ''), 8)
--   예: root.n_a1b2c3d4.n_e5f6a7b8
--
-- order_index 는 FLOAT (형제 중간 삽입 O(1), 주기적 재정규화)
-- pos_x / pos_y 컬럼 없음 — 좌표는 manual_position JSONB 단일 컬럼 사용
--   computed 좌표(computedX/Y)는 클라이언트 Layout Engine 에서 계산, DB 미저장
CREATE TABLE IF NOT EXISTS public.nodes (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    map_id           UUID NOT NULL REFERENCES public.maps(id)  ON DELETE CASCADE,
    parent_id        UUID             REFERENCES public.nodes(id) ON DELETE CASCADE,

    -- 콘텐츠 (note 컬럼 없음: node_notes 테이블로 단일화)
    text             TEXT NOT NULL DEFAULT '',

    -- 트리 구조
    depth            INT    NOT NULL DEFAULT 0,
    order_index      FLOAT  NOT NULL DEFAULT 0.0,  -- FLOAT: 중간 삽입 O(1)
    path             LTREE  NOT NULL,               -- 예: root.n_a1b2c3d4

    -- 레이아웃 & 뷰
    layout_type      VARCHAR(50)  NOT NULL DEFAULT 'radial-bidirectional',
    collapsed        BOOLEAN      NOT NULL DEFAULT FALSE,

    -- 도형 & 스타일
    shape_type       VARCHAR(50)  NOT NULL DEFAULT 'rounded-rectangle',
    style_json       JSONB        NOT NULL DEFAULT '{}',

    -- 노드 타입 (V3 대시보드 대비)
    node_type        VARCHAR(30)  NOT NULL DEFAULT 'text',  -- 'text' | 'data-live'

    -- 다국어 (V2 대비)
    text_lang        VARCHAR(20),
    text_hash        VARCHAR(128),  -- SHA-256[:16], 번역 캐시 무효화 키

    -- 자유배치 좌표 (freeform layout 전용)
    -- { x: number, y: number } — 그 외 layout 에서는 NULL
    manual_position  JSONB,

    -- 렌더링 캐시 (서버 기록, 클라이언트 최적화 용도)
    size_cache       JSONB,   -- { width: number, height: number }

    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 기본 인덱스
CREATE INDEX IF NOT EXISTS idx_nodes_map_id    ON public.nodes(map_id);
CREATE INDEX IF NOT EXISTS idx_nodes_parent_id ON public.nodes(parent_id);
CREATE INDEX IF NOT EXISTS idx_nodes_map_order ON public.nodes(map_id, order_index);

-- ltree 인덱스
CREATE INDEX IF NOT EXISTS idx_nodes_path_gist  ON public.nodes USING GIST (path);   -- <@ subtree 조회
CREATE INDEX IF NOT EXISTS idx_nodes_path_btree ON public.nodes USING BTREE (path);  -- exact match / ORDER BY

-- ============================================================
-- 5. 태그
-- ============================================================
CREATE TABLE IF NOT EXISTS public.tags (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id    UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    name        VARCHAR(50)  NOT NULL,
    color       VARCHAR(7)   NOT NULL DEFAULT '#888888',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (owner_id, name)
);

CREATE TABLE IF NOT EXISTS public.node_tags (
    node_id     UUID NOT NULL REFERENCES public.nodes(id) ON DELETE CASCADE,
    tag_id      UUID NOT NULL REFERENCES public.tags(id)  ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (node_id, tag_id)
);

-- ============================================================
-- 6. 노드 부가 정보
-- ============================================================
-- node_notes: 노드당 1건의 노트 (nodes.note 컬럼 없음 — 단일화)
CREATE TABLE IF NOT EXISTS public.node_notes (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    node_id     UUID NOT NULL UNIQUE REFERENCES public.nodes(id) ON DELETE CASCADE,
    content     TEXT NOT NULL DEFAULT '',
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.node_links (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    node_id    UUID NOT NULL REFERENCES public.nodes(id) ON DELETE CASCADE,
    url        TEXT NOT NULL,
    label      VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.node_attachments (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    node_id         UUID NOT NULL REFERENCES public.nodes(id) ON DELETE CASCADE,
    storage_path    VARCHAR(500) NOT NULL,
    filename        VARCHAR(255) NOT NULL,
    mime_type       VARCHAR(100),
    file_size_bytes INT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.node_media (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    node_id      UUID NOT NULL UNIQUE REFERENCES public.nodes(id) ON DELETE CASCADE,
    storage_path VARCHAR(500) NOT NULL,
    media_type   VARCHAR(20) NOT NULL DEFAULT 'image',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 7. Export / Publish
-- ============================================================
CREATE TABLE IF NOT EXISTS public.exports (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    map_id       UUID NOT NULL REFERENCES public.maps(id) ON DELETE CASCADE,
    user_id      UUID REFERENCES public.users(id),
    format       VARCHAR(20) NOT NULL,   -- 'markdown' | 'html'
    status       VARCHAR(20) NOT NULL DEFAULT 'pending',
    storage_path VARCHAR(500),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.published_maps (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    map_id         UUID NOT NULL REFERENCES public.maps(id) ON DELETE CASCADE,
    publish_id     VARCHAR(20) UNIQUE NOT NULL,  -- URL slug (/p/{publish_id})
    storage_path   VARCHAR(500),
    -- 퍼블리싱 문서함 안의 상태 (2026-09-05) — **행이 있는 동안 주소는 그대로다**
    --   private = 보관(비공개) · public = 무료공개 · paid = 유료공개(27a, 준비 중)
    visibility     VARCHAR(10) NOT NULL DEFAULT 'public'
                   CHECK (visibility IN ('private', 'public', 'paid')),
    -- 진열대에 올렸는가 (2026-09-12) — **기본은 FALSE**
    --   FALSE = 링크를 아는 사람만. TRUE = 진열대 목록에 뜨고 robots 가 index.
    --   공개 범위가 넓어지는 것은 사람이 한 번 더 눌러야 일어난다.
    listed         BOOLEAN NOT NULL DEFAULT FALSE,
    -- 유료공개의 **값** (2026-09-21, 27b §3.1) — NULL = 무료.
    --   값만 코어에 둔다. 수수료율·저자 몫·판매 기록은 거래라서 유료
    --   모듈(pro)의 `map_sales` 에만 있다. 값은 비밀이 아니라 **손님에게
    --   보여 줘야 하는 숫자**다 (지식창고 목록·미리보기 화면이 그린다).
    price_krw      INT CONSTRAINT published_maps_price_krw_positive
                       CHECK (price_krw IS NULL OR price_krw > 0),
    paid_at        TIMESTAMPTZ,                  -- 언제부터 유료였나
    published_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    unpublished_at TIMESTAMPTZ                   -- NOT NULL = 퍼블리싱 등록 취소(주소 소멸)
);

CREATE INDEX IF NOT EXISTS idx_published_maps_publish_id ON public.published_maps(publish_id);
-- 진열대 목록의 조회 조건 그대로 — 진열된 맵은 전체의 일부라 인덱스가 작다
-- 유료공개도 목록에 뜬다 (2026-09-21) — 잘린 미리보기와 값이 카드에 실린다
CREATE INDEX IF NOT EXISTS idx_published_maps_listed
    ON public.published_maps (published_at DESC)
 WHERE listed AND visibility IN ('public', 'paid') AND unpublished_at IS NULL;

-- ============================================================
-- 8. AI Jobs
-- ============================================================
CREATE TABLE IF NOT EXISTS public.ai_jobs (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id          UUID NOT NULL REFERENCES public.users(id),
    map_id           UUID REFERENCES public.maps(id),
    job_type         VARCHAR(30) NOT NULL,   -- 'generate' | 'expand' | 'summarize'
    prompt           TEXT NOT NULL,
    result_markdown  TEXT,
    model            VARCHAR(100),
    tokens_used      INT,
    status           VARCHAR(20) NOT NULL DEFAULT 'pending',
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 9. 번역 (V2)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.node_translations (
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

-- ============================================================
-- 10. 대시보드 필드 레지스트리 (V3)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.field_registry (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type   VARCHAR(50)  NOT NULL,
    field_key     VARCHAR(100) NOT NULL,
    label_ko      VARCHAR(200) NOT NULL,
    table_name    VARCHAR(100) NOT NULL,
    column_name   VARCHAR(200) NOT NULL,
    data_type     VARCHAR(50)  NOT NULL,
    is_editable   BOOLEAN NOT NULL DEFAULT TRUE,
    is_json_path  BOOLEAN NOT NULL DEFAULT FALSE,
    json_path     VARCHAR(200),
    display_order INT NOT NULL DEFAULT 0,
    description   TEXT
);

-- ============================================================
-- 11. Row Level Security (RLS)
-- ============================================================

-- map_folders: 내 폴더만 (문서함 — 2026-08-02)
ALTER TABLE public.map_folders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users can manage own folders"
    ON public.map_folders FOR ALL
    USING (auth.uid() = owner_id);

-- maps
ALTER TABLE public.maps ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users can view own maps"
    ON public.maps FOR SELECT
    USING (auth.uid() = owner_id AND deleted_at IS NULL);

CREATE POLICY "users can insert own maps"
    ON public.maps FOR INSERT
    WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "users can update own maps"
    ON public.maps FOR UPDATE
    USING (auth.uid() = owner_id);

CREATE POLICY "users can delete own maps"
    ON public.maps FOR DELETE
    USING (auth.uid() = owner_id);

-- 워크스페이스 멤버 맵 읽기 (V1 협업)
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

-- 워크스페이스 editor/owner 맵 수정 (V1 협업)
CREATE POLICY "workspace editors can update maps"
    ON public.maps FOR UPDATE
    USING (
        EXISTS (
            SELECT 1 FROM public.workspace_members wm
            WHERE wm.workspace_id = maps.workspace_id
              AND wm.user_id = auth.uid()
              AND wm.role IN ('editor', 'owner')
        )
    );

-- map_documents: 소유한 맵의 문서 스냅샷만 접근
ALTER TABLE public.map_documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "owners can manage own map document"
    ON public.map_documents FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.maps m
            WHERE m.id = map_documents.map_id AND m.owner_id = auth.uid()
        )
    );

-- map_document_versions: 소유한 맵의 저장 버전 이력만 접근 (히스토리 — B8)
ALTER TABLE public.map_document_versions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "owners can manage own map document versions"
    ON public.map_document_versions FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.maps m
            WHERE m.id = map_document_versions.map_id AND m.owner_id = auth.uid()
        )
    );

-- nodes
ALTER TABLE public.nodes ENABLE ROW LEVEL SECURITY;

-- 맵 소유자
CREATE POLICY "map owners can manage nodes"
    ON public.nodes FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.maps
            WHERE maps.id = nodes.map_id
              AND maps.owner_id = auth.uid()
        )
    );

-- 워크스페이스 editor/owner (쓰기 포함)
CREATE POLICY "workspace members can manage nodes"
    ON public.nodes FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.workspace_members wm
            JOIN public.maps m ON m.workspace_id = wm.workspace_id
            WHERE m.id = nodes.map_id
              AND wm.user_id = auth.uid()
              AND wm.role IN ('editor', 'owner')
        )
    );

-- 워크스페이스 viewer (읽기 전용)
CREATE POLICY "workspace viewers can read nodes"
    ON public.nodes FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.workspace_members wm
            JOIN public.maps m ON m.workspace_id = wm.workspace_id
            WHERE m.id = nodes.map_id
              AND wm.user_id = auth.uid()
              AND wm.role = 'viewer'
        )
    );

-- published_maps (공개 읽기)
ALTER TABLE public.published_maps ENABLE ROW LEVEL SECURITY;

CREATE POLICY "published maps are publicly readable"
    ON public.published_maps FOR SELECT
    USING (unpublished_at IS NULL AND visibility = 'public');

CREATE POLICY "owners can manage publish"
    ON public.published_maps FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.maps
            WHERE maps.id = published_maps.map_id
              AND maps.owner_id = auth.uid()
        )
    );

-- ============================================================
-- 12. 삭제 정책 메모
-- ============================================================
-- [맵] Soft-delete: deleted_at 설정 → 30일 후 배치로 hard-delete
--   복구: UPDATE maps SET deleted_at = NULL WHERE id = $1 (30일 이내)
--   자동 정리: DELETE FROM public.maps WHERE deleted_at < NOW() - INTERVAL '30 days';
--
-- [노드] ON DELETE CASCADE hard-delete
--   단일 노드 삭제는 클라이언트 Command 히스토리로 Undo 가능 (5~10초 창)
--   대규모 subtree 삭제 시 프론트엔드에서 확인 모달 표시 (자식 ≥ 3개)
--
-- 상세: docs/02-domain/node-hierarchy-storage-strategy.md 「삭제 정책 & Trash 메커니즘」

-- ============================================================
-- 13. Supabase Realtime (V1 협업)
-- ============================================================
ALTER PUBLICATION supabase_realtime ADD TABLE public.nodes;
ALTER PUBLICATION supabase_realtime ADD TABLE public.maps;

-- ============================================================
-- 14. Supabase Storage 버킷
-- ============================================================
-- INSERT INTO storage.buckets (id, name, public) VALUES
--   ('uploads',     'uploads',     false),
--   ('attachments', 'attachments', false),
--   ('exports',     'exports',     false),
--   ('published',   'published',   true),   -- 퍼블리시 HTML은 공개
--   ('media',       'media',       false);

-- ============================================================
-- 15. 첨부 저장소 + 저장 용량 쿼터 (B9 — 2026-08-02)
-- ============================================================
-- 첨부 파일 원본은 API 서버의 저장소 드라이버(로컬 디스크/S3 호환)에
-- 저장되고, 이 테이블은 메타데이터(소유자·이름·크기·storage key)만 담는다.
-- 쿼터 = 사용자의 문서(DB: map_documents + versions) + 첨부 합산이
-- users.quota_bytes 이하여야 한다. 그 값은 **요금제(users.plan)가 정한다.**

ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS quota_bytes BIGINT NOT NULL DEFAULT 1073741824;

-- ── 요금제 (2026-08-06 확정 — 결제 연동은 나중) ─────────────────────
--   Free 10MB · Basic 10GB · Pro 30GB · Team 20GB/사용자
-- 요금(가격)은 아직 정하지 않았다. 여기 있는 것은 **용량 정의**뿐이고,
-- 결제가 붙으면 그쪽에서 이 컬럼만 바꾸면 된다.
ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS plan VARCHAR(20) NOT NULL DEFAULT 'free';

ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_plan_check;
ALTER TABLE public.users
    ADD CONSTRAINT users_plan_check CHECK (plan IN ('free', 'basic', 'pro', 'team'));

COMMENT ON COLUMN public.users.plan IS
    '요금제 — free | basic | pro | team. 저장 용량의 단일 기준이다. '
    '결제를 붙이면 이 컬럼만 바꾸면 quota_bytes 는 트리거가 따라온다.';

-- ── 요금제 → 용량 (2026-08-14: 함수에서 **표**로 옮겼다) ─────────────
--
-- 전에는 이 값들이 함수 본문에 박혀 있어 **바꾸려면 배포가 필요**했다.
-- 관리자 콘솔에서 고칠 수 있게 표로 뺀다 — 함수는 표를 읽기만 한다.
--
-- ★ `ON CONFLICT DO NOTHING` 이 핵심이다. `schema.sql` 은 다시 적용될 수
--   있는데, 그때 `INSERT … DO UPDATE` 였다면 **관리자가 콘솔에서 바꾼
--   값을 배포가 조용히 되돌린다.** 씨앗은 처음 한 번만 심는다.
CREATE TABLE IF NOT EXISTS public.plan_quotas (
    plan        TEXT PRIMARY KEY,
    quota_bytes BIGINT NOT NULL CHECK (quota_bytes > 0),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by  TEXT
);

COMMENT ON TABLE public.plan_quotas IS
    '요금제별 저장 용량 한도와 구독 요금. 관리자 콘솔 → 설정관리에서 바꾼다. '
    'schema.sql 의 씨앗은 ON CONFLICT DO NOTHING 이라 재적용해도 덮지 않는다.';

-- 구독 요금 (2026-08-18) — 결제 연동이 **청구액을 서버에서 계산**할 때 쓴다.
--   0 = 무료(결제하지 않는다). 그 밖에는 PG 최소 금액 때문에 1,000원 이상.
--   화면이 보낸 금액을 그대로 쓰면 1,000원 결제로 상위 요금제를 받아갈 수
--   있으므로, **청구액의 유일한 기준은 이 표**다.
ALTER TABLE public.plan_quotas
    ADD COLUMN IF NOT EXISTS price_krw INT NOT NULL DEFAULT 0
        CHECK (price_krw = 0 OR price_krw >= 1000);

INSERT INTO public.plan_quotas (plan, quota_bytes) VALUES
    ('free',      10485760),   -- 10 MB
    ('basic',  10737418240),   -- 10 GB
    ('pro',    32212254720),   -- 30 GB
    ('team',   21474836480)    -- 20 GB / 사용자
ON CONFLICT (plan) DO NOTHING;

-- 요금제 → 용량. **표가 유일한 기준이다.**
--
-- 표를 읽으므로 IMMUTABLE 일 수 없다 → **STABLE**. (트리거 안에서만 쓰고
-- 인덱스·생성열에 쓰지 않으므로 안전하다 — 쓰는 곳은 sync_quota_from_plan
-- 하나뿐이다.)
--
-- 모르는 요금제는 free 로, 표가 비었으면 10 MB 로 물러선다 — 표가 어떤
-- 이유로 비어도 **한도가 0 이 되어 아무도 저장하지 못하는 일**은 없어야 한다.
CREATE OR REPLACE FUNCTION public.plan_quota_bytes(p TEXT)
RETURNS BIGINT AS $$
    SELECT COALESCE(
        (SELECT quota_bytes FROM public.plan_quotas WHERE plan = lower(COALESCE(p, 'free'))),
        (SELECT quota_bytes FROM public.plan_quotas WHERE plan = 'free'),
        10485760::BIGINT
    );
$$ LANGUAGE sql STABLE;

-- **plan 이 바뀌면 quota_bytes 가 따라온다.** 두 값이 어긋날 수 없게
-- 트리거로 묶는다 — 결제 쪽에서 `UPDATE users SET plan='pro'` 한 줄이면
-- 용량까지 끝난다.
--
-- 반대로 `quota_bytes` 를 직접 UPDATE 하면 그 값이 그대로 남는다
-- (plan 이 바뀌지 않아 트리거가 안 돈다) — **특별 계약용 escape hatch**.
-- 단 그 계정의 plan 을 나중에 바꾸면 그때 덮어써진다.
CREATE OR REPLACE FUNCTION public.sync_quota_from_plan()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' OR NEW.plan IS DISTINCT FROM OLD.plan THEN
        NEW.quota_bytes := public.plan_quota_bytes(NEW.plan);
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS users_sync_quota ON public.users;
CREATE TRIGGER users_sync_quota
    BEFORE INSERT OR UPDATE OF plan ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.sync_quota_from_plan();

ALTER TABLE public.users
    ALTER COLUMN quota_bytes SET DEFAULT 10485760;   -- free 와 같게 (10MB)

COMMENT ON COLUMN public.users.quota_bytes IS
    '저장 용량 한도(바이트) = 문서(map_documents + map_document_versions) + 첨부 합산. '
    'users.plan 이 정하며 users_sync_quota 트리거가 동기화한다 — '
    '특별 계약이면 plan 을 먼저 정한 뒤 이 값을 직접 UPDATE 한다.';

-- ── 기존 계정 Basic 승격 (2026-08-06) ───────────────────────────────
-- **기준 시각 이전에 가입한 계정은 Basic(10GB).** 그 뒤 신규 가입은
-- 컬럼 기본값 그대로 **Free(10MB)** 다. 트리거가 돌아 quota_bytes 도
-- 함께 10GB 가 된다.
--
-- `schema.sql` 은 배포마다 다시 적용된다. 그래서 두 겹으로 막는다 —
--   ① **고정 시각**: 조건이 `NOW()` 거나 아예 없으면 재적용할 때마다
--      그 사이에 가입한 무료 사용자까지 올라간다.
--      **기준 시각은 반드시 "이미 지난" 때여야 한다** — 처음에 미래
--      시각을 적었다가 e2e119 [4] 가 잡아냈다.
--   ② **`NOT EXISTS (… plan <> 'free')`**: 이 승격은 **딱 한 번**만
--      돈다. 한 명이라도 유료 요금제가 되고 나면 다시 돌지 않으므로,
--      나중에 어떤 계정을 일부러 Free 로 내려도 되살아나지 않는다.
UPDATE public.users
   SET plan = 'basic'
 WHERE created_at < TIMESTAMPTZ '2026-08-06 12:00:00+00'
   AND plan = 'free'
   AND NOT EXISTS (SELECT 1 FROM public.users WHERE plan <> 'free');

CREATE TABLE IF NOT EXISTS public.attachments (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id     UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    -- 어느 맵에서 올렸는지 (맵 삭제 시에도 첨부는 남는다 — 다른 맵이
    -- 같은 URL 을 참조할 수 있어 SET NULL)
    map_id       UUID REFERENCES public.maps(id) ON DELETE SET NULL,
    name         VARCHAR(255) NOT NULL,
    mime         VARCHAR(127) NOT NULL DEFAULT 'application/octet-stream',
    size_bytes   BIGINT NOT NULL,
    storage_key  TEXT NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_attachments_owner
    ON public.attachments(owner_id);

ALTER TABLE public.attachments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "users can manage own attachments" ON public.attachments;
CREATE POLICY "users can manage own attachments"
    ON public.attachments FOR ALL
    USING (auth.uid() = owner_id);

-- 히스토리 버전 상세 정보 (2026-08-03 — ThinkWise 참고 요청):
-- 레이아웃·총 노드 수·서버 첨부 합계를 저장 시점에 기록해 목록에 보여준다.
-- (문서 크기는 pg_column_size(doc) 로 이미 조회 — 내장 첨부 포함)
ALTER TABLE public.map_document_versions
    ADD COLUMN IF NOT EXISTS layout_type VARCHAR(50);
ALTER TABLE public.map_document_versions
    ADD COLUMN IF NOT EXISTS node_count INTEGER;
ALTER TABLE public.map_document_versions
    ADD COLUMN IF NOT EXISTS attach_bytes BIGINT;
ALTER TABLE public.map_document_versions
    ADD COLUMN IF NOT EXISTS attach_count INTEGER;

-- 맵 단일 세션 편집 잠금 (2026-08-04) — 같은 맵을 여러 브라우저/PC 에서
-- 동시에 편집해 덮어쓰는 사고 방지. 편집 탭이 하트비트로 유지하고,
-- 60초 넘게 하트비트가 없으면 죽은 잠금으로 보고 다른 세션이 가져간다.
CREATE TABLE IF NOT EXISTS public.map_edit_locks (
    map_id       UUID PRIMARY KEY REFERENCES public.maps(id) ON DELETE CASCADE,
    session_key  VARCHAR(64) NOT NULL,
    user_id      UUID NOT NULL,
    heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ────────────────────────────────────────────────────────────────────
-- 맵 참가자 (2026-08-18) — 협업의 **권한 판정 자리**.
--
-- ★ 왜 이 표가 코어에 있나
--   협업 자체(동시 편집·커서·초대 화면)는 유료 기능이지만, **"이 사람이
--   이 맵을 열어도 되는가"** 는 코어가 답해야 한다. 권한 판정이 플러그인
--   쪽에 흩어지면, 플러그인이 틀렸을 때 **남의 문서가 열린다**. 접근 제어는
--   한 자리에 있어야 하고, 그 자리는 데이터를 가진 쪽이다.
--   유료 모듈을 떼면 이 표는 **비어 있는 채로 아무 일도 하지 않는다**
--   (행을 넣는 초대 흐름이 유료 쪽에 있다) — 코어 동작은 그대로다.
--
-- role: 'editor' 는 읽기·쓰기, 'viewer' 는 읽기만. 소유자는 이 표에 넣지
--   않는다(maps.owner_id 가 이미 답한다 — 두 곳에 같은 사실을 두면 어긋난다).
CREATE TABLE IF NOT EXISTS public.map_members (
    map_id      UUID NOT NULL REFERENCES public.maps(id)  ON DELETE CASCADE,
    user_id     UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    role        VARCHAR(20) NOT NULL DEFAULT 'editor',
    invited_by  UUID REFERENCES public.users(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (map_id, user_id),
    CONSTRAINT map_members_role_chk CHECK (role IN ('editor', 'viewer'))
);

-- "나에게 공유된 맵" 을 사용자 기준으로 찾는 경로
CREATE INDEX IF NOT EXISTS idx_map_members_user ON public.map_members(user_id);

-- ────────────────────────────────────────────────────────────────────
-- 문서함 목록 상세 (2026-08-05): 저장 시점 통계를 map_documents 에 기록
-- — 목록(GET /maps)이 doc 파싱 없이 노드 수·첨부 개수/용량을 보여 준다.
-- 값은 저장(PUT document)할 때마다 서버가 다시 계산한다. 이전에 저장된
-- 행은 NULL 로 남고(프런트가 '—' 표시), 다음 저장 때 채워진다.

ALTER TABLE public.map_documents
    ADD COLUMN IF NOT EXISTS node_count   INTEGER;
ALTER TABLE public.map_documents
    ADD COLUMN IF NOT EXISTS attach_count INTEGER;
ALTER TABLE public.map_documents
    ADD COLUMN IF NOT EXISTS attach_bytes BIGINT;

-- ────────────────────────────────────────────────────────────────────
-- 문서함 **내용 검색** (2026-08-08 사용자 요청): 지금까지 문서함 검색은
-- 폴더 이름·맵 제목만 훑었다. 맵 안(노드 텍스트·노트·태그)까지 찾으려면
-- 서버가 doc 을 매번 파싱해야 하는데, 그건 맵 수만큼 느려진다.
--
-- 그래서 저장할 때 **검색용 평문**을 한 컬럼에 만들어 두고 거기서 찾는다.
--   · 만드는 주체 = DB 트리거. 애플리케이션 코드가 아니라 DB 가 doc 에서
--     직접 뽑으므로 **doc 과 색인이 어긋날 수 없다** (다른 경로로 doc 을
--     써도 색인이 따라온다).
--   · 한 줄 = 한 조각(노드 텍스트 / 노트 / 태그). 줄 안의 개행은 공백으로
--     바꾼다 — 검색 결과 **미리보기**가 "맞은 줄 하나"로 딱 떨어진다.
--   · 인덱스 = pg_trgm GIN. 한국어는 형태소 분석 사전이 없어 to_tsvector
--     방식이 '검색'/'검색어'를 갈라 놓는다. 부분 문자열(ILIKE '%…%')이
--     사람이 기대하는 동작이고, trigram 인덱스가 그걸 가속한다.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

ALTER TABLE public.map_documents
    ADD COLUMN IF NOT EXISTS search_text TEXT;

-- doc(JSONB) → 검색용 평문. 재귀 탐색(`$.map.**`)이라 노드가 아무리
-- 깊어도, 스키마가 늘어나도 따라간다.
--   · `.text`  = 노드 텍스트 + 노트 본문 (둘 다 text 키를 쓴다)
--   · `.tags[*]` / `.tag` = 태그
--   · `.links[*].label` / `.links[*].url` = 링크 이름·주소 (2026-08-08 2차)
--   · `.attachments[*].name` = 첨부 파일명 (2026-08-08 2차)
--
-- ⚠️ 첨부의 `url` 은 **절대 넣지 않는다** — 2MB 이하 첨부는 data URL 로
--    문서에 내장되므로(base64), 그걸 색인에 넣으면 색인이 문서만큼
--    커지고 검색이 base64 쓰레기에 걸린다. 노드 사진 `src` 도 같은 이유
--    로 제외(키 이름이 달라 애초에 안 잡힌다).
CREATE OR REPLACE FUNCTION public.map_search_text(doc JSONB)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
    SELECT string_agg(t, E'\n')
      FROM (
        SELECT DISTINCT btrim(regexp_replace(v #>> '{}', '\s+', ' ', 'g')) AS t
          FROM (
            SELECT jsonb_path_query(doc, '$.map.**.text')    AS v
             UNION ALL
            SELECT jsonb_path_query(doc, '$.map.**.tags[*]')
             UNION ALL
            SELECT jsonb_path_query(doc, '$.map.**.tag')
             UNION ALL
            SELECT jsonb_path_query(doc, '$.map.**.links[*].label')
             UNION ALL
            SELECT jsonb_path_query(doc, '$.map.**.links[*].url')
             UNION ALL
            SELECT jsonb_path_query(doc, '$.map.**.attachments[*].name')
          ) q
         WHERE jsonb_typeof(v) = 'string'
      ) d
     WHERE t <> '';
$$;

-- ────────────────────────────────────────────────────────────────────
-- 유료 맵의 **검색 경계** (2026-09-21, 27b §5.3)
--
-- 유료 맵을 통째로 색인하면 내용 자체는 안 나가도 **"이 맵 안에 그 말이
-- 있다"는 사실**이 `내용 12건` 으로 샌다. 사지 않은 사람이 검색어를 바꿔
-- 가며 두드리면 잘라 낸 부분을 **스무고개로 확인**할 수 있다.
--
-- ★ **"유료로 바꿀 때 색인을 다시 만든다" 로 하지 않는다** (설계 27b §5.3
--   에서 바꾼 자리). 그 방식은 **상태를 바꾸는 절차 하나**에 기대는데,
--   그 절차가 한 번 빠지면(배포 중 오류·직접 UPDATE·복원) 색인은 전문인
--   채로 남고 **아무도 모른다.** 대신 두 색인을 **트리거가 늘 함께** 만들고,
--   조회하는 쪽이 유료 여부를 보고 고른다 — 어긋날 수 있는 순간이 없다.
--
-- `preview_text` 는 `trimForPreview` 와 **같은 경계**다: 중심(깊이 1) +
-- 1레벨 가지(깊이 2)의 **노드 글자와 태그만**. 노트·링크·첨부명은
-- 깊이와 무관하게 들어가지 않는다 (그 안에 본문이 통째로 있을 수 있다).
-- 여기도 **남길 것만 적는다** — 새 칸이 늘어도 기본이 '안 넣는다' 다.
ALTER TABLE public.map_documents
    ADD COLUMN IF NOT EXISTS preview_text TEXT;

CREATE OR REPLACE FUNCTION public.map_preview_text(doc JSONB)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
    SELECT string_agg(t, E'\n')
      FROM (
        SELECT DISTINCT btrim(regexp_replace(v #>> '{}', '\s+', ' ', 'g')) AS t
          FROM (
            -- 중심 (깊이 1)
            SELECT jsonb_path_query(doc, '$.map.root.text')               AS v
             UNION ALL
            SELECT jsonb_path_query(doc, '$.map.root.tags[*]')
             UNION ALL
            SELECT jsonb_path_query(doc, '$.map.root.tag')
             UNION ALL
            -- 1레벨 가지 (깊이 2)
            SELECT jsonb_path_query(doc, '$.map.branches[*].text')
             UNION ALL
            SELECT jsonb_path_query(doc, '$.map.branches[*].tags[*]')
             UNION ALL
            SELECT jsonb_path_query(doc, '$.map.branches[*].tag')
             UNION ALL
            -- 둘째 이후의 중심주제와 그 1레벨 (2026-09-15)
            SELECT jsonb_path_query(doc, '$.map.centers[*].root.text')
             UNION ALL
            SELECT jsonb_path_query(doc, '$.map.centers[*].root.tags[*]')
             UNION ALL
            SELECT jsonb_path_query(doc, '$.map.centers[*].branches[*].text')
             UNION ALL
            SELECT jsonb_path_query(doc, '$.map.centers[*].branches[*].tags[*]')
          ) q
         WHERE jsonb_typeof(v) = 'string'
      ) d
     WHERE t <> '';
$$;

CREATE OR REPLACE FUNCTION public.map_documents_sync_search_text()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.search_text  := public.map_search_text(NEW.doc);
    NEW.preview_text := public.map_preview_text(NEW.doc);
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS map_documents_search_text ON public.map_documents;
CREATE TRIGGER map_documents_search_text
    BEFORE INSERT OR UPDATE OF doc ON public.map_documents
    FOR EACH ROW EXECUTE FUNCTION public.map_documents_sync_search_text();

-- 이미 저장된 맵 메우기. **값이 달라지는 행만** 쓴다 —
-- 처음 적용할 때는 전부 채우고, 추출 규칙이 바뀌었을 때(예: 링크·첨부명
-- 추가)는 그 차이만 다시 쓴다. 안 바뀐 행은 건드리지 않아 테이블이
-- 부풀지 않는다.
UPDATE public.map_documents d
   SET search_text  = n.v,
       preview_text = n.p
  FROM (SELECT map_id, public.map_search_text(doc) AS v,
               public.map_preview_text(doc) AS p
          FROM public.map_documents) n
 WHERE n.map_id = d.map_id
   AND (d.search_text IS DISTINCT FROM n.v OR d.preview_text IS DISTINCT FROM n.p);

-- 부분 문자열 검색 가속 (ILIKE '%…%') — 제목·내용 둘 다
CREATE INDEX IF NOT EXISTS idx_map_documents_search_trgm
    ON public.map_documents USING GIN (search_text gin_trgm_ops);
-- 유료 맵의 검색은 이쪽을 훑는다 (27b §5.3)
CREATE INDEX IF NOT EXISTS idx_map_documents_preview_trgm
    ON public.map_documents USING GIN (preview_text gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_maps_title_trgm
    ON public.maps USING GIN (title gin_trgm_ops);

-- ────────────────────────────────────────────────────────────────────
-- 히스토리 접속 정보 (2026-08-09 사용자 요청): "히스토리에 실행한
-- Platform(Windows 11·Android 14·iOS…)·브라우저 종류·IP 도 함께 기록하고
-- 보여 달라." 저장(버전 생성) 시점의 값을 그 버전 행에 남긴다.
--   · platform/browser 는 **클라이언트가 알려준 값**을 서버가 다듬어 넣는다
--     (UA 문자열만으로는 Windows 10 과 11 을 구분할 수 없다 — 둘 다
--      'Windows NT 10.0' 이다. 브라우저의 User-Agent Client Hints
--      (navigator.userAgentData) 로만 판별된다). 값이 없으면 서버가
--     User-Agent 헤더로 추정한다.
--   · IP 는 **서버가 정한다** — 클라이언트가 보낸 값은 믿지 않는다.
--     'trust proxy' 로 X-Forwarded-For 의 실제 클라이언트 IP 를 쓴다.
--   · 개인정보: 본인이 소유한 맵의 이력에만 남고 RLS 로 본인만 조회한다.
--     맵을 지우면 ON DELETE CASCADE 로 함께 사라진다.
ALTER TABLE public.map_document_versions
    ADD COLUMN IF NOT EXISTS client_platform VARCHAR(60);
ALTER TABLE public.map_document_versions
    ADD COLUMN IF NOT EXISTS client_browser  VARCHAR(60);
-- IPv6 최대 45자 (IPv4-mapped 표기 포함)
ALTER TABLE public.map_document_versions
    ADD COLUMN IF NOT EXISTS client_ip       VARCHAR(45);

-- ────────────────────────────────────────────────────────────────────
-- 회원가입 (2026-08-09 사용자 요청): 가입 시 **이메일 인증 + 성명 +
-- 휴대폰번호**를 받는다. 요금제는 free (users.plan 기본값 그대로).
--
--   · 휴대폰은 **국가번호와 번호를 따로** 담는다 — 글로벌 서비스를
--     염두에 둔 결정. '+82' 처럼 앞에 + 를 붙여 저장하고, 번호는
--     숫자만 남긴다(하이픈·공백 제거). 나라마다 자릿수가 달라
--     형식 검사는 최소로 한다.
--   · phone_verified_at 은 **지금은 항상 NULL** 이다 — 휴대폰 인증
--     시스템은 나중에 붙인다. 자리만 미리 만들어 둔다.
ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS full_name          VARCHAR(100);
ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS phone_country      VARCHAR(6);
ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS phone_number       VARCHAR(20);
ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS phone_verified_at  TIMESTAMPTZ;
ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS email_verified_at  TIMESTAMPTZ;

COMMENT ON COLUMN public.users.full_name IS
    '성명 — 가입 시 입력받는다.';
COMMENT ON COLUMN public.users.phone_country IS
    '국가번호 (+82 형태) — 글로벌 대비로 번호와 분리해 담는다.';
COMMENT ON COLUMN public.users.phone_verified_at IS
    '휴대폰 인증 시각 — 인증 시스템 도입 전까지는 항상 NULL.';

-- 이메일 인증번호 (2026-08-09) — 가입 화면의 [이메일 인증] 버튼.
--   · 코드는 **평문으로 두지 않는다** — sha256 해시만 담는다.
--     메일로 이미 보낸 값이라 DB가 새어도 그것만으로는 못 쓰게.
--   · 이메일당 한 행만 둔다(UPSERT) — 다시 받으면 앞의 것은 무효다.
--   · attempts 로 무차별 대입을 막고(5회), expires_at 으로 만료(10분).
--   · consumed_at 이 차면 그 코드는 끝난 것이다. 다만 가입을 마칠
--     때까지 "이 이메일은 인증됨"을 알아야 하므로 행은 남긴다.
CREATE TABLE IF NOT EXISTS public.email_verifications (
    email        VARCHAR(255) PRIMARY KEY,
    code_hash    VARCHAR(64)  NOT NULL,
    expires_at   TIMESTAMPTZ  NOT NULL,
    attempts     INT          NOT NULL DEFAULT 0,
    -- 재발송 제한용 — 마지막 발송 시각과 최근 1시간 발송 횟수
    sent_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    sent_count   INT          NOT NULL DEFAULT 1,
    window_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    consumed_at  TIMESTAMPTZ,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_verifications_expires
    ON public.email_verifications(expires_at);

COMMENT ON TABLE public.email_verifications IS
    '가입 이메일 인증번호 — 코드는 sha256 해시로만 담는다. '
    '이메일당 1행(UPSERT), 만료 10분, 시도 5회, 재발송 60초 간격/시간당 5회.';

-- ────────────────────────────────────────────────────────────────────
-- 탈퇴한 계정의 묘비 (2026-08-11 — 회원탈퇴)
--
-- 탈퇴는 users 행을 **지운다**(ON DELETE CASCADE 로 맵·첨부까지 사라진다).
-- 그런데 지운 직후에도 그 사람의 **액세스 토큰은 만료 전까지 유효**하다.
-- AuthGuard 는 토큰이 유효하면 없는 사용자를 만들어 주므로(JIT), 묘비가
-- 없으면 **탈퇴한 계정이 되살아난다** — 그 이메일이 auth.users 에 다시
-- 잡혀 같은 주소로 재가입할 수 없게 된다.
--
-- 그래서 id 만 남긴다. 이메일·성명은 남기지 않는다(지우는 것이 목적이다).
-- 재가입하면 GoTrue 가 **새 id** 를 주므로 이 묘비에 걸리지 않는다.
CREATE TABLE IF NOT EXISTS public.deleted_accounts (
    user_id     UUID PRIMARY KEY,
    deleted_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.deleted_accounts IS
    '탈퇴한 계정 id — 만료 전 토큰으로 계정이 되살아나는 것을 막는다. '
    '개인정보는 담지 않는다(재가입은 새 id 라 걸리지 않는다).';

-- ── 로그인 접속 기록 (2026-08-14 사용자 요청) ────────────────────────
--
-- **왜 우리가 따로 남기나**: 로그인은 GoTrue 가 처리하고 그쪽 감사 로그
-- (`auth.audit_log_entries`)에 남지만, supabase/auth v2.194.0 은 그 표의
-- `ip_address` 자리에 **빈 문자열**을 넣는다(token.go·logout.go 에서
-- `NewAuditLogEntry(…, "", …)`). 그래서 **접속 IP 는 GoTrue 쪽에 없다.**
--
-- 우리는 프록시 뒤에서도 진짜 IP 를 본다(`TRUST_PROXY` + Express
-- `trust proxy`, `/v1/health/ip` 로 눈으로 확인할 수 있다). 로그인 직후
-- 프런트가 API 를 한 번 부르면 그때의 IP 를 여기 남긴다.
--
-- **로그인의 기준 목록이 아니다.** 목록·횟수는 여전히 GoTrue 감사 로그가
-- 기준이고, 이 표는 거기에 IP·기기를 **덧붙이는 용도**다 (시각으로 맞춘다).
-- 이 표만 보면 이 기능을 넣기 전의 로그인이 통째로 빠진다.
CREATE TABLE IF NOT EXISTS public.login_events (
    id          BIGSERIAL PRIMARY KEY,
    user_id     UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- IP 는 **서버만 안다** — 클라이언트가 보낸 값은 위조할 수 있어 쓰지 않는다.
    -- 타입은 `map_document_versions.client_ip` 와 **같은 VARCHAR(45)** 로 맞춘다.
    -- INET 을 쓰면 `client_ip::text` 가 `203.0.113.9/32` 처럼 넷마스크를 붙여
    -- 화면에 그대로 새어 나간다(실제로 겪었다 — host() 를 써야 벗겨진다).
    -- 한 저장소 안에서 IP 를 두 가지 방식으로 담을 이유가 없다.
    client_ip   VARCHAR(45),
    -- 플랫폼·브라우저는 반대로 **클라이언트가 더 정확하다**(Client Hints).
    -- 없으면 서버가 User-Agent 로 추정한다 — common/client-info.ts
    platform    VARCHAR(60),
    browser     VARCHAR(60)
);

CREATE INDEX IF NOT EXISTS login_events_user_at_idx
    ON public.login_events (user_id, at DESC);

COMMENT ON TABLE public.login_events IS
    '로그인 직후 우리 API 가 남기는 접속 기록(IP·기기). '
    'GoTrue 감사 로그가 IP 를 남기지 않아 그것을 보완한다 — '
    '로그인 목록·횟수의 기준은 여전히 GoTrue 다. 계정당 최근 200건만 남긴다.';

-- ────────────────────────────────────────────────────────────────────
-- AI API 키 보관 (2026-09-04) — docs/04-extensions/ai/18-ai.md §키 보관
--
-- 사용자가 등록한 AI 회사 API 키를 **계정에** 붙인다. 브라우저에만 있으면
-- PC·브라우저·주소가 바뀔 때마다 다시 등록해야 했다. **평문으로 두지
-- 않는다** — API 가 `AI_KEY_SECRET` 으로 AES-256-GCM 암호화해서 넣고
-- (`account/ai-key-crypto.ts`), 끝자리 4글자(`key_hint`)만 사람이 읽게 둔다.
-- 회원탈퇴는 users 의 CASCADE 로 함께 지워진다.
CREATE TABLE IF NOT EXISTS public.user_ai_keys (
    user_id     UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    -- 'anthropic' | 'openai' | 'gemini' — 프런트 aiProviders.ts 의 PROVIDERS
    provider    VARCHAR(20) NOT NULL,
    -- `v1:<iv>:<tag>:<ciphertext>` (base64) — 형식 표식이 앞에 온다
    key_enc     TEXT NOT NULL,
    -- 화면 표시용 끝자리 (예: '…Ab3z') — 이것만으로는 키를 복원할 수 없다
    key_hint    VARCHAR(8) NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, provider)
);

-- AI 설정(우선순위·모델·EMM 프롬프트 템플릿) — 키와 달리 비밀이 아니라
-- 평문 JSON 이다. 프로필의 'AI 설정' 이 계정을 따라다니게 한다.
CREATE TABLE IF NOT EXISTS public.user_ai_settings (
    user_id     UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
    settings    JSONB NOT NULL,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.user_ai_settings IS
    'AI 설정(사용 우선순위·모델·EMM 프롬프트 템플릿) — 계정당 1행, 평문 JSON. '
    '키는 user_ai_keys(암호화)에 따로 있다 (2026-09-04).';

COMMENT ON TABLE public.user_ai_keys IS
    '사용자가 프로필에 등록한 AI 회사 API 키 — AI_KEY_SECRET 으로 암호화(AES-256-GCM). '
    '평문은 어디에도 남지 않으며, 로그인한 본인에게만 복호화해 돌려준다.';

-- ────────────────────────────────────────────────────────────────────
-- vault 미러 (2026-08-21) — docs/04-extensions/vault-mirror.md §8
--
-- `map_documents.doc` 는 그대로 정본이고, 이 표는 **파일 하나의 현재 상태**만
-- 기억한다. 두 가지를 위해서다.
--
--   rel_path      제목·폴더가 바뀌면 **옛 파일을 치워야 한다**(§3.2).
--                 옛 자리를 기억하지 않으면 제목을 바꿀 때마다 유령 파일이
--                 쌓인다.
--   content_hash  **우리가 마지막에 쓴 내용**의 sha256. 쓰기 전에 디스크의
--                 해시와 비교해, 다르면 사용자가 고친 것이므로 덮어쓰지 않고
--                 `.conflict.md` 로 비킨다(§7 ②③). 이 한 칸이 "사용자가
--                 쓴 것을 우리가 지우지 않는다" 의 전부다.
--
-- 이 표가 비어 있어도 앱은 정상이다 — vault 는 `VAULT_DIR` 이 있을 때만 돈다.
CREATE TABLE IF NOT EXISTS public.vault_files (
    map_id        UUID PRIMARY KEY REFERENCES public.maps(id) ON DELETE CASCADE,
    rel_path      TEXT NOT NULL,      -- '연구/RAG 증분 인덱싱.md' (항상 / 구분, NFC)
    content_hash  CHAR(64) NOT NULL,  -- 우리가 마지막에 쓴 내용의 sha256
    written_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.vault_files IS
    'vault 미러가 쓴 파일의 현재 상태(경로 + 내용 해시). '
    '경로는 옛 파일을 치우는 데, 해시는 사용자가 고친 파일을 '
    '덮어쓰지 않는 데 쓴다 — vault-mirror.md §7.';

-- ────────────────────────────────────────────────────────────────────
-- MCP 개인 액세스 토큰 (2026-09-04) — docs/04-extensions/ai/mcp-connector.md §3
--
-- Claude·ChatGPT 대화가 우리 API 를 부르려면 "누구인지"를 밝혀야 한다.
-- 1단계는 **PAT(개인 액세스 토큰)** 이다(§3 안 B) — 사용자가 계정 화면에서
-- 발급받아 커넥터 설정에 붙여넣는다. OAuth 2.1(안 A)은 3단계다.
--
-- **토큰 원문은 어디에도 남기지 않는다.** 발급 응답에 딱 한 번 보여 주고,
-- DB 에는 sha256 해시만 넣는다. 그래서 DB 를 통째로 훔쳐도 남의 토큰으로
-- 로그인할 수 없다(user_ai_keys 가 키를 암호화해 두는 것과 같은 이유).
-- 해시가 UNIQUE 인 것은 검증이 "해시로 한 행 찾기" 한 번이기 때문이다.
--
-- 폐기는 행을 지우지 않고 `revoked_at` 을 채운다 — 언제 무엇을 껐는지
-- 사용자가 볼 수 있어야 한다(§3 "폐기 수단이 발급과 같은 화면에").
-- 회원탈퇴는 users 의 CASCADE 로 함께 지워진다.
CREATE TABLE IF NOT EXISTS public.api_tokens (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    -- 사람이 알아보는 이름 ('집 노트북 Claude' 등) — 여러 개를 구분하려고
    name         VARCHAR(60) NOT NULL,
    -- sha256(토큰 원문) 64자 hex. **원문은 저장하지 않는다**
    token_hash   CHAR(64) NOT NULL UNIQUE,
    -- 화면에 보여 줄 앞자리 ('emm_a1b2c3d4') — 어느 토큰인지 알아보는 용도
    prefix       VARCHAR(20) NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- 마지막으로 쓰인 때 — "안 쓰는 토큰"을 사용자가 알아보고 끄게 한다.
    -- 매 요청마다 쓰면 부하가 크므로 **하루 한 번**만 갱신한다(서비스 참조)
    last_used_at TIMESTAMPTZ,
    revoked_at   TIMESTAMPTZ
);

-- 검증은 해시로 하고(UNIQUE 인덱스가 받는다), 이 인덱스는 **목록 화면**용이다
CREATE INDEX IF NOT EXISTS api_tokens_user_idx
    ON public.api_tokens (user_id, created_at DESC);

COMMENT ON TABLE public.api_tokens IS
    'MCP 커넥터용 개인 액세스 토큰 — 원문은 저장하지 않고 sha256 해시만 둔다. '
    '폐기는 revoked_at 을 채운다(행을 지우지 않는다). mcp-connector.md §3.';

-- ════════════════════════════════════════════════════════════════════
-- 스키마 정비 A·B·C (2026-09-04) — docs/90-architecture/schema-overhaul-plan.md
--
-- 세 덩어리를 한 자리에 둔다. 전부 멱등이라 **이미 쓰고 있는 DB 에 다시
-- 적용해도 안전**하고, 빈 DB 에서는 위쪽 CREATE TABLE 과 겹치는 부분이
-- 그대로 통과한다(ADD COLUMN IF NOT EXISTS · CREATE … IF NOT EXISTS).
--
-- 델타 미적용 서버에서도 앱은 죽지 않는다 — 새 컬럼·표를 읽는 코드가
-- 아직 없고(B·C 는 표·컬럼만 만든다), A 의 탈퇴 흐름은 CASCADE 든
-- RESTRICT 든 같은 순서로 돈다(맵을 먼저 지우고 users 를 지운다).
-- ════════════════════════════════════════════════════════════════════

-- ── A. maps.owner_id → ON DELETE RESTRICT ─────────────────────────────
--
-- 두 층으로 막는다(계획서 §2.2). DB 는 **마지막 방벽**(앱이 틀려도 막는다),
-- 앱은 **이유를 설명하는 층**(협업맵 목록과 참여자 수를 돌려준다).
--
-- ⚠️ RESTRICT 만 넣고 앱을 안 고치면 탈퇴가 설명 없는 500 이 된다.
--    같은 배포에 account.service.ts 가 들어가야 한다.
-- ⚠️ 제약 이름은 CREATE TABLE 의 인라인 REFERENCES 가 자동으로 붙이는
--    `maps_owner_id_fkey` 와 같다 — 그래서 빈 DB 에서도 DROP → ADD 가
--    같은 이름을 다시 만들 뿐이다. DROP 과 ADD 를 **한 문장씩** 두는 이유:
--    apply-schema.mjs 가 세미콜론 단위로 나눠 돌리기 때문이다.
ALTER TABLE public.maps
    DROP CONSTRAINT IF EXISTS maps_owner_id_fkey;
ALTER TABLE public.maps
    ADD CONSTRAINT maps_owner_id_fkey
    FOREIGN KEY (owner_id) REFERENCES public.users(id) ON DELETE RESTRICT;

-- ── B. 버전 보관 컬럼 — 13a-version-retention.md §4.5 ──────────────────
--
-- 요금제별 보관 일수·영구보관 상한. **NULL = 무제한.** 수치의 정본은
-- 13a §4.5 (free 7일/3개 · basic 90일/20개 · pro 365일/50개 · team 365일/100개).
-- 씨앗은 **컬럼을 처음 만드는 순간에만** 심는다 — 그 뒤로 두 값이 NULL 인
-- 것은 관리자가 "무제한" 으로 바꾼 설정일 수 있어, 재적용이 조건 없이
-- UPDATE 하면 그 설정을 조용히 되돌린다(정리 워커가 붙으면 버전이 지워진다).
-- 그래서 "컬럼이 없었다" 를 초기화의 유일한 신호로 삼는다 — quota_bytes 의
-- ON CONFLICT DO NOTHING 과 같은 정신이다.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'plan_quotas'
       AND column_name = 'version_days'
  ) THEN
    ALTER TABLE public.plan_quotas
      ADD COLUMN version_days INTEGER CHECK (version_days IS NULL OR version_days > 0);
    UPDATE public.plan_quotas SET version_days =   7 WHERE plan = 'free';
    UPDATE public.plan_quotas SET version_days =  90 WHERE plan = 'basic';
    UPDATE public.plan_quotas SET version_days = 365 WHERE plan IN ('pro', 'team');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'plan_quotas'
       AND column_name = 'max_pinned'
  ) THEN
    ALTER TABLE public.plan_quotas
      ADD COLUMN max_pinned INTEGER CHECK (max_pinned IS NULL OR max_pinned >= 0);
    UPDATE public.plan_quotas SET max_pinned =   3 WHERE plan = 'free';
    UPDATE public.plan_quotas SET max_pinned =  20 WHERE plan = 'basic';
    UPDATE public.plan_quotas SET max_pinned =  50 WHERE plan = 'pro';
    UPDATE public.plan_quotas SET max_pinned = 100 WHERE plan = 'team';
  END IF;
END $$;

-- 영구보관(별표) — 사람이 의미를 부여한 버전은 정리 대상에서 뺀다.
--   pinned_by 가 SET NULL 인 이유: 별표를 붙인 사람이 탈퇴해도 **그 표시는
--   남아야 한다.** 누가 붙였는지만 모르게 된다.
ALTER TABLE public.map_document_versions
    ADD COLUMN IF NOT EXISTS pinned    BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.map_document_versions
    ADD COLUMN IF NOT EXISTS label     TEXT;
ALTER TABLE public.map_document_versions
    ADD COLUMN IF NOT EXISTS pinned_by UUID REFERENCES public.users(id) ON DELETE SET NULL;
ALTER TABLE public.map_document_versions
    ADD COLUMN IF NOT EXISTS pinned_at TIMESTAMPTZ;

-- 부분 인덱스가 핵심이다 — 정리 대상(pinned = FALSE)만 들어가므로
-- 영구보관이 늘어도 정리 질의가 느려지지 않는다.
-- (정리 워커 `version-prune` 은 이번 범위 밖 — 컬럼과 인덱스만 만든다.)
CREATE INDEX IF NOT EXISTS idx_versions_prune
    ON public.map_document_versions(map_id, created_at DESC)
    WHERE pinned = FALSE;

-- ── C. 소유권 이전 제안 — 계획서 §4 · 13a §4.5.1 ───────────────────────
--
-- 개설자가 다른 참여자에게 소유권을 **제안 → 수락**으로 넘긴다(일방 이양
-- 없음). A 에서 탈퇴가 막힌 개설자가 쓰는 출구가 이 표다.
--   map_id CASCADE 가 맞다 — 맵이 사라지면 그 맵의 제안도 의미가 없다.
--   A 에서 문제였던 것은 maps.owner_id → users 였지 이쪽이 아니다.
-- (제안·수락 API 와 UI 는 이번 범위 밖 — 표만 만든다.)
CREATE TABLE IF NOT EXISTS public.map_ownership_transfers (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    map_id       UUID NOT NULL REFERENCES public.maps(id)  ON DELETE CASCADE,
    from_user    UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    to_user      UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    status       TEXT NOT NULL DEFAULT 'pending',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    responded_at TIMESTAMPTZ,
    expires_at   TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '14 days',
    CONSTRAINT map_ownership_transfers_status_chk
        CHECK (status IN ('pending', 'accepted', 'declined', 'expired'))
);

-- 한 맵에 열린 제안은 하나만 — 동시에 여러 제안이 열리는 것을 DB 층에서 막는다
CREATE UNIQUE INDEX IF NOT EXISTS idx_transfer_one_open
    ON public.map_ownership_transfers(map_id)
    WHERE status = 'pending';

-- "나에게 온 제안" 을 받는 사람 기준으로 찾는 경로
CREATE INDEX IF NOT EXISTS idx_transfer_to_user
    ON public.map_ownership_transfers(to_user, status);

COMMENT ON TABLE public.map_ownership_transfers IS
    '맵 소유권 이전 제안(제안→수락). 개설자가 탈퇴하려면 협업맵을 넘기거나 지워야 한다 '
    '— schema-overhaul-plan.md §2·§4. 만료 기본 14일.';

-- ── 프로필 사진/아바타 (2026-09-08 사용자 요청) ──────────────────────────
-- 우상단 아바타에 사진이나 이모지 아바타를 쓴다. 없으면 이름 첫 자.
--   · 사진: 앱이 96×96 으로 줄인 data URL (≤ 64KB, image/jpeg·png·webp)
--   · 이모지 아바타: 'emoji:😀'
-- 열이 없는 서버에서도 앱은 죽지 않는다 — 프로필 조회는 열 없이 다시 읽고,
-- 사진 저장만 "델타 SQL 적용 필요" 로 거절한다 (account.service.ts).
ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS avatar TEXT;
COMMENT ON COLUMN public.users.avatar IS
    '프로필 사진(data URL, ≤64KB) 또는 이모지 아바타(emoji:😀). NULL = 이름 첫 자.';

-- ── 화면 언어 (2026-10-05 사용자 요청 — i18n.md P3) ─────────────────────
-- 로그인한 사람이 고른 화면 언어. 어느 기기에서 로그인해도 같은 언어로 뜬다.
--   'ko' · 'en' · 'zh' · 'ja' (앱이 검사한다 — 언어를 더할 때 제약을 바꾸지
--   않도록 CHECK 는 두지 않는다). NULL = 아직 고른 적 없음(브라우저 언어).
-- 열이 없는 서버에서도 앱은 죽지 않는다 — 언어는 이 브라우저에만 기억된다.
ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS language TEXT;
COMMENT ON COLUMN public.users.language IS
    '화면 언어(ko·en·zh·ja). NULL = 고른 적 없음 — 브라우저 언어를 따른다.';


-- ── 연결 맵 (2026-10-14 사용자 요청 — 04-extensions/linked-maps.md) ──────
-- 큰 맵의 노드가 다른 단독맵을 가리킨다(문서 노드의 linkMapId). 정본은 문서이고,
-- 이 표는 **문서를 열지 않고** "이 맵이 몇 개의 맵에 연결돼 있나" 를 세려는 색인이다.
-- 저장(PUT /maps/:id/document) 때마다 그 맵의 행을 지우고 다시 넣는다.
-- 표가 없는 서버에서도 앱은 죽지 않는다 — 문서함에 연결 수만 안 보인다.
CREATE TABLE IF NOT EXISTS public.map_links (
    parent_map_id UUID NOT NULL REFERENCES public.maps(id) ON DELETE CASCADE,
    child_map_id  UUID NOT NULL REFERENCES public.maps(id) ON DELETE CASCADE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (parent_map_id, child_map_id)
);
CREATE INDEX IF NOT EXISTS idx_map_links_child ON public.map_links (child_map_id);
COMMENT ON TABLE public.map_links IS
    '연결 맵 — parent 맵 안의 노드가 child 맵을 가리킨다(문서의 linkMapId 에서 저장 때 만든다). 문서함의 "맵 N개에 연결됨" 집계용.';

-- ============================================================
-- 지식창고 설명문·태그·좋아요·댓글 (2026-10-26) — deltas/2026-10-26-published-social.sql 과 같다
-- ============================================================
-- 지식창고 설명문·태그·좋아요·댓글 (2026-10-26, 홈페이지 API 계약 v0.4 §4 · 단계 3).
--
--   published_maps.description      설명문 (500자까지, 없으면 NULL)
--   published_maps.tags             태그 (소문자 정규화, 10개까지 — 앱이 다듬는다)
--   published_maps.comments_enabled 게시자가 댓글을 받는가 (**기본 FALSE** — 넓어지는 쪽은 사람이 한 번 더 누른다)
--   published_map_likes             좋아요 (맵마다 회원 한 번)
--   published_map_comments          댓글 (지우기·숨기기는 표시만 — deleted_at · hidden_at)
--
-- 좋아요·댓글은 퍼블리싱 행이 아니라 **맵**에 붙는다 — 비공개로 내렸다 다시 열어도 같은 맵이다.
-- 다시 실행해도 안전하다(IF NOT EXISTS). 운영은 같은 내용을 검토된 마이그레이션 패키지로 적용한다.

ALTER TABLE public.published_maps
    ADD COLUMN IF NOT EXISTS description TEXT
        CONSTRAINT published_maps_description_len CHECK (description IS NULL OR length(description) <= 500),
    ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}'
        CONSTRAINT published_maps_tags_max CHECK (cardinality(tags) <= 10),
    ADD COLUMN IF NOT EXISTS comments_enabled BOOLEAN NOT NULL DEFAULT FALSE;

-- 태그 한 개로 찾는다 (`tag = ANY(tags)`)
CREATE INDEX IF NOT EXISTS idx_published_maps_tags ON public.published_maps USING gin (tags);

CREATE TABLE IF NOT EXISTS public.published_map_likes (
    map_id     UUID NOT NULL REFERENCES public.maps(id) ON DELETE CASCADE,
    user_id    UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (map_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_published_map_likes_user ON public.published_map_likes (user_id, created_at);

CREATE TABLE IF NOT EXISTS public.published_map_comments (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    map_id     UUID NOT NULL REFERENCES public.maps(id) ON DELETE CASCADE,
    author_id  UUID REFERENCES public.users(id) ON DELETE SET NULL,
    body       TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
    hidden_at  TIMESTAMPTZ,
    hidden_by  TEXT,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_published_map_comments_map_time ON public.published_map_comments (map_id, created_at, id);
CREATE INDEX IF NOT EXISTS idx_published_map_comments_author_time ON public.published_map_comments (author_id, created_at);

DO $acl$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['published_map_likes', 'published_map_comments'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'emm_api') THEN
      IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = to_regclass('public.' || t) AND polname = 'emm_api_trusted_backend') THEN
        EXECUTE format('CREATE POLICY emm_api_trusted_backend ON public.%I FOR ALL TO emm_api USING (true) WITH CHECK (true)', t);
      END IF;
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'emm_api') THEN
    -- 좋아요 취소는 행을 지운다(되돌릴 값이 없다). 댓글은 표시만 지운다 — 지우기 권한 없음
    GRANT SELECT, INSERT, DELETE ON public.published_map_likes TO emm_api;
    GRANT SELECT, INSERT, UPDATE ON public.published_map_comments TO emm_api;
  END IF;
END $acl$;



-- Account-private shortcuts. Never modifies public.maps or its modified time.
CREATE TABLE IF NOT EXISTS public.map_user_shortcuts (
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  map_id uuid NOT NULL REFERENCES public.maps(id) ON DELETE CASCADE,
  opened_at timestamptz,
  favorited_at timestamptz,
  PRIMARY KEY (user_id, map_id)
);
CREATE INDEX IF NOT EXISTS idx_map_shortcuts_recent ON public.map_user_shortcuts (user_id, opened_at DESC, map_id) WHERE opened_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_map_shortcuts_favorite ON public.map_user_shortcuts (user_id, favorited_at DESC, map_id) WHERE favorited_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_map_shortcuts_map ON public.map_user_shortcuts (map_id);
ALTER TABLE public.map_user_shortcuts ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'emm_api') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.map_user_shortcuts TO emm_api;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'map_user_shortcuts' AND policyname = 'backend_shortcuts') THEN
      CREATE POLICY backend_shortcuts ON public.map_user_shortcuts FOR ALL TO emm_api USING (true) WITH CHECK (true);
    END IF;
  END IF;
END $$;

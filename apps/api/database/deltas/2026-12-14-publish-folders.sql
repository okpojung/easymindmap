BEGIN;
-- 퍼블리싱 문서함 폴더 (2026-12-14). 내 문서 폴더와 같은 표를 쓰되 scope 로 나눈다.
-- 맵의 folder_id 는 그대로 — 퍼블리싱 취소 시 원래 폴더로 돌아가는 규칙(2026-09-05) 유지.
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
COMMIT;

-- 검증: 두 열이 보이면 적용된 것
SELECT table_name, column_name, data_type, column_default
  FROM information_schema.columns
 WHERE table_schema = 'public'
   AND ((table_name = 'map_folders' AND column_name = 'scope')
     OR (table_name = 'maps' AND column_name = 'publish_folder_id'))
 ORDER BY table_name;
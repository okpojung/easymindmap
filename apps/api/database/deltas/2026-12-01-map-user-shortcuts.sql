BEGIN;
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
COMMIT;

BEGIN;
-- Baro app auto sign-in for its EasyMindMap WebView. The app (a device enrolled by a verified ARS
-- call) asks for a one-time code; the EMM page redeems it on its own origin. Only a hash is stored.
CREATE TABLE IF NOT EXISTS public.qr_login_app_code (
  code_key text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  phone_tag text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS qr_login_app_code_expiry ON public.qr_login_app_code(expires_at);
ALTER TABLE public.qr_login_app_code ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.qr_login_app_code FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='emm_api') THEN
    GRANT SELECT,INSERT,UPDATE,DELETE ON public.qr_login_app_code TO emm_api;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='qr_login_app_code' AND policyname='qr_backend') THEN
      CREATE POLICY qr_backend ON public.qr_login_app_code FOR ALL TO emm_api USING (true) WITH CHECK (true);
    END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON public.qr_login_app_code FROM anon; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON public.qr_login_app_code FROM authenticated; END IF;
END $$;
COMMIT;
BEGIN;
CREATE TABLE IF NOT EXISTS public.qr_login_opt_in (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  verified_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS public.qr_login_challenge (
  desktop_key text PRIMARY KEY, scan_key text UNIQUE NOT NULL, expires_at timestamptz NOT NULL,
  phase text NOT NULL DEFAULT 'new' CHECK (phase IN ('new','dial','ars','app','approved','used')),
  ars_id text UNIQUE, phone_tag text, user_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
  mobile_key text, attempts int NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS qr_login_expiry ON public.qr_login_challenge(expires_at);
CREATE TABLE IF NOT EXISTS public.qr_login_device (
  device_key text PRIMARY KEY, phase text NOT NULL CHECK (phase IN ('pending','verified')),
  ars_id text UNIQUE, phone_tag text, platform text NOT NULL CHECK (platform IN ('ANDROID','IOS')),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS qr_login_device_expiry ON public.qr_login_device(expires_at);
CREATE TABLE IF NOT EXISTS public.qr_login_quota (bucket text PRIMARY KEY, hits int NOT NULL, expires_at timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS qr_login_quota_expiry ON public.qr_login_quota(expires_at);
DO $$ DECLARE n text; BEGIN
  FOREACH n IN ARRAY ARRAY['qr_login_opt_in','qr_login_challenge','qr_login_device','qr_login_quota'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', n);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC', n);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='emm_api') THEN
      EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.%I TO emm_api', n);
      IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=n AND policyname='qr_backend') THEN
        EXECUTE format('CREATE POLICY qr_backend ON public.%I FOR ALL TO emm_api USING (true) WITH CHECK (true)', n);
      END IF;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM anon', n);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM authenticated', n);
    END IF;
  END LOOP;
END $$;
COMMIT;

BEGIN;
-- An expected number is needed until the mobile browser starts the ARS lease.
-- Encrypted and bound to this request by the API; never placed in the scan URL.
ALTER TABLE public.qr_login_challenge ADD COLUMN IF NOT EXISTS expected_phone_box text;
COMMIT;

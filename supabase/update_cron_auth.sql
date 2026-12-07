-- Update trigger_price_hub() to pass secret via query parameter
CREATE OR REPLACE FUNCTION public.trigger_price_hub()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_supabase_url text;
  v_anon_key text;
  v_cron_secret text;
BEGIN
  SELECT decrypted_secret INTO v_supabase_url
  FROM vault.decrypted_secrets WHERE name = 'supabase_url';

  SELECT decrypted_secret INTO v_anon_key
  FROM vault.decrypted_secrets WHERE name = 'anon_key';

  SELECT decrypted_secret INTO v_cron_secret
  FROM vault.decrypted_secrets WHERE name = 'PRICE_HUB_CRON_SECRET';

  IF NULLIF(v_supabase_url, '') IS NULL OR NULLIF(v_anon_key, '') IS NULL
    OR NULLIF(v_cron_secret, '') IS NULL THEN
    RAISE EXCEPTION 'Price Hub cron requires supabase_url, anon_key, and PRICE_HUB_CRON_SECRET in Vault';
  END IF;

  PERFORM net.http_get(
    url := rtrim(v_supabase_url, '/') || '/functions/v1/price-hub',
    params := jsonb_build_object('secret', v_cron_secret),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_anon_key,
      'apikey', v_anon_key
    )
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.trigger_price_hub() FROM PUBLIC, anon, authenticated;

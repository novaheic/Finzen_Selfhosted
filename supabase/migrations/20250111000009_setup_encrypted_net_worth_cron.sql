-- Setup monthly cron job to capture encrypted net worth
-- Replaces the old capture_net_worth_month_end procedure

-- Drop the old procedure (no longer needed)
DROP PROCEDURE IF EXISTS capture_net_worth_month_end();

-- Note: The cron job must be created manually in Supabase Dashboard
-- because it requires pg_cron extension and service role key configuration
-- 
-- Instructions:
-- 1. Go to Supabase Dashboard → Database → Cron Jobs
-- 2. Click "Create a new cron job"
-- 3. Name: monthly_net_worth_capture
-- 4. Schedule: 0 2 1 * * (2am UTC on 1st of each month)
-- 5. SQL Command:
/*
SELECT
  net.http_post(
    url := 'https://supabase.example.invalid/functions/v1/capture-net-worth',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer YOUR_SERVICE_ROLE_KEY_HERE'
    ),
    body := '{}'::jsonb
  ) as request_id;
*/

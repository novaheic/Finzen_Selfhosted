-- Migration: Replace individual activity_logs with efficient aggregate tables
-- This migration removes the inefficient activity_logs table and replaces it
-- with hourly and daily aggregate tables for much better performance

-- ============================================================================
-- CLEANUP: Drop old tables and functions
-- ============================================================================

-- Drop old activity_logs table
DROP TABLE IF EXISTS activity_logs CASCADE;

-- Drop old functions
DROP FUNCTION IF EXISTS get_hourly_active_users(TIMESTAMPTZ, TIMESTAMPTZ);

-- ============================================================================
-- CREATE NEW AGGREGATE TABLES
-- ============================================================================

-- Hourly activity stats (keep last 7 days for hourly chart)
CREATE TABLE IF NOT EXISTS hourly_activity_stats (
  hour_start TIMESTAMPTZ PRIMARY KEY,
  active_user_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  active_user_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hourly_activity_hour_start
  ON hourly_activity_stats(hour_start DESC);

-- Daily activity stats (keep indefinitely for daily chart)
CREATE TABLE IF NOT EXISTS daily_activity_stats (
  date DATE PRIMARY KEY,
  active_user_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_daily_activity_date
  ON daily_activity_stats(date DESC);

-- ============================================================================
-- RLS POLICIES
-- ============================================================================

ALTER TABLE hourly_activity_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_activity_stats ENABLE ROW LEVEL SECURITY;

-- Only authenticated users can insert (for activity tracking)
CREATE POLICY "Authenticated users can insert hourly stats"
  ON hourly_activity_stats
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Authenticated users can update hourly stats"
  ON hourly_activity_stats
  FOR UPDATE
  TO authenticated
  USING (true);

-- Admins can read all stats
CREATE POLICY "Admins can read hourly stats"
  ON hourly_activity_stats
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.role = 'admin'
    )
  );

CREATE POLICY "Admins can read daily stats"
  ON daily_activity_stats
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.role = 'admin'
    )
  );

-- ============================================================================
-- CORE FUNCTIONS
-- ============================================================================

-- Function: Upsert hourly activity (called from client on each heartbeat)
CREATE OR REPLACE FUNCTION upsert_hourly_activity(user_uuid UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  current_hour TIMESTAMPTZ;
  user_ids_array JSONB;
  unique_count INTEGER;
BEGIN
  -- Get current hour (truncated)
  current_hour := date_trunc('hour', NOW());

  -- Insert or update the hourly stats
  INSERT INTO hourly_activity_stats (hour_start, active_user_ids, active_user_count, updated_at)
  VALUES (
    current_hour,
    jsonb_build_array(user_uuid::text),
    1,
    NOW()
  )
  ON CONFLICT (hour_start)
  DO UPDATE SET
    active_user_ids = CASE
      WHEN hourly_activity_stats.active_user_ids @> to_jsonb(user_uuid::text)
      THEN hourly_activity_stats.active_user_ids
      ELSE hourly_activity_stats.active_user_ids || jsonb_build_array(user_uuid::text)
    END,
    updated_at = NOW();

  -- Update count based on unique user IDs
  UPDATE hourly_activity_stats
  SET active_user_count = (
    SELECT COUNT(DISTINCT value)
    FROM jsonb_array_elements(active_user_ids)
  )
  WHERE hour_start = current_hour;
END;
$$;

-- Function: Get hourly active users for date range
CREATE OR REPLACE FUNCTION get_hourly_active_users(
  start_date TIMESTAMPTZ,
  end_date TIMESTAMPTZ
)
RETURNS TABLE (
  hour_start TIMESTAMPTZ,
  active_users BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN QUERY
  WITH hour_series AS (
    SELECT generate_series(
      date_trunc('hour', start_date),
      date_trunc('hour', end_date),
      INTERVAL '1 hour'
    ) AS hour_start
  )
  SELECT
    hs.hour_start,
    COALESCE(has.active_user_count, 0)::BIGINT AS active_users
  FROM hour_series hs
  LEFT JOIN hourly_activity_stats has ON has.hour_start = hs.hour_start
  ORDER BY hs.hour_start;
END;
$$;

-- Function: Get daily active users for a specific year
CREATE OR REPLACE FUNCTION get_daily_active_users(target_year INTEGER)
RETURNS TABLE (
  date DATE,
  active_users INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN QUERY
  WITH date_series AS (
    SELECT generate_series(
      make_date(target_year, 1, 1),
      make_date(target_year, 12, 31),
      INTERVAL '1 day'
    )::DATE AS date
  )
  SELECT
    ds.date,
    COALESCE(das.active_user_count, 0) AS active_users
  FROM date_series ds
  LEFT JOIN daily_activity_stats das ON das.date = ds.date
  ORDER BY ds.date;
END;
$$;

-- Function: Get available years with activity data
CREATE OR REPLACE FUNCTION get_activity_years()
RETURNS TABLE (year INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN QUERY
  SELECT DISTINCT EXTRACT(YEAR FROM date)::INTEGER AS year
  FROM daily_activity_stats
  ORDER BY year DESC;
END;
$$;

-- Function: Aggregate hourly data into daily stats (run once per day)
CREATE OR REPLACE FUNCTION aggregate_daily_activity()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  target_date DATE;
  unique_users JSONB;
  user_count INTEGER;
BEGIN
  -- Get yesterday's date
  target_date := CURRENT_DATE - INTERVAL '1 day';

  -- Collect all unique user IDs from yesterday's hourly data
  SELECT jsonb_agg(DISTINCT user_id)
  INTO unique_users
  FROM (
    SELECT jsonb_array_elements_text(active_user_ids) AS user_id
    FROM hourly_activity_stats
    WHERE hour_start::DATE = target_date
  ) AS user_ids;

  -- Count unique users
  user_count := COALESCE(jsonb_array_length(unique_users), 0);

  -- Insert into daily stats
  INSERT INTO daily_activity_stats (date, active_user_count)
  VALUES (target_date, user_count)
  ON CONFLICT (date)
  DO UPDATE SET active_user_count = EXCLUDED.active_user_count;
END;
$$;

-- Function: Cleanup old hourly data (keep last 7 days)
CREATE OR REPLACE FUNCTION cleanup_old_hourly_stats()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  DELETE FROM hourly_activity_stats
  WHERE hour_start < NOW() - INTERVAL '7 days';

  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

-- ============================================================================
-- GRANT PERMISSIONS
-- ============================================================================

GRANT SELECT, INSERT, UPDATE ON hourly_activity_stats TO authenticated;
GRANT SELECT ON daily_activity_stats TO authenticated;

GRANT EXECUTE ON FUNCTION upsert_hourly_activity(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION get_hourly_active_users(TIMESTAMPTZ, TIMESTAMPTZ) TO authenticated;
GRANT EXECUTE ON FUNCTION get_daily_active_users(INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION get_activity_years() TO authenticated;
GRANT EXECUTE ON FUNCTION aggregate_daily_activity() TO authenticated;
GRANT EXECUTE ON FUNCTION cleanup_old_hourly_stats() TO authenticated;

-- ============================================================================
-- NOTES
-- ============================================================================

-- To run daily aggregation and cleanup, set up a cron job in Supabase:
-- 1. Go to Database > Cron Jobs
-- 2. Create job: SELECT aggregate_daily_activity(); (run at 00:30 daily)
-- 3. Create job: SELECT cleanup_old_hourly_stats(); (run at 01:00 daily)

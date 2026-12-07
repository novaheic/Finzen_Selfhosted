-- Migration: Add retention and churn metrics tracking
-- This tracks daily snapshots of user activity patterns over time

-- ============================================================================
-- CREATE RETENTION METRICS TABLE
-- ============================================================================

CREATE TABLE IF NOT EXISTS retention_metrics (
  date DATE PRIMARY KEY,
  active_7d_count INTEGER NOT NULL DEFAULT 0,    -- Active in last 7 days
  at_risk_count INTEGER NOT NULL DEFAULT 0,      -- Inactive 7-30 days
  churned_count INTEGER NOT NULL DEFAULT 0,      -- Inactive 30+ days
  total_users INTEGER NOT NULL DEFAULT 0,        -- Total users at this date
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_retention_metrics_date
  ON retention_metrics(date DESC);

-- ============================================================================
-- RLS POLICIES
-- ============================================================================

ALTER TABLE retention_metrics ENABLE ROW LEVEL SECURITY;

-- Admins can read retention metrics
CREATE POLICY "Admins can read retention metrics"
  ON retention_metrics
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = (select auth.uid())
      AND users.role = 'admin'
    )
  );

-- ============================================================================
-- FUNCTIONS
-- ============================================================================

-- Drop existing functions to avoid overloading conflicts
DROP FUNCTION IF EXISTS get_retention_metrics(TIMESTAMPTZ, TIMESTAMPTZ);
DROP FUNCTION IF EXISTS get_retention_metrics(DATE, DATE);
DROP FUNCTION IF EXISTS calculate_retention_metrics();

-- Function: Calculate and store daily retention metrics
CREATE OR REPLACE FUNCTION calculate_retention_metrics()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_date DATE;
  active_count INTEGER;
  at_risk_count INTEGER;
  churned_count INTEGER;
  total_count INTEGER;
BEGIN
  -- Use current date
  target_date := CURRENT_DATE;

  -- Count active users (active in last 7 days)
  SELECT COUNT(*)
  INTO active_count
  FROM users
  WHERE last_active_at >= target_date - INTERVAL '7 days';

  -- Count at-risk users (inactive 7-30 days)
  SELECT COUNT(*)
  INTO at_risk_count
  FROM users
  WHERE last_active_at < target_date - INTERVAL '7 days'
    AND last_active_at >= target_date - INTERVAL '30 days';

  -- Count churned users (inactive 30+ days)
  SELECT COUNT(*)
  INTO churned_count
  FROM users
  WHERE last_active_at < target_date - INTERVAL '30 days'
    OR last_active_at IS NULL;

  -- Count total users
  SELECT COUNT(*)
  INTO total_count
  FROM users;

  -- Insert or update retention metrics
  INSERT INTO retention_metrics (
    date,
    active_7d_count,
    at_risk_count,
    churned_count,
    total_users
  )
  VALUES (
    target_date,
    active_count,
    at_risk_count,
    churned_count,
    total_count
  )
  ON CONFLICT (date)
  DO UPDATE SET
    active_7d_count = EXCLUDED.active_7d_count,
    at_risk_count = EXCLUDED.at_risk_count,
    churned_count = EXCLUDED.churned_count,
    total_users = EXCLUDED.total_users,
    created_at = NOW();
END;
$$;

-- Function: Get retention metrics for date range
CREATE OR REPLACE FUNCTION get_retention_metrics(
  start_date DATE,
  end_date DATE
)
RETURNS TABLE (
  date DATE,
  active_7d_count INTEGER,
  at_risk_count INTEGER,
  churned_count INTEGER,
  total_users INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  WITH date_series AS (
    SELECT generate_series(
      start_date,
      end_date,
      INTERVAL '1 day'
    )::DATE AS date
  )
  SELECT
    ds.date,
    COALESCE(rm.active_7d_count, 0) AS active_7d_count,
    COALESCE(rm.at_risk_count, 0) AS at_risk_count,
    COALESCE(rm.churned_count, 0) AS churned_count,
    COALESCE(rm.total_users, 0) AS total_users
  FROM date_series ds
  LEFT JOIN retention_metrics rm ON rm.date = ds.date
  ORDER BY ds.date;
END;
$$;

-- ============================================================================
-- GRANT PERMISSIONS
-- ============================================================================

GRANT SELECT ON retention_metrics TO authenticated;
GRANT EXECUTE ON FUNCTION calculate_retention_metrics() TO authenticated;
GRANT EXECUTE ON FUNCTION get_retention_metrics(DATE, DATE) TO authenticated;

-- ============================================================================
-- INITIAL DATA
-- ============================================================================

-- Calculate metrics for today (creates first data point)
SELECT calculate_retention_metrics();

-- ============================================================================
-- CRON JOB SETUP NOTES
-- ============================================================================

-- To run daily retention calculation, add a cron job in Supabase:
-- 1. Go to Database > Cron Jobs
-- 2. Create job: SELECT calculate_retention_metrics(); (run at 00:45 daily)
-- 3. This will run after the daily activity aggregation (00:30)

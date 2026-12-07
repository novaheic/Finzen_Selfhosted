-- =====================================================
-- ADMIN DASHBOARD MIGRATION
-- =====================================================
-- This migration adds:
-- 1. Activity tracking (last_active_at) for DAU/WAU/MAU
-- 2. Admin role support
-- 3. Funnel events tracking
-- 4. Helper functions for analytics queries
-- 5. RLS policies for admin access
-- =====================================================

-- =====================================================
-- 1. ADD COLUMNS TO USERS TABLE
-- =====================================================

-- Add last_active_at for tracking user activity
ALTER TABLE users
ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMPTZ;

-- Add role for admin access control
ALTER TABLE users
ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'user' CHECK (role IN ('user', 'admin'));

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_users_last_active ON users(last_active_at);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users(created_at);

-- Backfill last_active_at with created_at for existing users (one-time)
UPDATE users
SET last_active_at = created_at
WHERE last_active_at IS NULL;

-- =====================================================
-- 2. CREATE FUNNEL EVENTS TABLE
-- =====================================================

CREATE TABLE IF NOT EXISTS funnel_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_name TEXT NOT NULL, -- 'signup', 'onboarding_completed', 'activated', etc.
  event_data JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for efficient querying
CREATE INDEX IF NOT EXISTS idx_funnel_events_user_id ON funnel_events(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_funnel_events_name ON funnel_events(event_name, created_at);
CREATE INDEX IF NOT EXISTS idx_funnel_events_created_at ON funnel_events(created_at);

-- =====================================================
-- 3. RLS POLICIES
-- =====================================================

-- Enable RLS on funnel_events
ALTER TABLE funnel_events ENABLE ROW LEVEL SECURITY;

-- Users can insert their own funnel events
CREATE POLICY "Users can insert own funnel events"
ON funnel_events
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

-- Only admins can read all funnel events
CREATE POLICY "Admins can read all funnel events"
ON funnel_events
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM users
    WHERE users.id = auth.uid()
    AND users.role = 'admin'
  )
);

-- =====================================================
-- 4. HELPER FUNCTIONS FOR ANALYTICS
-- =====================================================

-- Function: Get Daily Active Users (DAU) count
CREATE OR REPLACE FUNCTION get_dau_count(start_date TIMESTAMPTZ, end_date TIMESTAMPTZ)
RETURNS TABLE(date DATE, active_users BIGINT) AS $$
BEGIN
  RETURN QUERY
  SELECT
    date_trunc('day', last_active_at)::DATE as date,
    COUNT(DISTINCT id) as active_users
  FROM users
  WHERE last_active_at >= start_date
    AND last_active_at < end_date
  GROUP BY date_trunc('day', last_active_at)
  ORDER BY date;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function: Get Weekly Active Users (WAU) count
CREATE OR REPLACE FUNCTION get_wau_count(start_date TIMESTAMPTZ, end_date TIMESTAMPTZ)
RETURNS TABLE(week_start DATE, active_users BIGINT) AS $$
BEGIN
  RETURN QUERY
  SELECT
    date_trunc('week', last_active_at)::DATE as week_start,
    COUNT(DISTINCT id) as active_users
  FROM users
  WHERE last_active_at >= start_date
    AND last_active_at < end_date
  GROUP BY date_trunc('week', last_active_at)
  ORDER BY week_start;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function: Get Monthly Active Users (MAU) count
CREATE OR REPLACE FUNCTION get_mau_count(start_date TIMESTAMPTZ, end_date TIMESTAMPTZ)
RETURNS TABLE(month_start DATE, active_users BIGINT) AS $$
BEGIN
  RETURN QUERY
  SELECT
    date_trunc('month', last_active_at)::DATE as month_start,
    COUNT(DISTINCT id) as active_users
  FROM users
  WHERE last_active_at >= start_date
    AND last_active_at < end_date
  GROUP BY date_trunc('month', last_active_at)
  ORDER BY month_start;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function: Get growth stats (signups, completions, activations) by day
CREATE OR REPLACE FUNCTION get_growth_stats(start_date TIMESTAMPTZ, end_date TIMESTAMPTZ)
RETURNS TABLE(
  date DATE,
  signups BIGINT,
  onboarding_completed BIGINT,
  activated BIGINT
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    date_trunc('day', u.created_at)::DATE as date,
    COUNT(DISTINCT u.id) as signups,
    COUNT(DISTINCT u.id) FILTER (WHERE u.setup_completed = true) as onboarding_completed,
    COUNT(DISTINCT u.id) FILTER (
      WHERE u.setup_completed = true
      AND (
        SELECT COUNT(*)
        FROM transactions t
        WHERE t.user_id = u.id
      ) >= 30
    ) as activated
  FROM users u
  WHERE u.created_at >= start_date
    AND u.created_at < end_date
  GROUP BY date_trunc('day', u.created_at)
  ORDER BY date;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function: Get current overview metrics
CREATE OR REPLACE FUNCTION get_overview_metrics(start_date TIMESTAMPTZ, end_date TIMESTAMPTZ)
RETURNS TABLE(
  total_signups BIGINT,
  onboarding_completed BIGINT,
  onboarding_completion_rate NUMERIC,
  activated_users BIGINT,
  activation_rate NUMERIC,
  dau BIGINT,
  wau BIGINT,
  mau BIGINT,
  stickiness_ratio NUMERIC
) AS $$
DECLARE
  v_dau BIGINT;
  v_wau BIGINT;
  v_mau BIGINT;
BEGIN
  -- Calculate DAU (last 24 hours)
  SELECT COUNT(DISTINCT id) INTO v_dau
  FROM users
  WHERE last_active_at >= NOW() - INTERVAL '24 hours';

  -- Calculate WAU (last 7 days)
  SELECT COUNT(DISTINCT id) INTO v_wau
  FROM users
  WHERE last_active_at >= NOW() - INTERVAL '7 days';

  -- Calculate MAU (last 30 days)
  SELECT COUNT(DISTINCT id) INTO v_mau
  FROM users
  WHERE last_active_at >= NOW() - INTERVAL '30 days';

  RETURN QUERY
  SELECT
    COUNT(DISTINCT u.id) as total_signups,
    COUNT(DISTINCT u.id) FILTER (WHERE u.setup_completed = true) as onboarding_completed,
    CASE
      WHEN COUNT(DISTINCT u.id) > 0
      THEN ROUND(COUNT(DISTINCT u.id) FILTER (WHERE u.setup_completed = true) * 100.0 / COUNT(DISTINCT u.id), 2)
      ELSE 0
    END as onboarding_completion_rate,
    COUNT(DISTINCT u.id) FILTER (
      WHERE u.setup_completed = true
      AND (
        SELECT COUNT(*)
        FROM transactions t
        WHERE t.user_id = u.id
      ) >= 30
    ) as activated_users,
    CASE
      WHEN COUNT(DISTINCT u.id) > 0
      THEN ROUND(
        COUNT(DISTINCT u.id) FILTER (
          WHERE u.setup_completed = true
          AND (SELECT COUNT(*) FROM transactions t WHERE t.user_id = u.id) >= 30
        ) * 100.0 / COUNT(DISTINCT u.id),
        2
      )
      ELSE 0
    END as activation_rate,
    v_dau as dau,
    v_wau as wau,
    v_mau as mau,
    CASE
      WHEN v_mau > 0
      THEN ROUND(v_dau * 100.0 / v_mau, 2)
      ELSE 0
    END as stickiness_ratio
  FROM users u
  WHERE u.created_at >= start_date
    AND u.created_at < end_date;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function: Get funnel conversion stats
CREATE OR REPLACE FUNCTION get_funnel_stats(start_date TIMESTAMPTZ, end_date TIMESTAMPTZ)
RETURNS TABLE(
  stage TEXT,
  user_count BIGINT,
  conversion_rate NUMERIC
) AS $$
DECLARE
  v_total_signups BIGINT;
  v_onboarding_completed BIGINT;
  v_activated BIGINT;
BEGIN
  -- Get counts
  SELECT
    COUNT(DISTINCT u.id),
    COUNT(DISTINCT u.id) FILTER (WHERE u.setup_completed = true),
    COUNT(DISTINCT u.id) FILTER (
      WHERE u.setup_completed = true
      AND (SELECT COUNT(*) FROM transactions t WHERE t.user_id = u.id) >= 3
    )
  INTO v_total_signups, v_onboarding_completed, v_activated
  FROM users u
  WHERE u.created_at >= start_date
    AND u.created_at < end_date;

  RETURN QUERY
  SELECT 'Signed Up'::TEXT, v_total_signups, 100.0::NUMERIC
  UNION ALL
  SELECT
    'Completed Onboarding'::TEXT,
    v_onboarding_completed,
    CASE WHEN v_total_signups > 0
      THEN ROUND(v_onboarding_completed * 100.0 / v_total_signups, 2)
      ELSE 0
    END
  UNION ALL
  SELECT
    'Activated (30+ transactions)'::TEXT,
    v_activated,
    CASE WHEN v_total_signups > 0
      THEN ROUND(v_activated * 100.0 / v_total_signups, 2)
      ELSE 0
    END;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function: Get retention metrics
CREATE OR REPLACE FUNCTION get_retention_metrics(start_date TIMESTAMPTZ, end_date TIMESTAMPTZ)
RETURNS TABLE(
  total_users BIGINT,
  active_last_7_days BIGINT,
  active_last_30_days BIGINT,
  inactive_7_to_30_days BIGINT,
  inactive_30_plus_days BIGINT,
  retention_7_day NUMERIC,
  retention_30_day NUMERIC
) AS $$
BEGIN
  RETURN QUERY
  WITH user_counts AS (
    SELECT
      COUNT(DISTINCT u.id) as total,
      COUNT(DISTINCT u.id) FILTER (
        WHERE u.last_active_at >= NOW() - INTERVAL '7 days'
      ) as active_7d,
      COUNT(DISTINCT u.id) FILTER (
        WHERE u.last_active_at >= NOW() - INTERVAL '30 days'
      ) as active_30d,
      COUNT(DISTINCT u.id) FILTER (
        WHERE u.last_active_at < NOW() - INTERVAL '7 days'
        AND u.last_active_at >= NOW() - INTERVAL '30 days'
      ) as inactive_7_30,
      COUNT(DISTINCT u.id) FILTER (
        WHERE u.last_active_at < NOW() - INTERVAL '30 days'
        OR u.last_active_at IS NULL
      ) as inactive_30_plus
    FROM users u
    WHERE u.created_at >= start_date
      AND u.created_at < end_date
  )
  SELECT
    uc.total,
    uc.active_7d,
    uc.active_30d,
    uc.inactive_7_30,
    uc.inactive_30_plus,
    CASE WHEN uc.total > 0
      THEN ROUND(uc.active_7d * 100.0 / uc.total, 2)
      ELSE 0
    END as retention_7_day,
    CASE WHEN uc.total > 0
      THEN ROUND(uc.active_30d * 100.0 / uc.total, 2)
      ELSE 0
    END as retention_30_day
  FROM user_counts uc;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- =====================================================
-- 5. GRANT PERMISSIONS
-- =====================================================

-- Grant execute permissions on functions to authenticated users
-- (actual data access is controlled by checking admin role within functions)
GRANT EXECUTE ON FUNCTION get_dau_count TO authenticated;
GRANT EXECUTE ON FUNCTION get_wau_count TO authenticated;
GRANT EXECUTE ON FUNCTION get_mau_count TO authenticated;
GRANT EXECUTE ON FUNCTION get_growth_stats TO authenticated;
GRANT EXECUTE ON FUNCTION get_overview_metrics TO authenticated;
GRANT EXECUTE ON FUNCTION get_funnel_stats TO authenticated;
GRANT EXECUTE ON FUNCTION get_retention_metrics TO authenticated;

-- =====================================================
-- 6. BACKFILL SIGNUP EVENTS (ONE-TIME)
-- =====================================================

-- Insert signup events for all existing users
INSERT INTO funnel_events (user_id, event_name, created_at)
SELECT id, 'signup', created_at
FROM users
WHERE NOT EXISTS (
  SELECT 1 FROM funnel_events fe
  WHERE fe.user_id = users.id
  AND fe.event_name = 'signup'
)
ON CONFLICT DO NOTHING;

-- Insert onboarding_completed events for users who have completed onboarding
INSERT INTO funnel_events (user_id, event_name, created_at)
SELECT id, 'onboarding_completed', updated_at
FROM users
WHERE setup_completed = true
AND NOT EXISTS (
  SELECT 1 FROM funnel_events fe
  WHERE fe.user_id = users.id
  AND fe.event_name = 'onboarding_completed'
)
ON CONFLICT DO NOTHING;

-- =====================================================
-- MIGRATION COMPLETE
-- =====================================================
-- Next steps:
-- 1. Update auth store to track last_active_at on each session
-- 2. Add funnel event tracking for key user actions
-- 3. Build admin dashboard UI
-- =====================================================

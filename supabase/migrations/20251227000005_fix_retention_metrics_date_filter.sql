-- ============================================================================
-- Fix retention metrics to show ALL users, not filtered by created_at
-- ============================================================================

-- The retention metrics card should show current retention status of ALL users,
-- not filtered by when they signed up. The date parameters are ignored.
CREATE OR REPLACE FUNCTION get_retention_metrics(
  start_date TIMESTAMPTZ,
  end_date TIMESTAMPTZ
)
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
    -- REMOVED: WHERE u.created_at >= start_date AND u.created_at < end_date
    -- Retention metrics should show ALL users regardless of signup date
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
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public;

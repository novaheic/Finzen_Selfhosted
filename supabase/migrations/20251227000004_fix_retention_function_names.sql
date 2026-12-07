-- ============================================================================
-- Fix retention function naming conflict
-- Rename chart function and restore original metrics function
-- ============================================================================

-- Drop the conflicting DATE-based function
DROP FUNCTION IF EXISTS get_retention_metrics(DATE, DATE);

-- Rename the chart function to be more specific
CREATE OR REPLACE FUNCTION get_retention_chart_data(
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

-- Restore original retention metrics function for the summary card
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
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public;

-- Grant permissions
GRANT EXECUTE ON FUNCTION get_retention_chart_data TO authenticated;
GRANT EXECUTE ON FUNCTION get_retention_metrics TO authenticated;

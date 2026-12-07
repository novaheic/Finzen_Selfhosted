-- Migration: Add real-time today's data to daily activity view
-- This fixes the issue where today's data doesn't show in the daily view
-- because it hasn't been aggregated yet (aggregation runs at 00:30 for yesterday)

CREATE OR REPLACE FUNCTION get_daily_active_users(target_year INTEGER)
RETURNS TABLE (
  date DATE,
  active_users INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  WITH date_series AS (
    SELECT generate_series(
      make_date(target_year, 1, 1),
      make_date(target_year, 12, 31),
      INTERVAL '1 day'
    )::DATE AS date
  ),
  -- Get today's real-time count from hourly stats
  today_activity AS (
    SELECT
      CURRENT_DATE as date,
      COUNT(DISTINCT user_id)::INTEGER as active_users
    FROM (
      SELECT jsonb_array_elements_text(active_user_ids) as user_id
      FROM hourly_activity_stats
      WHERE hour_start::DATE = CURRENT_DATE
    ) AS unnested_users
  )
  SELECT
    ds.date,
    COALESCE(
      -- Use today's real-time data if it's today
      CASE WHEN ds.date = CURRENT_DATE THEN ta.active_users END,
      -- Otherwise use aggregated historical data
      das.active_user_count,
      0
    ) AS active_users
  FROM date_series ds
  LEFT JOIN daily_activity_stats das ON das.date = ds.date
  LEFT JOIN today_activity ta ON ta.date = ds.date
  ORDER BY ds.date;
END;
$$;

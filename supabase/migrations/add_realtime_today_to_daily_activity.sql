-- Migration: Add real-time today's data to daily activity function
-- Modifies get_daily_active_users to calculate today's count from hourly stats

DROP FUNCTION IF EXISTS get_daily_active_users(INTEGER);

CREATE OR REPLACE FUNCTION get_daily_active_users(target_year INTEGER)
RETURNS TABLE (
  date DATE,
  active_users INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  today_date DATE := CURRENT_DATE;
  today_count INTEGER;
  unique_users JSONB;
BEGIN
  -- Calculate today's count from hourly_activity_stats (real-time)
  IF EXTRACT(YEAR FROM today_date) = target_year THEN
    SELECT jsonb_agg(DISTINCT user_id)
    INTO unique_users
    FROM (
      SELECT jsonb_array_elements_text(active_user_ids) AS user_id
      FROM hourly_activity_stats
      WHERE hour_start::DATE = today_date
    ) AS user_ids;

    today_count := COALESCE(jsonb_array_length(unique_users), 0);
  END IF;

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
    CASE
      -- Today: use real-time count from hourly stats
      WHEN ds.date = today_date THEN today_count
      -- Historical: use daily_activity_stats
      ELSE COALESCE(das.active_user_count, 0)
    END AS active_users
  FROM date_series ds
  LEFT JOIN daily_activity_stats das ON das.date = ds.date
  ORDER BY ds.date;
END;
$$;

GRANT EXECUTE ON FUNCTION get_daily_active_users(INTEGER) TO authenticated;

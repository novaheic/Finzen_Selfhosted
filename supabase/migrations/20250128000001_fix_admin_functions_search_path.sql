-- Migration: Fix search_path security warnings for admin dashboard functions
-- Sets search_path to empty string and fully qualifies all references
-- This fixes the security warnings for:
-- - get_growth_stats
-- - get_overview_metrics
-- - get_funnel_stats

-- Function: Get growth stats (signups, completions, activations) by day
CREATE OR REPLACE FUNCTION public.get_growth_stats(start_date TIMESTAMPTZ, end_date TIMESTAMPTZ)
RETURNS TABLE(
  date DATE,
  signups BIGINT,
  onboarding_completed BIGINT,
  activated BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN QUERY
  SELECT
    pg_catalog.date_trunc('day', u.created_at)::DATE as date,
    pg_catalog.count(DISTINCT u.id) as signups,
    pg_catalog.count(DISTINCT u.id) FILTER (WHERE u.setup_completed = true) as onboarding_completed,
    pg_catalog.count(DISTINCT u.id) FILTER (
      WHERE u.setup_completed = true
      AND (
        SELECT pg_catalog.count(*)
        FROM public.transactions t
        WHERE t.user_id = u.id
      ) >= 30
    ) as activated
  FROM public.users u
  WHERE u.created_at >= start_date
    AND u.created_at < end_date
  GROUP BY pg_catalog.date_trunc('day', u.created_at)
  ORDER BY date;
END;
$$;

-- Function: Get current overview metrics
CREATE OR REPLACE FUNCTION public.get_overview_metrics(start_date TIMESTAMPTZ, end_date TIMESTAMPTZ)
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
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_dau BIGINT;
  v_wau BIGINT;
  v_mau BIGINT;
BEGIN
  -- Calculate DAU (last 24 hours)
  SELECT pg_catalog.count(DISTINCT id) INTO v_dau
  FROM public.users
  WHERE last_active_at >= pg_catalog.now() - INTERVAL '24 hours';

  -- Calculate WAU (last 7 days)
  SELECT pg_catalog.count(DISTINCT id) INTO v_wau
  FROM public.users
  WHERE last_active_at >= pg_catalog.now() - INTERVAL '7 days';

  -- Calculate MAU (last 30 days)
  SELECT pg_catalog.count(DISTINCT id) INTO v_mau
  FROM public.users
  WHERE last_active_at >= pg_catalog.now() - INTERVAL '30 days';

  RETURN QUERY
  SELECT
    pg_catalog.count(DISTINCT u.id) as total_signups,
    pg_catalog.count(DISTINCT u.id) FILTER (WHERE u.setup_completed = true) as onboarding_completed,
    CASE
      WHEN pg_catalog.count(DISTINCT u.id) > 0
      THEN pg_catalog.round(pg_catalog.count(DISTINCT u.id) FILTER (WHERE u.setup_completed = true) * 100.0 / pg_catalog.count(DISTINCT u.id), 2)
      ELSE 0
    END as onboarding_completion_rate,
    pg_catalog.count(DISTINCT u.id) FILTER (
      WHERE u.setup_completed = true
      AND (
        SELECT pg_catalog.count(*)
        FROM public.transactions t
        WHERE t.user_id = u.id
      ) >= 30
    ) as activated_users,
    CASE
      WHEN pg_catalog.count(DISTINCT u.id) > 0
      THEN pg_catalog.round(
        pg_catalog.count(DISTINCT u.id) FILTER (
          WHERE u.setup_completed = true
          AND (SELECT pg_catalog.count(*) FROM public.transactions t WHERE t.user_id = u.id) >= 30
        ) * 100.0 / pg_catalog.count(DISTINCT u.id),
        2
      )
      ELSE 0
    END as activation_rate,
    v_dau as dau,
    v_wau as wau,
    v_mau as mau,
    CASE
      WHEN v_mau > 0
      THEN pg_catalog.round(v_dau * 100.0 / v_mau, 2)
      ELSE 0
    END as stickiness_ratio
  FROM public.users u
  WHERE u.created_at >= start_date
    AND u.created_at < end_date;
END;
$$;

-- Function: Get funnel conversion stats
CREATE OR REPLACE FUNCTION public.get_funnel_stats(start_date TIMESTAMPTZ, end_date TIMESTAMPTZ)
RETURNS TABLE(
  stage TEXT,
  user_count BIGINT,
  conversion_rate NUMERIC
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_total_signups BIGINT;
  v_onboarding_completed BIGINT;
  v_activated BIGINT;
BEGIN
  -- Get counts
  SELECT
    pg_catalog.count(DISTINCT u.id),
    pg_catalog.count(DISTINCT u.id) FILTER (WHERE u.setup_completed = true),
    pg_catalog.count(DISTINCT u.id) FILTER (
      WHERE u.setup_completed = true
      AND (SELECT pg_catalog.count(*) FROM public.transactions t WHERE t.user_id = u.id) >= 3
    )
  INTO v_total_signups, v_onboarding_completed, v_activated
  FROM public.users u
  WHERE u.created_at >= start_date
    AND u.created_at < end_date;

  RETURN QUERY
  SELECT 'Signed Up'::TEXT, v_total_signups, 100.0::NUMERIC
  UNION ALL
  SELECT
    'Completed Onboarding'::TEXT,
    v_onboarding_completed,
    CASE WHEN v_total_signups > 0
      THEN pg_catalog.round(v_onboarding_completed * 100.0 / v_total_signups, 2)
      ELSE 0
    END
  UNION ALL
  SELECT
    'Activated (30+ transactions)'::TEXT,
    v_activated,
    CASE WHEN v_total_signups > 0
      THEN pg_catalog.round(v_activated * 100.0 / v_total_signups, 2)
      ELSE 0
    END;
END;
$$;


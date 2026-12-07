-- Migration: Fix database functions that reference dropped payee column
-- Replace plaintext payee checks with structural checks

-- ============================================
-- Fix get_monthly_cashflow_summary
-- ============================================
-- NOTE: This function now returns client-side aggregation responsibility
-- since amounts are encrypted. Function signature kept for compatibility
-- but now just returns row counts or basic stats.
CREATE OR REPLACE FUNCTION public.get_monthly_cashflow_summary(user_uuid uuid)
RETURNS TABLE(month date, total_in numeric, total_out numeric)
LANGUAGE plpgsql
AS $$
BEGIN
  -- NOTE: With encrypted amounts, this function can no longer aggregate server-side
  -- Client must decrypt and aggregate. This stub maintains compatibility.
  RETURN QUERY
  SELECT 
    DATE_TRUNC('month', date)::DATE as month,
    0::numeric as total_in,
    0::numeric as total_out
  FROM transactions
  WHERE user_id = user_uuid
    -- Exclude starting balance transactions by structure:
    -- Starting balance = inflow with from_account NULL or from = to
    AND NOT (transaction_type = 'inflow' AND (from_account_id IS NULL OR from_account_id = to_account_id))
  GROUP BY DATE_TRUNC('month', date)
  ORDER BY month;
END;
$$;

-- ============================================
-- Fix update_user_transaction_stats
-- ============================================
CREATE OR REPLACE FUNCTION public.update_user_transaction_stats()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_user_id UUID;
  v_date DATE;
  v_day_key TEXT;
  v_month_key TEXT;
  v_day_count INT;
  v_month_count INT;
  v_total INT;
BEGIN
  -- Get user_id from transaction
  v_user_id := COALESCE(NEW.user_id, OLD.user_id);

  IF v_user_id IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  -- Ensure user_stats record exists
  INSERT INTO public.user_stats (user_id)
  VALUES (v_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  -- Recalculate total transactions (exclude starting balance by structure)
  SELECT COUNT(*)
  INTO v_total
  FROM public.transactions
  WHERE user_id = v_user_id
    -- Exclude starting balance: inflow with from_account NULL or from = to
    AND NOT (transaction_type = 'inflow' AND (from_account_id IS NULL OR from_account_id = to_account_id));

  -- Get date from NEW or OLD record
  v_date := COALESCE(NEW.date, OLD.date);
  v_day_key := TO_CHAR(v_date, 'YYYY-MM-DD');
  v_month_key := TO_CHAR(v_date, 'YYYY-MM');

  -- Count transactions for this day
  SELECT COUNT(*)
  INTO v_day_count
  FROM public.transactions
  WHERE user_id = v_user_id
    AND TO_CHAR(date, 'YYYY-MM-DD') = v_day_key
    AND NOT (transaction_type = 'inflow' AND (from_account_id IS NULL OR from_account_id = to_account_id));

  -- Count transactions for this month
  SELECT COUNT(*)
  INTO v_month_count
  FROM public.transactions
  WHERE user_id = v_user_id
    AND TO_CHAR(date, 'YYYY-MM') = v_month_key
    AND NOT (transaction_type = 'inflow' AND (from_account_id IS NULL OR from_account_id = to_account_id));

  -- Update user_stats
  UPDATE public.user_stats
  SET
    total_transactions = v_total,
    max_transactions_per_day = GREATEST(COALESCE(max_transactions_per_day, 0), v_day_count),
    max_transactions_per_day_date = CASE
      WHEN v_day_count > COALESCE(max_transactions_per_day, 0) THEN v_date
      ELSE max_transactions_per_day_date
    END,
    max_transactions_per_month = GREATEST(COALESCE(max_transactions_per_month, 0), v_month_count),
    max_transactions_per_month_key = CASE
      WHEN v_month_count > COALESCE(max_transactions_per_month, 0) THEN v_month_key
      ELSE max_transactions_per_month_key
    END,
    updated_at = NOW()
  WHERE user_id = v_user_id;

  RETURN COALESCE(NEW, OLD);
END;
$$;

-- ============================================
-- Fix backfill_user_stats
-- ============================================
CREATE OR REPLACE FUNCTION public.backfill_user_stats(p_user_id uuid DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_user RECORD;
BEGIN
  -- Loop through all users or specific user
  FOR v_user IN
    SELECT DISTINCT id FROM auth.users
    WHERE (p_user_id IS NULL OR id = p_user_id)
  LOOP
    -- Create user_stats record if not exists
    INSERT INTO public.user_stats (user_id)
    VALUES (v_user.id)
    ON CONFLICT (user_id) DO NOTHING;

    -- Backfill transaction stats
    WITH tx_stats AS (
      SELECT
        COUNT(*) as total,
        MAX(day_count) as max_day,
        MAX(month_count) as max_month
      FROM (
        SELECT
          TO_CHAR(date, 'YYYY-MM-DD') as day_key,
          TO_CHAR(date, 'YYYY-MM') as month_key,
          COUNT(*) OVER (PARTITION BY TO_CHAR(date, 'YYYY-MM-DD')) as day_count,
          COUNT(*) OVER (PARTITION BY TO_CHAR(date, 'YYYY-MM')) as month_count
        FROM public.transactions
        WHERE user_id = v_user.id
          -- Exclude starting balance: inflow with from_account NULL or from = to
          AND NOT (transaction_type = 'inflow' AND (from_account_id IS NULL OR from_account_id = to_account_id))
      ) sub
    )
    UPDATE public.user_stats
    SET
      total_transactions = (SELECT total FROM tx_stats),
      max_transactions_per_day = (SELECT max_day FROM tx_stats),
      max_transactions_per_month = (SELECT max_month FROM tx_stats)
    WHERE user_id = v_user.id;

    -- Backfill investment tracking
    WITH first_inv AS (
      SELECT MIN(a.created_at::DATE) as first_date
      FROM public.accounts a
      JOIN public.account_types at ON a.account_type_id = at.id
      WHERE a.user_id = v_user.id
        AND at.category IN ('stocks', 'crypto', 'commodities', 'forex')
    )
    UPDATE public.user_stats
    SET
      first_investment_date = (SELECT first_date FROM first_inv),
      days_with_investments = CASE
        WHEN (SELECT first_date FROM first_inv) IS NOT NULL
        THEN (CURRENT_DATE - (SELECT first_date FROM first_inv))
        ELSE 0
      END
    WHERE user_id = v_user.id;

    -- Backfill max net worth growth
    WITH monthly_data AS (
      SELECT
        month,
        net_worth,
        LAG(net_worth) OVER (ORDER BY month) as prev_net_worth
      FROM public.net_worth_history
      WHERE user_id = v_user.id
    ),
    max_growth AS (
      SELECT
        month,
        (net_worth - prev_net_worth) as growth
      FROM monthly_data
      WHERE prev_net_worth IS NOT NULL
      ORDER BY (net_worth - prev_net_worth) DESC
      LIMIT 1
    )
    UPDATE public.user_stats
    SET
      max_monthly_net_worth_growth = (SELECT growth FROM max_growth),
      max_monthly_net_worth_growth_month = (SELECT month FROM max_growth)
    WHERE user_id = v_user.id
      AND (SELECT growth FROM max_growth) IS NOT NULL;

  END LOOP;
END;
$$;

-- ============================================
-- NOTES
-- ============================================
-- These functions now identify starting balance transactions by structure:
-- - transaction_type = 'inflow'
-- - from_account_id IS NULL (on-budget/off-budget starting balance)
-- - OR from_account_id = to_account_id (investment account starting balance after normalization)
--
-- This approach works without accessing the dropped payee column
-- and maintains backward compatibility with encrypted-only columns

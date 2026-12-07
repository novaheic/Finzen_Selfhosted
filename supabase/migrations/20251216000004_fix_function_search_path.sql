-- Migration: Fix function search_path security warnings
-- Sets search_path to empty string and fully qualifies all references

-- Fix update_user_transaction_stats function
CREATE OR REPLACE FUNCTION public.update_user_transaction_stats()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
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
  v_user_id := pg_catalog.coalesce(NEW.user_id, OLD.user_id);

  IF v_user_id IS NULL THEN
    RETURN pg_catalog.coalesce(NEW, OLD);
  END IF;

  -- Ensure user_stats record exists
  INSERT INTO public.user_stats (user_id)
  VALUES (v_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  -- Recalculate total transactions (exclude starting balance)
  SELECT pg_catalog.count(*)
  INTO v_total
  FROM public.transactions
  WHERE user_id = v_user_id
    AND pg_catalog.lower(pg_catalog.coalesce(payee, '')) != 'starting balance';

  -- Get date from NEW or OLD record
  v_date := pg_catalog.coalesce(NEW.date, OLD.date);
  v_day_key := pg_catalog.to_char(v_date, 'YYYY-MM-DD');
  v_month_key := pg_catalog.to_char(v_date, 'YYYY-MM');

  -- Count transactions for this day
  SELECT pg_catalog.count(*)
  INTO v_day_count
  FROM public.transactions
  WHERE user_id = v_user_id
    AND pg_catalog.to_char(date, 'YYYY-MM-DD') = v_day_key
    AND pg_catalog.lower(pg_catalog.coalesce(payee, '')) != 'starting balance';

  -- Count transactions for this month
  SELECT pg_catalog.count(*)
  INTO v_month_count
  FROM public.transactions
  WHERE user_id = v_user_id
    AND pg_catalog.to_char(date, 'YYYY-MM') = v_month_key
    AND pg_catalog.lower(pg_catalog.coalesce(payee, '')) != 'starting balance';

  -- Update user_stats
  UPDATE public.user_stats
  SET
    total_transactions = v_total,
    max_transactions_per_day = pg_catalog.greatest(pg_catalog.coalesce(max_transactions_per_day, 0), v_day_count),
    max_transactions_per_day_date = CASE
      WHEN v_day_count > pg_catalog.coalesce(max_transactions_per_day, 0) THEN v_date
      ELSE max_transactions_per_day_date
    END,
    max_transactions_per_month = pg_catalog.greatest(pg_catalog.coalesce(max_transactions_per_month, 0), v_month_count),
    max_transactions_per_month_key = CASE
      WHEN v_month_count > pg_catalog.coalesce(max_transactions_per_month, 0) THEN v_month_key
      ELSE max_transactions_per_month_key
    END,
    updated_at = pg_catalog.now()
  WHERE user_id = v_user_id;

  RETURN pg_catalog.coalesce(NEW, OLD);
END;
$$;

-- Fix update_first_investment_date function
CREATE OR REPLACE FUNCTION public.update_first_investment_date()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_category TEXT;
  v_first_date DATE;
BEGIN
  -- Get account category
  SELECT at.category INTO v_category
  FROM public.account_types at
  WHERE at.id = NEW.account_type_id;

  -- Check if this is an investment account
  IF v_category IN ('stocks', 'crypto', 'commodities', 'forex') THEN
    -- Ensure user_stats exists
    INSERT INTO public.user_stats (user_id)
    VALUES (NEW.user_id)
    ON CONFLICT (user_id) DO NOTHING;

    -- Get earliest investment account creation date
    SELECT pg_catalog.min(a.created_at::DATE) INTO v_first_date
    FROM public.accounts a
    JOIN public.account_types at ON a.account_type_id = at.id
    WHERE a.user_id = NEW.user_id
      AND at.category IN ('stocks', 'crypto', 'commodities', 'forex');

    -- Update user_stats
    UPDATE public.user_stats
    SET
      first_investment_date = v_first_date,
      days_with_investments = CASE
        WHEN v_first_date IS NOT NULL
        THEN (pg_catalog.current_date - v_first_date)
        ELSE 0
      END,
      updated_at = pg_catalog.now()
    WHERE user_id = NEW.user_id;
  END IF;

  RETURN NEW;
END;
$$;

-- Fix update_max_net_worth_growth function
CREATE OR REPLACE FUNCTION public.update_max_net_worth_growth()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_max_growth DECIMAL;
  v_max_month TEXT;
BEGIN
  -- Calculate max month-over-month growth using net_worth_history table
  WITH monthly_data AS (
    SELECT
      user_id,
      month,
      net_worth,
      pg_catalog.lag(net_worth) OVER (PARTITION BY user_id ORDER BY month) as prev_net_worth
    FROM public.net_worth_history
    WHERE user_id = NEW.user_id
  ),
  growth_calc AS (
    SELECT
      month,
      (net_worth - prev_net_worth) as growth
    FROM monthly_data
    WHERE prev_net_worth IS NOT NULL
  )
  SELECT month, growth
  INTO v_max_month, v_max_growth
  FROM growth_calc
  WHERE growth IS NOT NULL
  ORDER BY growth DESC
  LIMIT 1;

  -- Update user_stats
  IF v_max_growth IS NOT NULL THEN
    INSERT INTO public.user_stats (user_id, max_monthly_net_worth_growth, max_monthly_net_worth_growth_month)
    VALUES (NEW.user_id, v_max_growth, v_max_month)
    ON CONFLICT (user_id) DO UPDATE
    SET
      max_monthly_net_worth_growth = pg_catalog.greatest(
        pg_catalog.coalesce(user_stats.max_monthly_net_worth_growth, 0),
        EXCLUDED.max_monthly_net_worth_growth
      ),
      max_monthly_net_worth_growth_month = CASE
        WHEN EXCLUDED.max_monthly_net_worth_growth > pg_catalog.coalesce(user_stats.max_monthly_net_worth_growth, 0)
        THEN EXCLUDED.max_monthly_net_worth_growth_month
        ELSE user_stats.max_monthly_net_worth_growth_month
      END,
      updated_at = pg_catalog.now();
  END IF;

  RETURN NEW;
END;
$$;

-- Fix backfill_user_stats function
CREATE OR REPLACE FUNCTION public.backfill_user_stats(p_user_id UUID DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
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
        pg_catalog.count(*) as total,
        pg_catalog.max(day_count) as max_day,
        pg_catalog.max(month_count) as max_month
      FROM (
        SELECT
          pg_catalog.to_char(date, 'YYYY-MM-DD') as day_key,
          pg_catalog.to_char(date, 'YYYY-MM') as month_key,
          pg_catalog.count(*) OVER (PARTITION BY pg_catalog.to_char(date, 'YYYY-MM-DD')) as day_count,
          pg_catalog.count(*) OVER (PARTITION BY pg_catalog.to_char(date, 'YYYY-MM')) as month_count
        FROM public.transactions
        WHERE user_id = v_user.id
          AND pg_catalog.lower(pg_catalog.coalesce(payee, '')) != 'starting balance'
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
      SELECT pg_catalog.min(a.created_at::DATE) as first_date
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
        THEN (pg_catalog.current_date - (SELECT first_date FROM first_inv))
        ELSE 0
      END
    WHERE user_id = v_user.id;

    -- Backfill max net worth growth
    WITH monthly_data AS (
      SELECT
        month,
        net_worth,
        pg_catalog.lag(net_worth) OVER (ORDER BY month) as prev_net_worth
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


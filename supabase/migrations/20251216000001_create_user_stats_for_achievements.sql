-- Migration: Create user_stats table for achievement performance optimization
-- This table materializes frequently-accessed stats to avoid expensive transaction scans

-- Create user_stats table
CREATE TABLE IF NOT EXISTS public.user_stats (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,

  -- Transaction volume stats
  total_transactions INT DEFAULT 0,
  max_transactions_per_day INT DEFAULT 0,
  max_transactions_per_day_date DATE,
  max_transactions_per_month INT DEFAULT 0,
  max_transactions_per_month_key TEXT, -- 'YYYY-MM' format

  -- Investment tracking
  first_investment_date DATE,
  days_with_investments INT DEFAULT 0,

  -- Net worth growth tracking
  max_monthly_net_worth_growth DECIMAL DEFAULT 0,
  max_monthly_net_worth_growth_month TEXT, -- 'YYYY-MM' format

  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- RLS policies
ALTER TABLE public.user_stats ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own stats"
  ON public.user_stats FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own stats"
  ON public.user_stats FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own stats"
  ON public.user_stats FOR UPDATE
  USING (auth.uid() = user_id);

-- Indexes
CREATE INDEX idx_user_stats_user_id ON public.user_stats(user_id);

-- Grant permissions
GRANT ALL ON public.user_stats TO authenticated;
GRANT ALL ON public.user_stats TO service_role;

-- Function to update user stats when transaction is inserted/deleted
CREATE OR REPLACE FUNCTION update_user_transaction_stats()
RETURNS TRIGGER AS $$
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

  -- Recalculate total transactions (exclude starting balance)
  SELECT COUNT(*)
  INTO v_total
  FROM public.transactions
  WHERE user_id = v_user_id
    AND LOWER(COALESCE(payee, '')) != 'starting balance';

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
    AND LOWER(COALESCE(payee, '')) != 'starting balance';

  -- Count transactions for this month
  SELECT COUNT(*)
  INTO v_month_count
  FROM public.transactions
  WHERE user_id = v_user_id
    AND TO_CHAR(date, 'YYYY-MM') = v_month_key
    AND LOWER(COALESCE(payee, '')) != 'starting balance';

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
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger for transaction stats
DROP TRIGGER IF EXISTS trg_update_user_transaction_stats ON public.transactions;
CREATE TRIGGER trg_update_user_transaction_stats
  AFTER INSERT OR UPDATE OR DELETE ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION update_user_transaction_stats();

-- Function to track first investment date
CREATE OR REPLACE FUNCTION update_first_investment_date()
RETURNS TRIGGER AS $$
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
    SELECT MIN(a.created_at::DATE) INTO v_first_date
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
        THEN (CURRENT_DATE - v_first_date)
        ELSE 0
      END,
      updated_at = NOW()
    WHERE user_id = NEW.user_id;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger for investment tracking
DROP TRIGGER IF EXISTS trg_update_first_investment_date ON public.accounts;
CREATE TRIGGER trg_update_first_investment_date
  AFTER INSERT OR UPDATE ON public.accounts
  FOR EACH ROW
  EXECUTE FUNCTION update_first_investment_date();

-- Function to calculate max monthly net worth growth
CREATE OR REPLACE FUNCTION update_max_net_worth_growth()
RETURNS TRIGGER AS $$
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
      LAG(net_worth) OVER (PARTITION BY user_id ORDER BY month) as prev_net_worth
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
      max_monthly_net_worth_growth = GREATEST(
        COALESCE(user_stats.max_monthly_net_worth_growth, 0),
        EXCLUDED.max_monthly_net_worth_growth
      ),
      max_monthly_net_worth_growth_month = CASE
        WHEN EXCLUDED.max_monthly_net_worth_growth > COALESCE(user_stats.max_monthly_net_worth_growth, 0)
        THEN EXCLUDED.max_monthly_net_worth_growth_month
        ELSE user_stats.max_monthly_net_worth_growth_month
      END,
      updated_at = NOW();
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger for net worth growth tracking
DROP TRIGGER IF EXISTS trg_update_max_net_worth_growth ON public.net_worth_history;
CREATE TRIGGER trg_update_max_net_worth_growth
  AFTER INSERT OR UPDATE ON public.net_worth_history
  FOR EACH ROW
  EXECUTE FUNCTION update_max_net_worth_growth();

-- Function to backfill stats for existing users
CREATE OR REPLACE FUNCTION backfill_user_stats(p_user_id UUID DEFAULT NULL)
RETURNS VOID AS $$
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
          AND LOWER(COALESCE(payee, '')) != 'starting balance'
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
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute permission on backfill function
GRANT EXECUTE ON FUNCTION backfill_user_stats(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION backfill_user_stats(UUID) TO service_role;

-- Run backfill for all existing users
SELECT backfill_user_stats();

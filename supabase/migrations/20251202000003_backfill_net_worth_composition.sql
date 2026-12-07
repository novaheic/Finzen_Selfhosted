-- Migration: Backfill composition data for existing net_worth_history records
-- This calculates the composition based on current account balances as an approximation
-- Future monthly snapshots will have accurate point-in-time composition

-- Backfill all existing records that don't have composition yet
UPDATE public.net_worth_history nwh
SET composition = (
  SELECT jsonb_build_object(
    'investments', COALESCE(SUM(
      CASE WHEN t.category IN ('stocks', 'crypto', 'commodities', 'forex') 
      THEN GREATEST(a.current_balance_fiat, 0) ELSE 0 END
    ), 0)::numeric(15,2),
    'cash', COALESCE(SUM(
      CASE WHEN t.category IN ('on_budget', 'off_budget_main_currency') 
      THEN a.current_balance_fiat ELSE 0 END
    ), 0)::numeric(15,2),
    'by_class', jsonb_build_object(
      'stocks', COALESCE(SUM(
        CASE WHEN t.category = 'stocks' THEN GREATEST(a.current_balance_fiat, 0) ELSE 0 END
      ), 0)::numeric(15,2),
      'crypto', COALESCE(SUM(
        CASE WHEN t.category = 'crypto' THEN GREATEST(a.current_balance_fiat, 0) ELSE 0 END
      ), 0)::numeric(15,2),
      'commodities', COALESCE(SUM(
        CASE WHEN t.category = 'commodities' THEN GREATEST(a.current_balance_fiat, 0) ELSE 0 END
      ), 0)::numeric(15,2),
      'forex', COALESCE(SUM(
        CASE WHEN t.category = 'forex' THEN GREATEST(a.current_balance_fiat, 0) ELSE 0 END
      ), 0)::numeric(15,2)
    )
  )
  FROM public.accounts a
  LEFT JOIN public.account_types t ON a.account_type_id = t.id
  WHERE a.user_id = nwh.user_id AND a.is_active = true
)
WHERE nwh.composition IS NULL;

-- Note: This backfill uses current account balances, which is an approximation.
-- The composition values may not exactly match the historical assets/debts values
-- because account balances have changed since those snapshots were taken.
-- Future monthly captures will have accurate point-in-time composition data.


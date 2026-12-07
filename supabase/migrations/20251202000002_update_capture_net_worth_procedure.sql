-- Migration: Update capture_net_worth_month_end to include composition breakdown
-- This procedure runs on the 1st of each month to capture the previous month's net worth

CREATE OR REPLACE PROCEDURE "public"."capture_net_worth_month_end"()
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  target_month date := (date_trunc('month', now()) - interval '1 month')::date;
BEGIN
  INSERT INTO public.net_worth_history (user_id, month, assets, debts, net_worth, composition)
  SELECT 
    u.id,
    target_month,
    COALESCE(SUM(GREATEST(a.current_balance_fiat, 0)), 0)::numeric(15,2),
    COALESCE(SUM(GREATEST(-a.current_balance_fiat, 0)), 0)::numeric(15,2),
    COALESCE(SUM(a.current_balance_fiat), 0)::numeric(15,2),
    jsonb_build_object(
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
  FROM public.users u
  LEFT JOIN public.accounts a ON a.user_id = u.id AND a.is_active = true
  LEFT JOIN public.account_types t ON a.account_type_id = t.id
  GROUP BY u.id
  ON CONFLICT (user_id, month) DO UPDATE SET
    assets = EXCLUDED.assets,
    debts = EXCLUDED.debts,
    net_worth = EXCLUDED.net_worth,
    composition = EXCLUDED.composition,
    created_at = now();
END;
$$;


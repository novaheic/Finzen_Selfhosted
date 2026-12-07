-- Ensure all security-sensitive functions have an explicit, safe search_path
-- This addresses Supabase linter warning: function_search_path_mutable

-- Core app functions
ALTER FUNCTION public.archive_budget_category(p_category_id uuid, p_month date)
  SET search_path = 'public';

ALTER FUNCTION public.first_of_month(d date)
  SET search_path = 'public';

ALTER FUNCTION public.handle_new_user()
  SET search_path = 'public';

ALTER FUNCTION public.latest_daily_buckets(p_asset_type text, p_symbols text[])
  SET search_path = 'public';

ALTER FUNCTION public.minute_first_last_since(p_asset_type text, p_symbols text[], p_since timestamptz)
  SET search_path = 'public';

ALTER FUNCTION public.purge_old_minute_prices()
  SET search_path = 'public';

ALTER FUNCTION public.rollup_10min_prices()
  SET search_path = 'public';

ALTER FUNCTION public.rollup_daily_prices()
  SET search_path = 'public';

ALTER FUNCTION public.rollup_hourly_prices()
  SET search_path = 'public';

-- Portfolio snapshot helpers
ALTER FUNCTION public.update_portfolio_snapshots_updated_at()
  SET search_path = 'public';

ALTER FUNCTION public.cleanup_old_portfolio_snapshots()
  SET search_path = 'public';

ALTER FUNCTION public.get_monthly_cashflow_summary(user_uuid uuid)
  SET search_path = 'public';

-- Cashflow checkpoint helpers
ALTER FUNCTION public.update_cashflow_checkpoint_timestamp()
  SET search_path = 'public';

ALTER FUNCTION public.update_portfolio_mutation_timestamp()
  SET search_path = 'public';


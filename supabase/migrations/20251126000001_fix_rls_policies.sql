-- Fix RLS/security advisor warnings and tighten UPDATE policies
-- - Wrap auth.uid() calls in (select auth.uid()) inside RLS policies
-- - Remove duplicate budget_categories policies (bc_*_own)
-- - Add missing WITH CHECK clauses on UPDATE policies where appropriate
-- - Enable RLS on shared lookup tables with permissive SELECT policies

-- 1) Remove duplicate budget_categories policies
DROP POLICY IF EXISTS "bc_delete_own" ON public.budget_categories;
DROP POLICY IF EXISTS "bc_insert_own" ON public.budget_categories;
DROP POLICY IF EXISTS "bc_select_own" ON public.budget_categories;
DROP POLICY IF EXISTS "bc_update_own" ON public.budget_categories;

-- 2) Normalize auth.uid() usage in existing policies

-- budget_categories
ALTER POLICY "Enable delete access for users on their own budget categories"
  ON public.budget_categories
  USING (user_id = (select auth.uid()));

ALTER POLICY "Enable insert access for users on their own budget categories"
  ON public.budget_categories
  WITH CHECK (user_id = (select auth.uid()));

ALTER POLICY "Enable read access for users on their own budget categories"
  ON public.budget_categories
  USING (user_id = (select auth.uid()));

ALTER POLICY "Enable update access for users on their own budget categories"
  ON public.budget_categories
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

-- user_achievements
ALTER POLICY "Users can create own achievement records"
  ON public.user_achievements
  WITH CHECK (user_id = (select auth.uid()));

ALTER POLICY "Users can update own achievement progress"
  ON public.user_achievements
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

ALTER POLICY "Users can view own achievement progress"
  ON public.user_achievements
  USING (user_id = (select auth.uid()));

-- transaction_tags
ALTER POLICY "Users can create their own transaction tags"
  ON public.transaction_tags
  WITH CHECK (user_id = (select auth.uid()));

ALTER POLICY "Users can delete their own transaction tags"
  ON public.transaction_tags
  USING (user_id = (select auth.uid()));

ALTER POLICY "Users can read their own transaction tags"
  ON public.transaction_tags
  USING (user_id = (select auth.uid()));

ALTER POLICY "Users can update their own transaction tags"
  ON public.transaction_tags
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

-- budget_entries
ALTER POLICY "Users can delete own budget entries"
  ON public.budget_entries
  USING (user_id = (select auth.uid()));

ALTER POLICY "Users can insert own budget entries"
  ON public.budget_entries
  WITH CHECK (user_id = (select auth.uid()));

ALTER POLICY "Users can select own budget entries"
  ON public.budget_entries
  USING (user_id = (select auth.uid()));

ALTER POLICY "Users can update own budget entries"
  ON public.budget_entries
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

-- transactions
ALTER POLICY "Users can delete own transactions"
  ON public.transactions
  USING (user_id = (select auth.uid()));

ALTER POLICY "Users can insert own transactions"
  ON public.transactions
  WITH CHECK (user_id = (select auth.uid()));

ALTER POLICY "Users can select own transactions"
  ON public.transactions
  USING (user_id = (select auth.uid()));

ALTER POLICY "Users can update own transactions"
  ON public.transactions
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

-- accounts
ALTER POLICY "Users can only access their accounts"
  ON public.accounts
  USING (user_id = (select auth.uid()));

-- users
ALTER POLICY "Users can only access their own data"
  ON public.users
  USING (id = (select auth.uid()));

-- net_worth_history
ALTER POLICY "insert own net worth history"
  ON public.net_worth_history
  WITH CHECK (user_id = (select auth.uid()));

ALTER POLICY "read own net worth history"
  ON public.net_worth_history
  USING (user_id = (select auth.uid()));

-- portfolio_snapshots
ALTER POLICY "Users can view own portfolio snapshots"
  ON public.portfolio_snapshots
  USING (user_id = (select auth.uid()));

ALTER POLICY "Users can insert own portfolio snapshots"
  ON public.portfolio_snapshots
  WITH CHECK (user_id = (select auth.uid()));

ALTER POLICY "Users can update own portfolio snapshots"
  ON public.portfolio_snapshots
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

ALTER POLICY "Users can delete own portfolio snapshots"
  ON public.portfolio_snapshots
  USING (user_id = (select auth.uid()));

-- cashflow_checkpoints
ALTER POLICY "Users can view own cashflow checkpoints"
  ON public.cashflow_checkpoints
  USING (user_id = (select auth.uid()));

ALTER POLICY "Users can insert own cashflow checkpoints"
  ON public.cashflow_checkpoints
  WITH CHECK (user_id = (select auth.uid()));

ALTER POLICY "Users can update own cashflow checkpoints"
  ON public.cashflow_checkpoints
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

ALTER POLICY "Users can delete own cashflow checkpoints"
  ON public.cashflow_checkpoints
  USING (user_id = (select auth.uid()));

-- portfolio_mutations
ALTER POLICY "Users can view own mutation timestamp"
  ON public.portfolio_mutations
  USING (user_id = (select auth.uid()));

ALTER POLICY "Users can insert own mutation timestamp"
  ON public.portfolio_mutations
  WITH CHECK (user_id = (select auth.uid()));

ALTER POLICY "Users can update own mutation timestamp"
  ON public.portfolio_mutations
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

-- 3) Enable RLS on shared lookup tables and add permissive SELECT policies

-- account_types is a static lookup table; allow world-read but keep it RLS-protected
ALTER TABLE public.account_types ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'account_types'
      AND policyname = 'Anyone can read account types'
  ) THEN
    CREATE POLICY "Anyone can read account types"
      ON public.account_types
      FOR SELECT
      USING (true);
  END IF;
END$$;

-- currencies is also a static lookup table; allow world-read but keep it RLS-protected
ALTER TABLE public.currencies ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'currencies'
      AND policyname = 'Anyone can read currencies'
  ) THEN
    CREATE POLICY "Anyone can read currencies"
      ON public.currencies
      FOR SELECT
      USING (true);
  END IF;
END$$;


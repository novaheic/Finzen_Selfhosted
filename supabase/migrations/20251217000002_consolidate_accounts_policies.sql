-- Migration: Consolidate accounts RLS policies
-- Replace the generic "all operations" policy with specific policies per operation

-- Drop both policies
DROP POLICY IF EXISTS "Users can only access their accounts" ON public.accounts;
DROP POLICY IF EXISTS "Users can update own accounts" ON public.accounts;

-- Create specific policies for each operation
CREATE POLICY "Users can select own accounts"
  ON public.accounts
  FOR SELECT
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY "Users can insert own accounts"
  ON public.accounts
  FOR INSERT
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY "Users can update own accounts"
  ON public.accounts
  FOR UPDATE
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY "Users can delete own accounts"
  ON public.accounts
  FOR DELETE
  USING (user_id = (SELECT auth.uid()));

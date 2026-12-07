-- Fix remaining RLS performance warnings
-- 1. net_worth_checkpoints: Wrap auth.uid() in (select auth.uid())
-- 2. users table: Remove duplicate "Users can update their own data" policy

-- =============================================================================
-- 1. Fix net_worth_checkpoints RLS policies (auth_rls_initplan warnings)
-- =============================================================================

-- Drop and recreate policies with optimized auth.uid() calls
DROP POLICY IF EXISTS "Users can view their own checkpoints" ON public.net_worth_checkpoints;
DROP POLICY IF EXISTS "Users can insert their own checkpoints" ON public.net_worth_checkpoints;
DROP POLICY IF EXISTS "Users can delete their own checkpoints" ON public.net_worth_checkpoints;

CREATE POLICY "Users can view their own checkpoints"
  ON public.net_worth_checkpoints
  FOR SELECT
  USING (user_id = (select auth.uid()));

CREATE POLICY "Users can insert their own checkpoints"
  ON public.net_worth_checkpoints
  FOR INSERT
  WITH CHECK (user_id = (select auth.uid()));

CREATE POLICY "Users can delete their own checkpoints"
  ON public.net_worth_checkpoints
  FOR DELETE
  USING (user_id = (select auth.uid()));

-- =============================================================================
-- 2. Fix users table duplicate policies (multiple_permissive_policies warning)
-- =============================================================================

-- Remove the duplicate "Users can update their own data" policy if it exists
-- The "Users can only access their own data" policy already covers all operations
DROP POLICY IF EXISTS "Users can update their own data" ON public.users;

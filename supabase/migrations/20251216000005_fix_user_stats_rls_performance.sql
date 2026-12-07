-- Migration: Fix RLS performance warnings for user_stats table
-- Wrap auth.uid() calls in subqueries to prevent per-row re-evaluation

-- Drop existing policies
DROP POLICY IF EXISTS "Users can view own stats" ON public.user_stats;
DROP POLICY IF EXISTS "Users can insert own stats" ON public.user_stats;
DROP POLICY IF EXISTS "Users can update own stats" ON public.user_stats;

-- Recreate policies with optimized auth.uid() calls
CREATE POLICY "Users can view own stats"
  ON public.user_stats FOR SELECT
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can insert own stats"
  ON public.user_stats FOR INSERT
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can update own stats"
  ON public.user_stats FOR UPDATE
  USING ((SELECT auth.uid()) = user_id);


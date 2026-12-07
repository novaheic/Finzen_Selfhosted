-- Fix RLS policies to prevent auth.uid() re-evaluation for each row
-- Wrapping in (select auth.uid()) makes it an init plan evaluated once per query

DROP POLICY IF EXISTS "Users can read their own tag usage" ON public.transaction_tag_category_usage;
DROP POLICY IF EXISTS "Users can insert their own tag usage" ON public.transaction_tag_category_usage;
DROP POLICY IF EXISTS "Users can update their own tag usage" ON public.transaction_tag_category_usage;
DROP POLICY IF EXISTS "Users can delete their own tag usage" ON public.transaction_tag_category_usage;

CREATE POLICY "Users can read their own tag usage" ON public.transaction_tag_category_usage
  FOR SELECT USING ((select auth.uid()) = user_id);

CREATE POLICY "Users can insert their own tag usage" ON public.transaction_tag_category_usage
  FOR INSERT WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "Users can update their own tag usage" ON public.transaction_tag_category_usage
  FOR UPDATE USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "Users can delete their own tag usage" ON public.transaction_tag_category_usage
  FOR DELETE USING ((select auth.uid()) = user_id);

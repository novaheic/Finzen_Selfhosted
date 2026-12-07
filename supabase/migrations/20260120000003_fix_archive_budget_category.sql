-- Migration: Fix archive_budget_category to work without spent_by_month view
-- The spent_by_month view was dropped as part of encryption migration since it relied on plaintext amounts
-- This migration simplifies the function to only handle archiving, letting the client handle budget alignment

-- Drop and recreate the function without spent_by_month dependency
DROP FUNCTION IF EXISTS public.archive_budget_category(uuid, date);

CREATE OR REPLACE FUNCTION public.archive_budget_category(
  p_category_id uuid,
  p_month date
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public
AS $$
DECLARE
  v_user UUID;
  v_month DATE;
BEGIN
  -- Normalize the month input
  v_month := first_of_month(p_month);

  -- Ensure caller user_id
  SELECT auth.uid() INTO v_user;

  -- Update category (RLS enforced by policy on budget_categories)
  UPDATE public.budget_categories
  SET archived_at = v_month::timestamptz,
      is_active = FALSE
  WHERE id = p_category_id AND user_id = v_user;

  -- NOTE: With encrypted amounts, we can no longer query spent_by_month view
  -- or automatically set budgeted = spent in this function.
  -- The client will handle setting budgeted = spent using its existing
  -- upsertBudget method which properly handles encryption.
END;
$$;

-- Grant permissions
GRANT ALL ON FUNCTION public.archive_budget_category(uuid, date) TO anon;
GRANT ALL ON FUNCTION public.archive_budget_category(uuid, date) TO authenticated;
GRANT ALL ON FUNCTION public.archive_budget_category(uuid, date) TO service_role;

-- ============================================
-- NOTES
-- ============================================
-- The archive_budget_category function previously relied on the spent_by_month view
-- which was dropped because it depended on plaintext columns that no longer exist.
--
-- Since all budget calculations now happen client-side after decryption:
-- 1. Client calculates spent amount by decrypting transactions
-- 2. Client calls archive_budget_category with spent amount as parameter
-- 3. Function sets archived_at and is_active = FALSE
-- 4. Client then calls upsertBudget to set budgeted amount = spent (encrypted)
--
-- This approach maintains the archiving logic while working with encrypted data.

-- Migration: Add encrypted balance column to budget_entries
-- This allows us to store end-of-month balances instead of recalculating from all historical data
-- Balance for month N becomes prior_carry for month N+1

-- ============================================
-- Add balance_encrypted column
-- ============================================

ALTER TABLE public.budget_entries
  ADD COLUMN IF NOT EXISTS balance_encrypted TEXT;

COMMENT ON COLUMN public.budget_entries.balance_encrypted IS 'AES-256-GCM encrypted balance (budgeted + prior_carry - spent) for end of month';

-- ============================================
-- Notes
-- ============================================
-- ✅ balance_encrypted stores: budgeted + prior_carry - spent
-- ✅ Next month's prior_carry = previous month's balance
-- ✅ Allows loading only 2 months instead of all history
-- ✅ Must be updated when:
--    - Budget amount changes
--    - Transactions added/edited/deleted for that month
--    - Updates cascade forward to subsequent months
--
-- Migration plan:
-- 1. Add column (this migration)
-- 2. Backfill historical balances (separate script)
-- 3. Update client code to save/load balance
-- 4. Add cascade update logic for historical edits

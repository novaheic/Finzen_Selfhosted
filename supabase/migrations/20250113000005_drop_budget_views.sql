-- Migration: Drop budget_ledger and spent_by_month views
-- These views depend on plaintext columns that are now NULL/dropped
-- All budget calculations now happen client-side after decryption

-- ============================================
-- Drop views that depend on plaintext data
-- ============================================

-- Drop budget_ledger view (used budgeted_amount plaintext)
DROP VIEW IF EXISTS public.budget_ledger;

-- Drop spent_by_month view (used transaction amount plaintext)  
DROP VIEW IF EXISTS public.spent_by_month;

-- ============================================
-- Notes
-- ============================================
-- ✅ All budget calculations now happen client-side
-- ✅ Client decrypts budgeted_amount from budget_entries
-- ✅ Client calculates prior_carry recursively
-- ✅ Client calculates spent from encrypted transactions
-- ✅ Better performance with incremental loading + caching
--
-- Migration path:
-- 1. budget_entries → decrypt → budgeted amounts
-- 2. transactions → decrypt → spent amounts  
-- 3. Client calculates prior_carry + balance
--
-- This is the ONLY correct approach for encrypted data.

-- Migration: Clean up any remaining database objects that reference dropped columns
-- This handles cases where views or functions weren't properly cleaned up before column drops

-- Drop any views that might reference dropped plaintext columns
DROP VIEW IF EXISTS public.spent_by_month CASCADE;
DROP VIEW IF EXISTS public.budget_ledger CASCADE;

-- Drop any functions that might reference dropped plaintext columns
-- (Add specific functions here if any are found)

-- Recreate any critical views WITHOUT plaintext column references
-- (If needed, add encrypted versions here)

-- Migration: DROP all plaintext columns (FINAL STEP)
-- ⚠️  ONLY run this after 1-2 weeks of monitoring!
-- ⚠️  Ensure you have recent database backups!
-- ⚠️  This operation is IRREVERSIBLE!

-- Prerequisite checks:
-- 1. 20250113000002_verify_encryption_coverage.sql ✅
-- 2. 20250113000003_null_plaintext_all_users.sql ✅
-- 3. Monitored app for 1-2 weeks ✅
-- 4. No decryption errors reported ✅
-- 5. Fresh database backup taken ✅

-- ============================================
-- TRANSACTIONS
-- ============================================
ALTER TABLE public.transactions
  DROP COLUMN IF EXISTS amount,
  DROP COLUMN IF EXISTS fiat_amount,
  DROP COLUMN IF EXISTS payee,
  DROP COLUMN IF EXISTS memo,
  DROP COLUMN IF EXISTS asset_quantity;

-- ============================================
-- ACCOUNTS
-- ============================================
ALTER TABLE public.accounts
  DROP COLUMN IF EXISTS name,
  DROP COLUMN IF EXISTS current_balance,
  DROP COLUMN IF EXISTS current_balance_fiat;

-- ============================================
-- BUDGET CATEGORIES
-- ============================================
ALTER TABLE public.budget_categories
  DROP COLUMN IF EXISTS name;

-- ============================================
-- TRANSACTION TAGS
-- ============================================
ALTER TABLE public.transaction_tags
  DROP COLUMN IF EXISTS tag_name;

-- ============================================
-- BUDGET ENTRIES
-- ============================================
ALTER TABLE public.budget_entries
  DROP COLUMN IF EXISTS budgeted_amount;

-- ============================================
-- NET WORTH HISTORY
-- ============================================
ALTER TABLE public.net_worth_history
  DROP COLUMN IF EXISTS assets,
  DROP COLUMN IF EXISTS debts,
  DROP COLUMN IF EXISTS net_worth,
  DROP COLUMN IF EXISTS composition;

-- ============================================
-- CASHFLOW CHECKPOINTS
-- ============================================
ALTER TABLE public.cashflow_checkpoints
  DROP COLUMN IF EXISTS lots,
  DROP COLUMN IF EXISTS monthly_outflows;

-- ============================================
-- IMPORTANT NOTES
-- ============================================
-- After running this migration:
-- 
-- 1. Update src/utils/encryption.ts:
--    - Keep ENCRYPTED_FIELDS map but note plaintext columns are gone
--    - All reads must use *_encrypted columns
-- 
-- 2. Update documentation:
--    - TECHNICAL_ARCHITECTURE.md
--    - ENCRYPTION_STATUS_REPORT.md
-- 
-- 3. Database size:
--    - Expect significant storage savings (TEXT vs numeric/text)
--    - Consider VACUUM FULL to reclaim space
-- 
-- 4. Future considerations:
--    - All new tables MUST include encrypted columns from day 1
--    - Never add plaintext sensitive data columns again

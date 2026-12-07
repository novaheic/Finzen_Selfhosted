-- Migration: Add encrypted columns for client-side encryption
-- Phase 2 of encryption implementation
--
-- SAFETY: This is ADDITIVE ONLY - no existing data is modified
-- All new columns are nullable TEXT to store base64-encoded ciphertext

-- ============================================
-- TRANSACTIONS TABLE
-- ============================================
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS amount_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS fiat_amount_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS payee_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS memo_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS asset_quantity_encrypted TEXT;

-- ============================================
-- ACCOUNTS TABLE
-- ============================================
ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS current_balance_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS current_balance_fiat_encrypted TEXT;

-- ============================================
-- BUDGET_ENTRIES TABLE
-- ============================================
ALTER TABLE public.budget_entries
  ADD COLUMN IF NOT EXISTS budgeted_amount_encrypted TEXT;

-- ============================================
-- NET_WORTH_HISTORY TABLE
-- ============================================
ALTER TABLE public.net_worth_history
  ADD COLUMN IF NOT EXISTS assets_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS debts_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS net_worth_encrypted TEXT;

-- ============================================
-- PORTFOLIO_SNAPSHOTS TABLE
-- ============================================
ALTER TABLE public.portfolio_snapshots
  ADD COLUMN IF NOT EXISTS funds_invested_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS realized_profits_encrypted TEXT;

-- ============================================
-- Add comments explaining these columns
-- ============================================
COMMENT ON COLUMN public.transactions.amount_encrypted IS 'AES-256-GCM encrypted amount (base64)';
COMMENT ON COLUMN public.transactions.fiat_amount_encrypted IS 'AES-256-GCM encrypted fiat_amount (base64)';
COMMENT ON COLUMN public.transactions.payee_encrypted IS 'AES-256-GCM encrypted payee (base64)';
COMMENT ON COLUMN public.transactions.memo_encrypted IS 'AES-256-GCM encrypted memo (base64)';
COMMENT ON COLUMN public.transactions.asset_quantity_encrypted IS 'AES-256-GCM encrypted asset_quantity (base64)';

COMMENT ON COLUMN public.accounts.current_balance_encrypted IS 'AES-256-GCM encrypted current_balance (base64)';
COMMENT ON COLUMN public.accounts.current_balance_fiat_encrypted IS 'AES-256-GCM encrypted current_balance_fiat (base64)';

COMMENT ON COLUMN public.budget_entries.budgeted_amount_encrypted IS 'AES-256-GCM encrypted budgeted_amount (base64)';

COMMENT ON COLUMN public.net_worth_history.assets_encrypted IS 'AES-256-GCM encrypted assets (base64)';
COMMENT ON COLUMN public.net_worth_history.debts_encrypted IS 'AES-256-GCM encrypted debts (base64)';
COMMENT ON COLUMN public.net_worth_history.net_worth_encrypted IS 'AES-256-GCM encrypted net_worth (base64)';

COMMENT ON COLUMN public.portfolio_snapshots.funds_invested_encrypted IS 'AES-256-GCM encrypted funds_invested (base64)';
COMMENT ON COLUMN public.portfolio_snapshots.realized_profits_encrypted IS 'AES-256-GCM encrypted realized_profits (base64)';

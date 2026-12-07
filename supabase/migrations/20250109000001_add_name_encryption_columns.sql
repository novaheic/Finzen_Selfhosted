-- Migration: Add encrypted columns for account names, category names, and tag names
-- Phase 1 of name encryption implementation
--
-- SAFETY: This is ADDITIVE ONLY - no existing data is modified
-- All new columns are nullable TEXT to store base64-encoded ciphertext
-- Hash columns store HMAC-SHA256 for uniqueness constraints

-- ============================================
-- ACCOUNTS TABLE
-- ============================================
ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS name_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS name_hash TEXT;

-- ============================================
-- BUDGET_CATEGORIES TABLE
-- ============================================
ALTER TABLE public.budget_categories
  ADD COLUMN IF NOT EXISTS name_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS name_hash TEXT;

-- ============================================
-- TRANSACTION_TAGS TABLE
-- ============================================
ALTER TABLE public.transaction_tags
  ADD COLUMN IF NOT EXISTS tag_name_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS tag_name_hash TEXT;

-- ============================================
-- Add comments explaining these columns
-- ============================================
COMMENT ON COLUMN public.accounts.name_encrypted IS 'AES-256-GCM encrypted account name (base64)';
COMMENT ON COLUMN public.accounts.name_hash IS 'HMAC-SHA256 hash of name for uniqueness constraint';

COMMENT ON COLUMN public.budget_categories.name_encrypted IS 'AES-256-GCM encrypted category name (base64)';
COMMENT ON COLUMN public.budget_categories.name_hash IS 'HMAC-SHA256 hash of name for uniqueness constraint';

COMMENT ON COLUMN public.transaction_tags.tag_name_encrypted IS 'AES-256-GCM encrypted tag name (base64)';
COMMENT ON COLUMN public.transaction_tags.tag_name_hash IS 'HMAC-SHA256 hash of tag_name for uniqueness constraint';

-- ============================================
-- Add indexes for hash columns (will be used for uniqueness later)
-- ============================================
CREATE INDEX IF NOT EXISTS idx_accounts_name_hash ON public.accounts (user_id, name_hash);
CREATE INDEX IF NOT EXISTS idx_budget_categories_name_hash ON public.budget_categories (user_id, name_hash, parent_id);
CREATE INDEX IF NOT EXISTS idx_transaction_tags_hash ON public.transaction_tags (user_id, tag_name_hash, transaction_type);

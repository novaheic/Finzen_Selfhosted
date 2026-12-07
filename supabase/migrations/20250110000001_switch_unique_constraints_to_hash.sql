-- Migration: Switch unique constraints from plaintext name to hash columns
-- This enables full encryption while maintaining uniqueness guarantees
--
-- The hash columns (name_hash, tag_name_hash) contain deterministic HMAC-SHA256 hashes
-- that allow unique constraint checking without exposing plaintext values.
--
-- IMPORTANT: Uses partial unique indexes so deleted (is_active=false) items
-- don't block creation of new items with the same name.

-- ============================================
-- ACCOUNTS: Switch from name to name_hash
-- ============================================

-- Drop old unique constraint (user_id, name)
ALTER TABLE public.accounts
  DROP CONSTRAINT IF EXISTS accounts_user_id_name_key;

-- Add partial unique index on hash column (only for active accounts)
-- This allows users to recreate accounts with same name after deletion
CREATE UNIQUE INDEX IF NOT EXISTS accounts_user_id_name_hash_active_key
  ON public.accounts (user_id, name_hash)
  WHERE is_active = true;

-- Add index for faster lookups (all accounts)
CREATE INDEX IF NOT EXISTS idx_accounts_name_hash
  ON public.accounts (user_id, name_hash);


-- ============================================
-- BUDGET_CATEGORIES: Switch from name to name_hash
-- ============================================

-- Drop old unique constraint (user_id, parent_id, name)
ALTER TABLE public.budget_categories
  DROP CONSTRAINT IF EXISTS budget_categories_user_id_parent_id_name_key;

-- Add partial unique index on hash column (only for active categories)
-- Note: parent_id can be NULL for top-level categories
CREATE UNIQUE INDEX IF NOT EXISTS budget_categories_user_parent_name_hash_active_key
  ON public.budget_categories (user_id, parent_id, name_hash)
  WHERE is_active = true;

-- Add index for faster lookups
CREATE INDEX IF NOT EXISTS idx_budget_categories_name_hash
  ON public.budget_categories (user_id, name_hash);


-- ============================================
-- TRANSACTION_TAGS: Switch from tag_name to tag_name_hash
-- ============================================

-- Drop old unique constraint (user_id, tag_name, transaction_type)
ALTER TABLE public.transaction_tags
  DROP CONSTRAINT IF EXISTS transaction_tags_user_id_tag_name_transaction_type_key;

-- Add unique index on hash column
-- Note: transaction_tags don't have is_active, uniqueness applies to all
CREATE UNIQUE INDEX IF NOT EXISTS transaction_tags_user_hash_type_key
  ON public.transaction_tags (user_id, tag_name_hash, transaction_type);

-- Add index for faster lookups
CREATE INDEX IF NOT EXISTS idx_transaction_tags_name_hash
  ON public.transaction_tags (user_id, tag_name_hash);


-- ============================================
-- COMMENTS
-- ============================================
-- After this migration:
-- 1. Uniqueness is enforced via hash columns (partial indexes for soft-deleted items)
-- 2. Deleted accounts (is_active=false) don't block new accounts with same name
-- 3. Inactive categories (is_active=false) don't block new categories with same name
-- 4. Plaintext name columns still exist (for dual-write period)
-- 5. Next step: Remove plaintext columns after verifying everything works

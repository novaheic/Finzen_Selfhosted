-- Add performance indexes for transaction queries
-- These indexes optimize the most common query patterns

-- Composite index for user + date queries (DESC for sorting)
-- Covers: fetchTransactions with date sorting (most common case)
CREATE INDEX IF NOT EXISTS idx_transactions_user_date
ON public.transactions (user_id, date DESC);

-- Composite index for user + created_at queries
-- Covers: incremental fetches using created_at cursor
CREATE INDEX IF NOT EXISTS idx_transactions_user_created
ON public.transactions (user_id, created_at DESC);

-- Account-specific query indexes
-- Covers: fetchTransactionsForAccounts, account-filtered views
CREATE INDEX IF NOT EXISTS idx_transactions_from_account
ON public.transactions (from_account_id, date DESC)
WHERE from_account_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_to_account
ON public.transactions (to_account_id, date DESC)
WHERE to_account_id IS NOT NULL;

-- Composite index for budget category queries
-- Covers: budget analysis, category-filtered transactions
-- Note: idx_transactions_budget_cat already exists but doesn't include DESC
CREATE INDEX IF NOT EXISTS idx_transactions_user_category_date
ON public.transactions (user_id, budget_category_id, date DESC)
WHERE budget_category_id IS NOT NULL;

-- Explain the impact
COMMENT ON INDEX idx_transactions_user_date IS
'Optimizes user transaction queries sorted by date. Expected 10-100x speedup for heavy users.';

COMMENT ON INDEX idx_transactions_user_created IS
'Optimizes incremental fetches using created_at cursor for realtime updates.';

COMMENT ON INDEX idx_transactions_from_account IS
'Optimizes queries filtering by source account (WHERE from_account_id = ?)';

COMMENT ON INDEX idx_transactions_to_account IS
'Optimizes queries filtering by destination account (WHERE to_account_id = ?)';

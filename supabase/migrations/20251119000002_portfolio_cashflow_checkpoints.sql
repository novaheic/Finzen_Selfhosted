-- Portfolio cashflow checkpoint system with mutation tracking
-- This allows XIRR calculation to use cached cashflows instead of loading all transactions
-- Mutations are tracked to invalidate stale checkpoints when transactions are edited/deleted

-- 1. Track portfolio data mutations
CREATE TABLE IF NOT EXISTS portfolio_mutations (
  user_id uuid PRIMARY KEY REFERENCES auth.users,
  last_modified_at timestamptz NOT NULL DEFAULT now()
);

-- Index for fast lookup
CREATE INDEX IF NOT EXISTS idx_portfolio_mutations_user_id
  ON portfolio_mutations(user_id);

-- RLS policies
ALTER TABLE portfolio_mutations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own mutation timestamp"
  ON portfolio_mutations FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own mutation timestamp"
  ON portfolio_mutations FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own mutation timestamp"
  ON portfolio_mutations FOR UPDATE
  USING (auth.uid() = user_id);

-- 2. Add cashflows and version tracking to portfolio_snapshots
ALTER TABLE portfolio_snapshots
ADD COLUMN IF NOT EXISTS cashflows jsonb DEFAULT '[]'::jsonb,
ADD COLUMN IF NOT EXISTS built_at_version timestamptz;

COMMENT ON COLUMN portfolio_snapshots.cashflows IS 'Pre-computed cashflows for XIRR: [{date: "2024-01-15", amount: 1000}, ...]';
COMMENT ON COLUMN portfolio_snapshots.built_at_version IS 'portfolio_mutations.last_modified_at when this snapshot was built';

-- 3. Function to update mutation timestamp
CREATE OR REPLACE FUNCTION update_portfolio_mutation_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO portfolio_mutations (user_id, last_modified_at)
  VALUES (
    COALESCE(NEW.user_id, OLD.user_id),
    now()
  )
  ON CONFLICT (user_id)
  DO UPDATE SET last_modified_at = now();
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

-- 4. Trigger on transactions table for all mutations (INSERT, UPDATE, DELETE)
DROP TRIGGER IF EXISTS transactions_portfolio_mutation_trigger ON transactions;

CREATE TRIGGER transactions_portfolio_mutation_trigger
AFTER INSERT OR UPDATE OR DELETE ON transactions
FOR EACH ROW
EXECUTE FUNCTION update_portfolio_mutation_timestamp();

-- Note: This invalidates checkpoints whenever ANY transaction changes
-- This ensures XIRR is always accurate even after edits/deletes

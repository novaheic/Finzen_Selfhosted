-- Create portfolio_snapshots table
CREATE TABLE IF NOT EXISTS portfolio_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  snapshot_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Cumulative totals
  funds_invested NUMERIC NOT NULL DEFAULT 0,
  realized_profits NUMERIC NOT NULL DEFAULT 0,

  -- Per-account breakdowns (JSON maps: { "account_id": amount })
  contributions_by_account JSONB NOT NULL DEFAULT '{}',
  realized_by_account JSONB NOT NULL DEFAULT '{}',

  -- Monthly performance history: [{ monthKey: "2025-01", label: "Jan 2025", pnl: 1500 }]
  monthly_performance JSONB NOT NULL DEFAULT '[]',

  -- For variance calculation - earliest date we have data for
  earliest_tracking_date TIMESTAMPTZ,

  -- Tracking metadata
  last_transaction_date TIMESTAMPTZ,
  last_transaction_id UUID,
  transaction_count INT NOT NULL DEFAULT 0,

  -- Timestamps
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Create indexes for efficient querying
CREATE INDEX IF NOT EXISTS idx_portfolio_snapshots_user_date ON portfolio_snapshots(user_id, snapshot_date DESC);
CREATE INDEX IF NOT EXISTS idx_portfolio_snapshots_user_latest ON portfolio_snapshots(user_id, created_at DESC);

-- Enable Row Level Security
ALTER TABLE portfolio_snapshots ENABLE ROW LEVEL SECURITY;

-- RLS Policy: Users can only see their own snapshots
CREATE POLICY "Users can view own portfolio snapshots"
  ON portfolio_snapshots
  FOR SELECT
  USING (auth.uid() = user_id);

-- RLS Policy: Users can insert their own snapshots
CREATE POLICY "Users can insert own portfolio snapshots"
  ON portfolio_snapshots
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- RLS Policy: Users can update their own snapshots
CREATE POLICY "Users can update own portfolio snapshots"
  ON portfolio_snapshots
  FOR UPDATE
  USING (auth.uid() = user_id);

-- RLS Policy: Users can delete their own snapshots
CREATE POLICY "Users can delete own portfolio snapshots"
  ON portfolio_snapshots
  FOR DELETE
  USING (auth.uid() = user_id);

-- Function to automatically update updated_at timestamp
CREATE OR REPLACE FUNCTION update_portfolio_snapshots_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to call the function
DROP TRIGGER IF EXISTS portfolio_snapshots_updated_at ON portfolio_snapshots;
CREATE TRIGGER portfolio_snapshots_updated_at
  BEFORE UPDATE ON portfolio_snapshots
  FOR EACH ROW
  EXECUTE FUNCTION update_portfolio_snapshots_updated_at();

-- Optional: Function to clean up old snapshots (keep only last 10 per user)
CREATE OR REPLACE FUNCTION cleanup_old_portfolio_snapshots()
RETURNS void AS $$
BEGIN
  DELETE FROM portfolio_snapshots
  WHERE id IN (
    SELECT id
    FROM (
      SELECT id,
             ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY created_at DESC) as rn
      FROM portfolio_snapshots
    ) ranked
    WHERE rn > 10
  );
END;
$$ LANGUAGE plpgsql;

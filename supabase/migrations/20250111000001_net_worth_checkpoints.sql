-- Net Worth Checkpoints Table
-- Stores encrypted snapshots of account balances at specific points in time
-- Used to optimize historical net worth calculations by avoiding full transaction replays

CREATE TABLE IF NOT EXISTS public.net_worth_checkpoints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  checkpoint_date date NOT NULL,
  
  -- Encrypted account balances snapshot (JSON of {account_id: balance})
  account_balances_encrypted text NOT NULL,
  
  -- Pre-calculated totals for quick access (encrypted)
  cash_balance_encrypted text NOT NULL,
  investment_value_encrypted text,
  net_worth_encrypted text NOT NULL,
  
  -- Metadata
  transaction_count integer NOT NULL, -- Number of transactions at time of checkpoint
  created_at timestamptz NOT NULL DEFAULT now(),
  
  -- Ensure one checkpoint per user per date
  UNIQUE(user_id, checkpoint_date)
);

-- Index for efficient checkpoint lookups
CREATE INDEX idx_checkpoints_user_date ON public.net_worth_checkpoints(user_id, checkpoint_date DESC);

-- RLS Policies
ALTER TABLE public.net_worth_checkpoints ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own checkpoints"
  ON public.net_worth_checkpoints
  FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own checkpoints"
  ON public.net_worth_checkpoints
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete their own checkpoints"
  ON public.net_worth_checkpoints
  FOR DELETE
  USING (auth.uid() = user_id);

-- Function to invalidate checkpoints after a certain date
-- Called when transactions are edited/deleted
CREATE OR REPLACE FUNCTION invalidate_checkpoints_after(
  p_user_id uuid,
  p_date date
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM net_worth_checkpoints
  WHERE user_id = p_user_id
    AND checkpoint_date >= p_date;
END;
$$;

GRANT EXECUTE ON FUNCTION invalidate_checkpoints_after(uuid, date) TO authenticated;

-- Function to get the nearest checkpoint before a date
CREATE OR REPLACE FUNCTION get_checkpoint_before(
  p_user_id uuid,
  p_date date
) RETURNS TABLE (
  checkpoint_date date,
  account_balances_encrypted text,
  cash_balance_encrypted text,
  investment_value_encrypted text,
  net_worth_encrypted text,
  transaction_count integer,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    c.checkpoint_date,
    c.account_balances_encrypted,
    c.cash_balance_encrypted,
    c.investment_value_encrypted,
    c.net_worth_encrypted,
    c.transaction_count,
    c.created_at
  FROM net_worth_checkpoints c
  WHERE c.user_id = p_user_id
    AND c.checkpoint_date <= p_date
  ORDER BY c.checkpoint_date DESC
  LIMIT 1;
END;
$$;

GRANT EXECUTE ON FUNCTION get_checkpoint_before(uuid, date) TO authenticated;

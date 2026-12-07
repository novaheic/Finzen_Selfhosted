-- Migration: Fix net worth growth tracking for encrypted data
-- The old trigger can't access encrypted net_worth values, so we'll calculate client-side instead

-- Drop the broken trigger
DROP TRIGGER IF EXISTS trg_update_max_net_worth_growth ON public.net_worth_history;

-- Drop the old function (it references plaintext columns)
DROP FUNCTION IF EXISTS update_max_net_worth_growth();

-- The net worth growth will now be calculated client-side after decryption
-- and updated via direct calls to update_user_stats_net_worth_growth()

-- Function to update max net worth growth (called from client-side)
CREATE OR REPLACE FUNCTION update_user_stats_net_worth_growth(
  p_user_id UUID,
  p_growth DECIMAL,
  p_month TEXT
)
RETURNS VOID AS $$
BEGIN
  INSERT INTO public.user_stats (user_id, max_monthly_net_worth_growth, max_monthly_net_worth_growth_month)
  VALUES (p_user_id, p_growth, p_month)
  ON CONFLICT (user_id) DO UPDATE
  SET
    max_monthly_net_worth_growth = GREATEST(
      COALESCE(user_stats.max_monthly_net_worth_growth, 0),
      EXCLUDED.max_monthly_net_worth_growth
    ),
    max_monthly_net_worth_growth_month = CASE
      WHEN EXCLUDED.max_monthly_net_worth_growth > COALESCE(user_stats.max_monthly_net_worth_growth, 0)
      THEN EXCLUDED.max_monthly_net_worth_growth_month
      ELSE user_stats.max_monthly_net_worth_growth_month
    END,
    updated_at = NOW();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION update_user_stats_net_worth_growth(UUID, DECIMAL, TEXT) TO authenticated;

COMMENT ON FUNCTION update_user_stats_net_worth_growth IS
  'Updates user stats with net worth growth. Called client-side after calculating growth from decrypted data.';

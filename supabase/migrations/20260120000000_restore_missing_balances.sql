-- Restore missing current_balance_encrypted for investment accounts
-- This calculates the native balance (asset quantity) from transaction history

-- For each account missing current_balance_encrypted, sum all transactions
WITH account_balances AS (
  SELECT 
    a.id as account_id,
    a.user_id,
    -- Sum inflows (asset_quantity positive when to_account_id matches)
    COALESCE(SUM(
      CASE 
        WHEN t.to_account_id = a.id THEN COALESCE(t.asset_quantity, 0)
        ELSE 0
      END
    ), 0) as total_inflows,
    -- Sum outflows (asset_quantity positive when from_account_id matches)
    COALESCE(SUM(
      CASE 
        WHEN t.from_account_id = a.id THEN COALESCE(t.asset_quantity, 0)
        ELSE 0
      END
    ), 0) as total_outflows
  FROM accounts a
  LEFT JOIN transactions t ON (t.from_account_id = a.id OR t.to_account_id = a.id)
  WHERE a.current_balance_encrypted IS NULL
    AND a.is_active = true
  GROUP BY a.id, a.user_id
)
SELECT 
  account_id,
  user_id,
  (total_inflows - total_outflows) as calculated_balance
FROM account_balances
ORDER BY account_id;

-- Note: This query only calculates the balances, it does not update them
-- The actual update must be done from the application because:
-- 1. Encryption requires the master secret which is not available in the database
-- 2. The encrypted values must be generated client-side using the user's encryption key

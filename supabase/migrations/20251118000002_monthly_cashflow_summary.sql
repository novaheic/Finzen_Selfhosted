-- Create function to get monthly cashflow summary
-- This is used by the "By Month" sidebar in the cashflow tab to efficiently
-- load all monthly aggregates without fetching full transaction details

CREATE OR REPLACE FUNCTION get_monthly_cashflow_summary(user_uuid UUID)
RETURNS TABLE (
  month DATE,
  total_in NUMERIC,
  total_out NUMERIC
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    DATE_TRUNC('month', date)::DATE as month,
    COALESCE(SUM(CASE
      WHEN transaction_type = 'inflow'
      THEN COALESCE(fiat_amount, amount, 0)
      ELSE 0
    END), 0) as total_in,
    COALESCE(SUM(CASE
      WHEN transaction_type = 'outflow'
      THEN COALESCE(amount, 0)
      ELSE 0
    END), 0) as total_out
  FROM transactions
  WHERE user_id = user_uuid
    AND LOWER(COALESCE(payee, '')) != 'starting balance'
  GROUP BY DATE_TRUNC('month', date)
  ORDER BY month;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path TO public;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION get_monthly_cashflow_summary(UUID) TO authenticated;

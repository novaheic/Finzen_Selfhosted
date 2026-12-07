-- Migration: Drop unused portfolio_snapshots table
-- Investigation confirmed this table is not used by any frontend code
-- and contains unencrypted sensitive financial data

-- ============================================
-- SAFETY CHECK: Verify no recent data
-- ============================================
DO $$
DECLARE
  recent_count INTEGER;
BEGIN
  -- Check if any snapshots were created in the last 30 days
  SELECT COUNT(*) INTO recent_count
  FROM portfolio_snapshots
  WHERE created_at > NOW() - INTERVAL '30 days';
  
  IF recent_count > 0 THEN
    RAISE EXCEPTION 
      'Found % recent portfolio snapshots (last 30 days). Investigate before dropping this table.', 
      recent_count;
  END IF;
  
  RAISE NOTICE 'Safety check passed: No recent portfolio snapshots found';
END $$;

-- ============================================
-- Drop the table
-- ============================================
DROP TABLE IF EXISTS portfolio_snapshots;

-- ============================================
-- Notes
-- ============================================
-- ✅ Removes unused table with unencrypted sensitive data
-- ✅ Reduces technical debt
-- ⚠️ Keep portfolio_mutations table - it IS actively used by triggers
-- ⚠️ If you need this table in the future, you'll need to recreate it

COMMENT ON TABLE portfolio_mutations IS 
  'Tracks portfolio data mutations for invalidating cached calculations. Used by transaction triggers.';

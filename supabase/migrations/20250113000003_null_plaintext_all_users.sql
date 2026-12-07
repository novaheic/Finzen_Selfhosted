-- Migration: NULL all plaintext fields for ALL users
-- Only NULLs plaintext where encrypted data exists
-- Run 20250113000002_verify_encryption_coverage.sql FIRST!

DO $$
DECLARE
  -- Update counts
  tx_updated int;
  acc_updated int;
  cat_updated int;
  tag_updated int;
  be_updated int;
  nw_updated int;
  cf_updated int;
  
  -- Skipped counts (plaintext exists but no encrypted)
  tx_skipped int;
  acc_skipped int;
  cat_skipped int;
  tag_skipped int;
  be_skipped int;
  nw_skipped int;
  cf_skipped int;
BEGIN
  RAISE NOTICE '====================================';
  RAISE NOTICE 'NULLING PLAINTEXT FIELDS (ALL USERS)';
  RAISE NOTICE '====================================';
  RAISE NOTICE '';
  
  -- ============================================
  -- Ensure columns are nullable
  -- ============================================
  RAISE NOTICE '🔧 Making columns nullable...';
  
  ALTER TABLE transactions ALTER COLUMN amount DROP NOT NULL;
  ALTER TABLE transactions ALTER COLUMN fiat_amount DROP NOT NULL;
  ALTER TABLE budget_entries ALTER COLUMN budgeted_amount DROP NOT NULL;
  ALTER TABLE net_worth_history ALTER COLUMN assets DROP NOT NULL;
  ALTER TABLE net_worth_history ALTER COLUMN debts DROP NOT NULL;
  ALTER TABLE net_worth_history ALTER COLUMN net_worth DROP NOT NULL;
  ALTER TABLE cashflow_checkpoints ALTER COLUMN lots DROP NOT NULL;
  ALTER TABLE cashflow_checkpoints ALTER COLUMN monthly_outflows DROP NOT NULL;
  
  RAISE NOTICE '   ✅ Columns are now nullable';
  RAISE NOTICE '';
  
  -- ============================================
  -- TRANSACTIONS
  -- ============================================
  RAISE NOTICE '📝 Nulling transactions...';
  
  -- Count rows that would be skipped (has plaintext but no encrypted)
  SELECT COUNT(*) INTO tx_skipped
  FROM transactions
  WHERE (amount IS NOT NULL AND amount_encrypted IS NULL)
     OR (fiat_amount IS NOT NULL AND fiat_amount_encrypted IS NULL);
  
  IF tx_skipped > 0 THEN
    RAISE WARNING '   ⚠️  Skipping % transactions with plaintext but no encrypted data', tx_skipped;
  END IF;
  
  -- NULL plaintext only where encrypted exists
  UPDATE transactions
  SET amount = NULL,
      fiat_amount = NULL,
      payee = NULL,
      memo = NULL,
      asset_quantity = NULL
  WHERE (amount IS NOT NULL AND amount_encrypted IS NOT NULL)
     OR (fiat_amount IS NOT NULL AND fiat_amount_encrypted IS NOT NULL)
     OR (payee IS NOT NULL AND payee_encrypted IS NOT NULL)
     OR (memo IS NOT NULL AND memo_encrypted IS NOT NULL)
     OR (asset_quantity IS NOT NULL AND asset_quantity_encrypted IS NOT NULL);
  
  GET DIAGNOSTICS tx_updated = ROW_COUNT;
  RAISE NOTICE '   ✅ Updated % transaction rows', tx_updated;
  RAISE NOTICE '';
  
  -- ============================================
  -- ACCOUNTS
  -- ============================================
  RAISE NOTICE '🏦 Nulling accounts...';
  
  SELECT COUNT(*) INTO acc_skipped
  FROM accounts
  WHERE (name IS NOT NULL AND name_encrypted IS NULL)
     OR (current_balance IS NOT NULL AND current_balance_encrypted IS NULL)
     OR (current_balance_fiat IS NOT NULL AND current_balance_fiat_encrypted IS NULL);
  
  IF acc_skipped > 0 THEN
    RAISE WARNING '   ⚠️  Skipping % accounts with plaintext but no encrypted data', acc_skipped;
  END IF;
  
  UPDATE accounts
  SET name = NULL,
      current_balance = NULL,
      current_balance_fiat = NULL
  WHERE (name IS NOT NULL AND name_encrypted IS NOT NULL)
     OR (current_balance IS NOT NULL AND current_balance_encrypted IS NOT NULL)
     OR (current_balance_fiat IS NOT NULL AND current_balance_fiat_encrypted IS NOT NULL);
  
  GET DIAGNOSTICS acc_updated = ROW_COUNT;
  RAISE NOTICE '   ✅ Updated % account rows', acc_updated;
  RAISE NOTICE '';
  
  -- ============================================
  -- BUDGET CATEGORIES
  -- ============================================
  RAISE NOTICE '📂 Nulling budget categories...';
  
  SELECT COUNT(*) INTO cat_skipped
  FROM budget_categories
  WHERE name IS NOT NULL AND name_encrypted IS NULL;
  
  IF cat_skipped > 0 THEN
    RAISE WARNING '   ⚠️  Skipping % categories with plaintext but no encrypted data', cat_skipped;
  END IF;
  
  UPDATE budget_categories
  SET name = NULL
  WHERE name IS NOT NULL AND name_encrypted IS NOT NULL;
  
  GET DIAGNOSTICS cat_updated = ROW_COUNT;
  RAISE NOTICE '   ✅ Updated % category rows', cat_updated;
  RAISE NOTICE '';
  
  -- ============================================
  -- TRANSACTION TAGS
  -- ============================================
  RAISE NOTICE '🏷️  Nulling transaction tags...';
  
  SELECT COUNT(*) INTO tag_skipped
  FROM transaction_tags
  WHERE tag_name IS NOT NULL AND tag_name_encrypted IS NULL;
  
  IF tag_skipped > 0 THEN
    RAISE WARNING '   ⚠️  Skipping % tags with plaintext but no encrypted data', tag_skipped;
  END IF;
  
  UPDATE transaction_tags
  SET tag_name = NULL
  WHERE tag_name IS NOT NULL AND tag_name_encrypted IS NOT NULL;
  
  GET DIAGNOSTICS tag_updated = ROW_COUNT;
  RAISE NOTICE '   ✅ Updated % tag rows', tag_updated;
  RAISE NOTICE '';
  
  -- ============================================
  -- BUDGET ENTRIES
  -- ============================================
  RAISE NOTICE '💰 Nulling budget entries...';
  
  SELECT COUNT(*) INTO be_skipped
  FROM budget_entries
  WHERE budgeted_amount IS NOT NULL AND budgeted_amount_encrypted IS NULL;
  
  IF be_skipped > 0 THEN
    RAISE NOTICE '   ℹ️  Skipping % old budget entries (no encrypted data)', be_skipped;
  END IF;
  
  UPDATE budget_entries
  SET budgeted_amount = NULL
  WHERE budgeted_amount IS NOT NULL AND budgeted_amount_encrypted IS NOT NULL;
  
  GET DIAGNOSTICS be_updated = ROW_COUNT;
  RAISE NOTICE '   ✅ Updated % budget entry rows', be_updated;
  RAISE NOTICE '';
  
  -- ============================================
  -- NET WORTH HISTORY
  -- ============================================
  RAISE NOTICE '📊 Nulling net worth history...';
  
  SELECT COUNT(*) INTO nw_skipped
  FROM net_worth_history
  WHERE (assets IS NOT NULL AND assets_encrypted IS NULL)
     OR (debts IS NOT NULL AND debts_encrypted IS NULL)
     OR (net_worth IS NOT NULL AND net_worth_encrypted IS NULL);
  
  IF nw_skipped > 0 THEN
    RAISE NOTICE '   ℹ️  Skipping % old net worth snapshots (no encrypted data)', nw_skipped;
  END IF;
  
  UPDATE net_worth_history
  SET assets = NULL,
      debts = NULL,
      net_worth = NULL,
      composition = NULL
  WHERE (assets IS NOT NULL AND assets_encrypted IS NOT NULL)
     OR (debts IS NOT NULL AND debts_encrypted IS NOT NULL)
     OR (net_worth IS NOT NULL AND net_worth_encrypted IS NOT NULL)
     OR (composition IS NOT NULL AND composition_encrypted IS NOT NULL);
  
  GET DIAGNOSTICS nw_updated = ROW_COUNT;
  RAISE NOTICE '   ✅ Updated % net worth rows', nw_updated;
  RAISE NOTICE '';
  
  -- ============================================
  -- CASHFLOW CHECKPOINTS
  -- ============================================
  RAISE NOTICE '💸 Nulling cashflow checkpoints...';
  
  SELECT COUNT(*) INTO cf_skipped
  FROM cashflow_checkpoints
  WHERE (lots IS NOT NULL AND lots_encrypted IS NULL)
     OR (monthly_outflows IS NOT NULL AND monthly_outflows_encrypted IS NULL);
  
  IF cf_skipped > 0 THEN
    RAISE WARNING '   ⚠️  Skipping % checkpoints with plaintext but no encrypted data', cf_skipped;
  END IF;
  
  UPDATE cashflow_checkpoints
  SET lots = NULL,
      monthly_outflows = NULL
  WHERE (lots IS NOT NULL AND lots_encrypted IS NOT NULL)
     OR (monthly_outflows IS NOT NULL AND monthly_outflows_encrypted IS NOT NULL);
  
  GET DIAGNOSTICS cf_updated = ROW_COUNT;
  RAISE NOTICE '   ✅ Updated % checkpoint rows', cf_updated;
  RAISE NOTICE '';
  
  -- ============================================
  -- SUMMARY
  -- ============================================
  RAISE NOTICE '====================================';
  RAISE NOTICE '✅ PLAINTEXT NULLING COMPLETE';
  RAISE NOTICE '';
  RAISE NOTICE 'Updated:';
  RAISE NOTICE '  - % transactions', tx_updated;
  RAISE NOTICE '  - % accounts', acc_updated;
  RAISE NOTICE '  - % budget categories', cat_updated;
  RAISE NOTICE '  - % transaction tags', tag_updated;
  RAISE NOTICE '  - % budget entries', be_updated;
  RAISE NOTICE '  - % net worth snapshots', nw_updated;
  RAISE NOTICE '  - % cashflow checkpoints', cf_updated;
  RAISE NOTICE '';
  
  IF tx_skipped + acc_skipped + cat_skipped + tag_skipped + cf_skipped > 0 THEN
    RAISE WARNING 'Skipped rows (missing encryption):';
    IF tx_skipped > 0 THEN RAISE WARNING '  - % transactions', tx_skipped; END IF;
    IF acc_skipped > 0 THEN RAISE WARNING '  - % accounts', acc_skipped; END IF;
    IF cat_skipped > 0 THEN RAISE WARNING '  - % categories', cat_skipped; END IF;
    IF tag_skipped > 0 THEN RAISE WARNING '  - % tags', tag_skipped; END IF;
    IF cf_skipped > 0 THEN RAISE WARNING '  - % checkpoints', cf_skipped; END IF;
    RAISE NOTICE '';
    RAISE NOTICE '⚠️  Review skipped rows - may need backfill';
  END IF;
  
  RAISE NOTICE '';
  RAISE NOTICE '📝 Next steps:';
  RAISE NOTICE '  1. Test app thoroughly for 1-2 weeks';
  RAISE NOTICE '  2. Monitor for any decryption errors';
  RAISE NOTICE '  3. Run 20250113000004_drop_plaintext_columns.sql';
  RAISE NOTICE '====================================';
END $$;

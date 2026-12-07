-- Migration: Verify encryption coverage across all tables
-- This is a READ-ONLY safety check before NULLing plaintext fields
-- Run this first to identify any gaps in encryption coverage

DO $$
DECLARE
  -- Transactions
  tx_total int;
  tx_amount_enc int;
  tx_fiat_enc int;
  tx_payee_enc int;
  tx_memo_enc int;
  tx_asset_qty_enc int;
  
  -- Accounts
  acc_total int;
  acc_name_enc int;
  acc_balance_enc int;
  acc_balance_fiat_enc int;
  
  -- Budget Categories
  cat_total int;
  cat_name_enc int;
  
  -- Transaction Tags
  tag_total int;
  tag_name_enc int;
  
  -- Budget Entries
  be_total int;
  be_amount_enc int;
  
  -- Net Worth History
  nw_total int;
  nw_assets_enc int;
  nw_debts_enc int;
  nw_networth_enc int;
  nw_comp_enc int;
  
  -- Cashflow Checkpoints
  cf_total int;
  cf_lots_enc int;
  cf_outflows_enc int;
  
  has_issues boolean := false;
BEGIN
  RAISE NOTICE '====================================';
  RAISE NOTICE 'ENCRYPTION COVERAGE VERIFICATION';
  RAISE NOTICE '====================================';
  RAISE NOTICE '';
  
  -- ============================================
  -- TRANSACTIONS
  -- ============================================
  SELECT COUNT(*) INTO tx_total FROM transactions;
  SELECT COUNT(*) INTO tx_amount_enc FROM transactions WHERE amount_encrypted IS NOT NULL;
  SELECT COUNT(*) INTO tx_fiat_enc FROM transactions WHERE fiat_amount_encrypted IS NOT NULL;
  SELECT COUNT(*) INTO tx_payee_enc FROM transactions WHERE payee IS NULL OR payee_encrypted IS NOT NULL;
  SELECT COUNT(*) INTO tx_memo_enc FROM transactions WHERE memo IS NULL OR memo_encrypted IS NOT NULL;
  SELECT COUNT(*) INTO tx_asset_qty_enc FROM transactions WHERE asset_quantity IS NULL OR asset_quantity_encrypted IS NOT NULL;
  
  RAISE NOTICE '📝 TRANSACTIONS (% total)', tx_total;
  RAISE NOTICE '   amount_encrypted:         % / % (%.1f%%)', tx_amount_enc, tx_total, (tx_amount_enc::float / NULLIF(tx_total, 0) * 100);
  RAISE NOTICE '   fiat_amount_encrypted:    % / % (%.1f%%)', tx_fiat_enc, tx_total, (tx_fiat_enc::float / NULLIF(tx_total, 0) * 100);
  RAISE NOTICE '   payee_encrypted:          % / % (%.1f%%)', tx_payee_enc, tx_total, (tx_payee_enc::float / NULLIF(tx_total, 0) * 100);
  RAISE NOTICE '   memo_encrypted:           % / % (%.1f%%)', tx_memo_enc, tx_total, (tx_memo_enc::float / NULLIF(tx_total, 0) * 100);
  RAISE NOTICE '   asset_quantity_encrypted: % / % (%.1f%%)', tx_asset_qty_enc, tx_total, (tx_asset_qty_enc::float / NULLIF(tx_total, 0) * 100);
  
  IF tx_amount_enc < tx_total OR tx_fiat_enc < tx_total THEN
    RAISE WARNING '   ⚠️  Some transactions missing encryption!';
    has_issues := true;
  END IF;
  RAISE NOTICE '';
  
  -- ============================================
  -- ACCOUNTS
  -- ============================================
  SELECT COUNT(*) INTO acc_total FROM accounts;
  SELECT COUNT(*) INTO acc_name_enc FROM accounts WHERE name_encrypted IS NOT NULL;
  SELECT COUNT(*) INTO acc_balance_enc FROM accounts WHERE current_balance_encrypted IS NOT NULL;
  SELECT COUNT(*) INTO acc_balance_fiat_enc FROM accounts WHERE current_balance_fiat_encrypted IS NOT NULL;
  
  RAISE NOTICE '🏦 ACCOUNTS (% total)', acc_total;
  RAISE NOTICE '   name_encrypted:                  % / % (%.1f%%)', acc_name_enc, acc_total, (acc_name_enc::float / NULLIF(acc_total, 0) * 100);
  RAISE NOTICE '   current_balance_encrypted:       % / % (%.1f%%)', acc_balance_enc, acc_total, (acc_balance_enc::float / NULLIF(acc_total, 0) * 100);
  RAISE NOTICE '   current_balance_fiat_encrypted:  % / % (%.1f%%)', acc_balance_fiat_enc, acc_total, (acc_balance_fiat_enc::float / NULLIF(acc_total, 0) * 100);
  
  IF acc_name_enc < acc_total OR acc_balance_enc < acc_total OR acc_balance_fiat_enc < acc_total THEN
    RAISE WARNING '   ⚠️  Some accounts missing encryption!';
    has_issues := true;
  END IF;
  RAISE NOTICE '';
  
  -- ============================================
  -- BUDGET CATEGORIES
  -- ============================================
  SELECT COUNT(*) INTO cat_total FROM budget_categories;
  SELECT COUNT(*) INTO cat_name_enc FROM budget_categories WHERE name_encrypted IS NOT NULL;
  
  RAISE NOTICE '📂 BUDGET CATEGORIES (% total)', cat_total;
  RAISE NOTICE '   name_encrypted: % / % (%.1f%%)', cat_name_enc, cat_total, (cat_name_enc::float / NULLIF(cat_total, 0) * 100);
  
  IF cat_name_enc < cat_total THEN
    RAISE WARNING '   ⚠️  Some categories missing encryption!';
    has_issues := true;
  END IF;
  RAISE NOTICE '';
  
  -- ============================================
  -- TRANSACTION TAGS
  -- ============================================
  SELECT COUNT(*) INTO tag_total FROM transaction_tags;
  SELECT COUNT(*) INTO tag_name_enc FROM transaction_tags WHERE tag_name_encrypted IS NOT NULL;
  
  RAISE NOTICE '🏷️  TRANSACTION TAGS (% total)', tag_total;
  RAISE NOTICE '   tag_name_encrypted: % / % (%.1f%%)', tag_name_enc, tag_total, (tag_name_enc::float / NULLIF(tag_total, 0) * 100);
  
  IF tag_name_enc < tag_total THEN
    RAISE WARNING '   ⚠️  Some tags missing encryption!';
    has_issues := true;
  END IF;
  RAISE NOTICE '';
  
  -- ============================================
  -- BUDGET ENTRIES
  -- ============================================
  SELECT COUNT(*) INTO be_total FROM budget_entries;
  SELECT COUNT(*) INTO be_amount_enc FROM budget_entries WHERE budgeted_amount_encrypted IS NOT NULL;
  
  RAISE NOTICE '💰 BUDGET ENTRIES (% total)', be_total;
  RAISE NOTICE '   budgeted_amount_encrypted: % / % (%.1f%%)', be_amount_enc, be_total, (be_amount_enc::float / NULLIF(be_total, 0) * 100);
  
  IF be_amount_enc < be_total THEN
    RAISE WARNING '   ⚠️  Some budget entries missing encryption (old data OK)';
  END IF;
  RAISE NOTICE '';
  
  -- ============================================
  -- NET WORTH HISTORY
  -- ============================================
  SELECT COUNT(*) INTO nw_total FROM net_worth_history;
  SELECT COUNT(*) INTO nw_assets_enc FROM net_worth_history WHERE assets_encrypted IS NOT NULL;
  SELECT COUNT(*) INTO nw_debts_enc FROM net_worth_history WHERE debts_encrypted IS NOT NULL;
  SELECT COUNT(*) INTO nw_networth_enc FROM net_worth_history WHERE net_worth_encrypted IS NOT NULL;
  SELECT COUNT(*) INTO nw_comp_enc FROM net_worth_history WHERE composition IS NULL OR composition_encrypted IS NOT NULL;
  
  RAISE NOTICE '📊 NET WORTH HISTORY (% total)', nw_total;
  RAISE NOTICE '   assets_encrypted:     % / % (%.1f%%)', nw_assets_enc, nw_total, (nw_assets_enc::float / NULLIF(nw_total, 0) * 100);
  RAISE NOTICE '   debts_encrypted:      % / % (%.1f%%)', nw_debts_enc, nw_total, (nw_debts_enc::float / NULLIF(nw_total, 0) * 100);
  RAISE NOTICE '   net_worth_encrypted:  % / % (%.1f%%)', nw_networth_enc, nw_total, (nw_networth_enc::float / NULLIF(nw_total, 0) * 100);
  RAISE NOTICE '   composition_encrypted: % / % (%.1f%%)', nw_comp_enc, nw_total, (nw_comp_enc::float / NULLIF(nw_total, 0) * 100);
  
  IF nw_assets_enc < nw_total THEN
    RAISE WARNING '   ⚠️  Some net worth snapshots missing encryption (old data OK)';
  END IF;
  RAISE NOTICE '';
  
  -- ============================================
  -- CASHFLOW CHECKPOINTS
  -- ============================================
  SELECT COUNT(*) INTO cf_total FROM cashflow_checkpoints;
  SELECT COUNT(*) INTO cf_lots_enc FROM cashflow_checkpoints WHERE lots IS NULL OR lots_encrypted IS NOT NULL;
  SELECT COUNT(*) INTO cf_outflows_enc FROM cashflow_checkpoints WHERE monthly_outflows IS NULL OR monthly_outflows_encrypted IS NOT NULL;
  
  RAISE NOTICE '💸 CASHFLOW CHECKPOINTS (% total)', cf_total;
  RAISE NOTICE '   lots_encrypted:             % / % (%.1f%%)', cf_lots_enc, cf_total, (cf_lots_enc::float / NULLIF(cf_total, 0) * 100);
  RAISE NOTICE '   monthly_outflows_encrypted: % / % (%.1f%%)', cf_outflows_enc, cf_total, (cf_outflows_enc::float / NULLIF(cf_total, 0) * 100);
  
  IF cf_lots_enc < cf_total THEN
    RAISE WARNING '   ⚠️  Some cashflow checkpoints missing encryption!';
    has_issues := true;
  END IF;
  RAISE NOTICE '';
  
  -- ============================================
  -- SUMMARY
  -- ============================================
  RAISE NOTICE '====================================';
  IF has_issues THEN
    RAISE NOTICE '❌ ISSUES FOUND - Review warnings above';
    RAISE NOTICE '   Run backfill script before proceeding!';
  ELSE
    RAISE NOTICE '✅ ALL CRITICAL DATA ENCRYPTED';
    RAISE NOTICE '   Safe to proceed with NULL migration';
  END IF;
  RAISE NOTICE '====================================';
END $$;

/**
 * Selective field loading for transaction queries
 * Only fetch the fields you need to minimize network transfer
 */

/**
 * Minimal fields for transaction lists (dashboard, transaction view)
 * Excludes heavy fields like memo, notes that aren't shown in list view
 * Includes encrypted fields for decryption
 */
export const TRANSACTION_LIST_FIELDS = `
  id,
  user_id,
  date,
  transaction_type,
  is_starred,
  is_cleared,
  budget_category_id,
  from_account_id,
  to_account_id,
  created_at,
  updated_at,
  amount_encrypted,
  fiat_amount_encrypted,
  payee_encrypted,
  asset_quantity_encrypted,
  from_account:accounts!from_account_id(name_encrypted, account_type_id),
  to_account:accounts!to_account_id(name_encrypted, account_type_id),
  budget_category:budget_categories!budget_category_id(id, name_encrypted)
`.trim()

/**
 * Full fields for transaction detail/edit views
 * Includes all fields including memo, notes
 */
export const TRANSACTION_FULL_FIELDS = `
  id,
  user_id,
  date,
  transaction_type,
  is_starred,
  is_cleared,
  budget_category_id,
  from_account_id,
  to_account_id,
  currency_code,
  asset_symbol,
  asset_price,
  created_at,
  updated_at,
  amount_encrypted,
  fiat_amount_encrypted,
  payee_encrypted,
  memo_encrypted,
  asset_quantity_encrypted,
  payee_hash,
  from_account:accounts!from_account_id(name_encrypted, account_type_id),
  to_account:accounts!to_account_id(name_encrypted, account_type_id),
  budget_category:budget_categories!budget_category_id(id, name_encrypted)
`.trim()

/**
 * Minimal fields for calculations (TIA, charts)
 * Only amount, date, category - no joins
 * Includes encrypted fields for decryption
 */
export const TRANSACTION_CALC_FIELDS = `
  id,
  date,
  transaction_type,
  budget_category_id,
  from_account_id,
  to_account_id,
  created_at,
  amount_encrypted,
  fiat_amount_encrypted,
  asset_quantity_encrypted
`.trim()

/**
 * Fields with account type info for cashflow calculations
 * Needed to determine on-budget vs off-budget
 * Includes encrypted fields for decryption
 */
export const TRANSACTION_CASHFLOW_FIELDS = `
  id,
  date,
  budget_category_id,
  transaction_type,
  from_account_id,
  to_account_id,
  amount_encrypted,
  fiat_amount_encrypted,
  from_account:accounts!from_account_id(account_type_id),
  to_account:accounts!to_account_id(account_type_id)
`.trim()

/**
 * Minimal fields for account balance calculations
 * Only what's needed to update balances
 * Includes encrypted fields for decryption
 */
export const TRANSACTION_BALANCE_FIELDS = `
  id,
  date,
  transaction_type,
  from_account_id,
  to_account_id,
  created_at,
  amount_encrypted,
  fiat_amount_encrypted,
  asset_quantity_encrypted
`.trim()

/**
 * Minimal fields for investment/net-worth realtime calculations
 * Used by NetWorthRealtimeChart to build historical holdings
 * Includes encrypted fields for decryption
 */
export const TRANSACTION_REALTIME_FIELDS = `
  id,
  created_at,
  transaction_type,
  from_account_id,
  to_account_id,
  asset_quantity_encrypted
`.trim()

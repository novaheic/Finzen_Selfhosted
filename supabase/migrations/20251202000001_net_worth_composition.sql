-- Migration: Add composition JSONB field to net_worth_history
-- Purpose: Store breakdown of net worth (investments vs cash, by asset class)
-- This enables consistent P/L calculations between Net Worth chart and Portfolio Performance

-- Add the composition column
ALTER TABLE net_worth_history 
ADD COLUMN IF NOT EXISTS composition JSONB DEFAULT NULL;

-- Add comment describing the structure
COMMENT ON COLUMN net_worth_history.composition IS 
'Breakdown of net worth at month end. Structure:
{
  "investments": 145000.00,  -- Total investment accounts (stocks, crypto, commodities, forex)
  "cash": 16000.00,          -- Total cash accounts (on_budget, off_budget_main_currency)
  "by_class": {
    "stocks": 8700.00,
    "crypto": 134000.00,
    "commodities": 2300.00,
    "forex": 0.00
  }
}';


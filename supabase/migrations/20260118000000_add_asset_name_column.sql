-- Add asset_name column to accounts table for storing full stock/ETF names
-- e.g., "Apple Inc." for AAPL, "Tesla, Inc." for TSLA

ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS asset_name TEXT;

-- Add a comment explaining the column's purpose
COMMENT ON COLUMN public.accounts.asset_name IS 'Full name of the asset (e.g., "Apple Inc." for stocks). Used for display purposes alongside asset_symbol.';

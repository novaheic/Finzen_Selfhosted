-- Migration: Make plaintext columns nullable for encrypted-only mode
-- This allows users in encrypted-only mode to skip writing plaintext data

-- Accounts: make name and balance columns nullable
ALTER TABLE public.accounts
  ALTER COLUMN name DROP NOT NULL;

DO $$
BEGIN
  -- Balance columns may already be nullable
  BEGIN
    ALTER TABLE public.accounts ALTER COLUMN current_balance DROP NOT NULL;
  EXCEPTION WHEN others THEN NULL;
  END;

  BEGIN
    ALTER TABLE public.accounts ALTER COLUMN current_balance_fiat DROP NOT NULL;
  EXCEPTION WHEN others THEN NULL;
  END;
END $$;

-- Budget categories: make name nullable
ALTER TABLE public.budget_categories
  ALTER COLUMN name DROP NOT NULL;

-- Transaction tags: make tag_name nullable
ALTER TABLE public.transaction_tags
  ALTER COLUMN tag_name DROP NOT NULL;

-- Transactions: make amount, fiat_amount, payee, memo, asset_quantity nullable
-- (most of these are likely already nullable, but ensure they are)
ALTER TABLE public.transactions
  ALTER COLUMN amount DROP NOT NULL;

-- Note: fiat_amount, payee, memo, asset_quantity are likely already nullable
-- but we'll ensure they are for completeness
DO $$
BEGIN
  -- These may already be nullable, so we use exception handling
  BEGIN
    ALTER TABLE public.transactions ALTER COLUMN fiat_amount DROP NOT NULL;
  EXCEPTION WHEN others THEN NULL;
  END;

  BEGIN
    ALTER TABLE public.transactions ALTER COLUMN payee DROP NOT NULL;
  EXCEPTION WHEN others THEN NULL;
  END;

  BEGIN
    ALTER TABLE public.transactions ALTER COLUMN memo DROP NOT NULL;
  EXCEPTION WHEN others THEN NULL;
  END;

  BEGIN
    ALTER TABLE public.transactions ALTER COLUMN asset_quantity DROP NOT NULL;
  EXCEPTION WHEN others THEN NULL;
  END;
END $$;

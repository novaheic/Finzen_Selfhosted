-- Add encrypted composition column to net_worth_history
-- The composition field contains portfolio breakdown (investments, cash, by asset class)

ALTER TABLE public.net_worth_history
  ADD COLUMN IF NOT EXISTS composition_encrypted TEXT;

COMMENT ON COLUMN public.net_worth_history.composition_encrypted IS 
  'AES-256-GCM encrypted composition JSONB (base64). Contains portfolio breakdown: investments, cash, and by_class (stocks, crypto, commodities, forex)';

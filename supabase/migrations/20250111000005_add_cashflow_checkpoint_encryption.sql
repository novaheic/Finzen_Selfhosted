-- Migration: Add encrypted columns for cashflow checkpoints
-- This allows encryption of sensitive FIFO lots and monthly outflow data

-- ============================================
-- Add encrypted columns
-- ============================================
ALTER TABLE public.cashflow_checkpoints
  ADD COLUMN IF NOT EXISTS lots_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS monthly_outflows_encrypted TEXT;

-- ============================================
-- Add comments explaining these columns
-- ============================================
COMMENT ON COLUMN public.cashflow_checkpoints.lots_encrypted 
  IS 'AES-256-GCM encrypted lots JSONB (base64)';
COMMENT ON COLUMN public.cashflow_checkpoints.monthly_outflows_encrypted 
  IS 'AES-256-GCM encrypted monthly_outflows JSONB (base64)';

-- ============================================
-- Notes
-- ============================================
-- No indexes needed - we always fetch by user_id which already has an index
-- Plaintext columns (lots, monthly_outflows) remain for dual-write period
-- Will be dropped in future migration after all users are encrypted-only

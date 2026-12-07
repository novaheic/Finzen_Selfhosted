-- Add marketing email opt-in fields to users table
-- These fields track user consent for marketing emails (GDPR compliant)

ALTER TABLE public.users
ADD COLUMN IF NOT EXISTS marketing_opt_in BOOLEAN DEFAULT false NOT NULL,
ADD COLUMN IF NOT EXISTS marketing_opt_in_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS marketing_opt_out_at TIMESTAMPTZ;

-- Add index for efficient querying of opted-in users
CREATE INDEX IF NOT EXISTS idx_users_marketing_opt_in ON public.users(marketing_opt_in) WHERE marketing_opt_in = true;

-- Add comment for documentation
COMMENT ON COLUMN public.users.marketing_opt_in IS 'User consent for marketing emails. Defaults to false (GDPR compliant opt-in).';
COMMENT ON COLUMN public.users.marketing_opt_in_at IS 'Timestamp when user opted in to marketing emails.';
COMMENT ON COLUMN public.users.marketing_opt_out_at IS 'Timestamp when user opted out of marketing emails (for audit trail).';


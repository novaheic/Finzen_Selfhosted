-- Add prefill_source_month column to budget_entries
-- This tracks which month's spending was used to auto-prefill this entry
-- When NULL: entry was manually set by user
-- When set (e.g., '2024-11-01'): entry was auto-created from that month's spending

ALTER TABLE "public"."budget_entries"
ADD COLUMN IF NOT EXISTS "prefill_source_month" VARCHAR(10) DEFAULT NULL;

-- Add comment for documentation
COMMENT ON COLUMN "public"."budget_entries"."prefill_source_month" IS 
'Source month (YYYY-MM-01) if this entry was auto-prefilled from that month''s spending. NULL if manually set by user.';


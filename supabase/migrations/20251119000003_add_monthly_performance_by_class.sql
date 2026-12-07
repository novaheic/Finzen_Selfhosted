-- Add monthly_performance_by_class column to portfolio_snapshots table
-- This stores monthly P/L breakdown by asset class for accurate historical reporting

ALTER TABLE portfolio_snapshots
ADD COLUMN IF NOT EXISTS monthly_performance_by_class JSONB NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN portfolio_snapshots.monthly_performance_by_class IS
'Monthly P/L breakdown by asset class. Structure: [{ monthKey: "2024-01-01T00:00:00.000Z", label: "Jan 2024", stocks?: number, crypto?: number, commodities?: number, forex?: number, real_estate?: number }]';

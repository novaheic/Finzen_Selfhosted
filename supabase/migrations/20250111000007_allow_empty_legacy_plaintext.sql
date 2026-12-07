-- Allow encrypted records to leave their legacy plaintext columns empty.

ALTER TABLE budget_entries ALTER COLUMN budgeted_amount DROP NOT NULL;
ALTER TABLE net_worth_history ALTER COLUMN assets DROP NOT NULL;
ALTER TABLE net_worth_history ALTER COLUMN debts DROP NOT NULL;
ALTER TABLE net_worth_history ALTER COLUMN net_worth DROP NOT NULL;
ALTER TABLE cashflow_checkpoints ALTER COLUMN lots DROP NOT NULL;
ALTER TABLE cashflow_checkpoints ALTER COLUMN monthly_outflows DROP NOT NULL;

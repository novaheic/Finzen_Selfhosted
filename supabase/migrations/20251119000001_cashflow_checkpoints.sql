-- Create cashflow_checkpoints table for incremental TIA and liquidity calculations
-- This allows us to avoid loading all transactions by storing computed state at checkpoints

create table if not exists cashflow_checkpoints (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references auth.users not null unique,
  checkpoint_at timestamptz not null,

  -- FIFO lots state for TIA calculation
  -- Each lot: {category_id: string, amount: number, entry_date: string}
  lots jsonb not null default '[]'::jsonb,

  -- Monthly outflow sums for liquidity/avg expenses calculation
  -- Format: {"2024-01": 1500.50, "2024-02": 1800.75, ...}
  monthly_outflows jsonb not null default '{}'::jsonb,

  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Index for fast user lookup
create index if not exists idx_cashflow_checkpoints_user_id
  on cashflow_checkpoints(user_id);

-- Enable RLS
alter table cashflow_checkpoints enable row level security;

-- RLS policies
create policy "Users can view own cashflow checkpoints"
  on cashflow_checkpoints for select
  using (auth.uid() = user_id);

create policy "Users can insert own cashflow checkpoints"
  on cashflow_checkpoints for insert
  with check (auth.uid() = user_id);

create policy "Users can update own cashflow checkpoints"
  on cashflow_checkpoints for update
  using (auth.uid() = user_id);

create policy "Users can delete own cashflow checkpoints"
  on cashflow_checkpoints for delete
  using (auth.uid() = user_id);

-- Function to update the updated_at timestamp
create or replace function update_cashflow_checkpoint_timestamp()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

-- Trigger to auto-update updated_at
create trigger update_cashflow_checkpoint_timestamp
  before update on cashflow_checkpoints
  for each row
  execute function update_cashflow_checkpoint_timestamp();

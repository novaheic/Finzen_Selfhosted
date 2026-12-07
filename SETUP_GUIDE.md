# Finzen Setup Guide

This guide will help you get Finzen running on your local development environment.

## Prerequisites

- **Node.js** (v18 or higher) - [Download here](https://nodejs.org/)
- **npm** (v9 or higher) - Comes with Node.js
- **Git** - [Download here](https://git-scm.com/)
- **Supabase account** - [Sign up here](https://supabase.com/)

## Step 1: Clone the Repository

```bash
git clone [your-repository-url]
cd finzen
```

## Step 2: Install Dependencies

```bash
npm install
```

This will install all the necessary packages including:
- Vue 3 with TypeScript
- Tailwind CSS for styling
- Supabase client for database and auth
- Vue Router and Pinia for routing and state management
- Development tools (Vite, ESLint, Prettier)

## Step 3: Set Up Supabase

### Create a New Supabase Project

1. Go to [supabase.com](https://supabase.com/) and create a new project
2. Choose a name (e.g., "finzen-dev")
3. Choose a database password and region
4. Wait for the project to be created

### Get Your Project Credentials

1. In your Supabase dashboard, go to **Settings > API**
2. Copy your **Project URL** and **anon public** key

### Set Up Environment Variables

1. Copy the environment template:
   ```bash
   cp .env.local.example .env.local
   ```

2. Edit `.env.local` and add your Supabase credentials:
   ```env
   VITE_SUPABASE_URL=your_supabase_project_url
   VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
   ```

### Optional: Analytics Setup (Production Only)

Finzen uses [Umami](https://umami.is) for privacy-friendly analytics tracking.

**For Production Deployment:**

1. Log into your Umami account at [umami.is](https://umami.is) or your self-hosted instance
2. Click **"Add website"**
3. Enter your website details:
   - **Name**: Finzen (or your app name)
   - **Domain**: yourdomain.com
   - **Timezone**: Your timezone
4. Click **"Save"** and copy the **Website ID** from the tracking code
5. In your production hosting platform (Netlify, Vercel, etc.), add these environment variables:
   ```env
   VITE_UMAMI_WEBSITE_ID=your-website-id-here
   VITE_UMAMI_HOST=https://cloud.umami.is
   ```
   (If self-hosting Umami, use your own host URL)

**What Gets Tracked:**
- Page views (automatic)
- User login events
- User registration events
- Location (country/region via IP)
- Referrer sources
- Device type and browser

**Privacy Note**: Umami is GDPR-compliant, doesn't use cookies, and all data is anonymized. No tracking occurs in local development.

## Step 4: Set Up the Database Schema

1. In your Supabase dashboard, go to the **SQL Editor**
2. Create a new query and run the following SQL to set up the initial schema:

```sql
-- Enable Row Level Security
ALTER DATABASE postgres SET "app.jwt_secret" TO 'your-jwt-secret';

-- Create custom types
CREATE TYPE account_category AS ENUM (
  'on_budget',
  'off_budget_main_currency', 
  'stocks',
  'crypto',
  'commodities',
  'real_estate',
  'forex',
  'other'
);

CREATE TYPE transaction_type AS ENUM ('inflow', 'outflow', 'transfer', 'investment');

-- Create users table (extends auth.users)
CREATE TABLE public.users (
  id UUID PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  primary_currency TEXT DEFAULT 'USD' NOT NULL,
  timezone TEXT DEFAULT 'UTC',
  settings JSONB DEFAULT '{}'::jsonb
);

-- Enable RLS on users table
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can only access their own data" ON public.users
  FOR ALL USING (auth.uid() = id);

-- Create account_types table
CREATE TABLE public.account_types (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category account_category NOT NULL,
  affects_budget BOOLEAN NOT NULL DEFAULT false,
  supports_multi_currency BOOLEAN NOT NULL DEFAULT false
);

-- Insert default account types
INSERT INTO public.account_types VALUES
  ('cash', 'Cash', 'on_budget', true, false),
  ('checking', 'Checking Account', 'on_budget', true, false),
  ('credit_card', 'Credit Card', 'on_budget', true, false),
  ('savings', 'Savings Account', 'off_budget_main_currency', false, false),
  ('stocks', 'Stocks & ETFs', 'stocks', false, true),
  ('crypto', 'Cryptocurrency', 'crypto', false, true),
  ('commodities', 'Commodities', 'commodities', false, true),
  ('real_estate', 'Real Estate', 'real_estate', false, true),
  ('forex', 'Foreign Exchange', 'forex', false, true),
  ('other', 'Other Assets', 'other', false, true);

-- Create currencies table
CREATE TABLE public.currencies (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  symbol TEXT NOT NULL,
  decimal_places INTEGER NOT NULL DEFAULT 2
);

-- Insert common currencies
INSERT INTO public.currencies VALUES
  ('USD', 'US Dollar', '$', 2),
  ('EUR', 'Euro', '€', 2),
  ('GBP', 'British Pound', '£', 2),
  ('JPY', 'Japanese Yen', '¥', 0),
  ('CAD', 'Canadian Dollar', 'C$', 2),
  ('AUD', 'Australian Dollar', 'A$', 2),
  ('CHF', 'Swiss Franc', 'CHF', 2),
  ('BTC', 'Bitcoin', '₿', 8),
  ('ETH', 'Ethereum', 'Ξ', 8);

CREATE TABLE public.accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  account_type_id TEXT NOT NULL REFERENCES public.account_types(id),
  currency_code TEXT NOT NULL DEFAULT 'USD',
  asset_symbol TEXT,
  current_balance DECIMAL(20, 8) DEFAULT 0,
  current_balance_fiat DECIMAL(15, 2) DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  
  -- Note: Uniqueness is enforced via partial unique indexes on active accounts (below)
);

-- Enable RLS and create policies for accounts
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can only access their accounts" ON public.accounts
  FOR ALL USING (auth.uid() = user_id);

CREATE INDEX idx_accounts_user_id ON public.accounts(user_id);
CREATE INDEX idx_accounts_type ON public.accounts(account_type_id);

-- Uniqueness only for active accounts (allows reusing old names after deletion)
CREATE UNIQUE INDEX IF NOT EXISTS unique_user_account_without_asset 
ON public.accounts (user_id, name, account_type_id, currency_code) 
WHERE asset_symbol IS NULL AND is_active = true;

CREATE UNIQUE INDEX IF NOT EXISTS unique_user_account_with_asset 
ON public.accounts (user_id, name, account_type_id, currency_code, asset_symbol) 
WHERE asset_symbol IS NOT NULL AND is_active = true;

-- Create budget_categories table
CREATE TABLE public.budget_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  parent_id UUID REFERENCES public.budget_categories(id),
  sort_order INTEGER DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  
  CONSTRAINT unique_user_category_name UNIQUE(user_id, name, parent_id)
);

-- Enable RLS for budget categories
ALTER TABLE public.budget_categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can only access their budget categories" ON public.budget_categories
  FOR ALL USING (auth.uid() = user_id);

CREATE INDEX idx_budget_categories_user ON public.budget_categories(user_id);
CREATE INDEX idx_budget_categories_parent ON public.budget_categories(parent_id);

-- More tables will be added as we build features...
```

3. Run this SQL in your Supabase SQL Editor

## Step 5: Start the Development Server

```bash
npm run dev
```

Your application will be available at `http://localhost:3000`

## Step 6: Verify Setup

1. Open your browser to `http://localhost:3000`
2. You should see the Finzen interface (even though it's mostly placeholder content for now)
3. Check the browser console for any errors

## Development Commands

```bash
# Start development server
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview

# Run type checking
npm run type-check

# Run linting
npm run lint

# Run tests
npm run test

# Format code
npm run format
```

## Project Structure

```
finzen/
├── src/
│   ├── components/          # Reusable Vue components
│   ├── views/              # Page components
│   ├── composables/        # Vue composition functions
│   ├── types/              # TypeScript definitions
│   ├── stores/             # Pinia state management
│   ├── utils/              # Helper functions
│   ├── assets/             # Static assets
│   └── router/             # Vue Router configuration
├── public/                 # Public assets
├── docs/                   # Documentation
└── [config files]         # Various configuration files
```

## Account Creation Flow (MVP)

When adding a new account, users:
- Enter a custom name
- Select an account type (On-Budget, Off-Budget, Stocks, Crypto, Commodities, Real-Estate, Forex, Other)
- Choose a currency or asset symbol (logic depends on account type)
- Enter a starting balance (default 0.00)

- On/Off-Budget: Currency is always user's main currency
- Stocks: Select ticker, currency set to trading currency
- Crypto: Select asset, currency set to asset symbol
- Commodities: Select commodity/unit
- Real-Estate: Any currency (default main)
- Forex: Any fiat currency except main
- Other: Any currency or asset symbol

Accounts can be renamed at any time. Multiple accounts of the same type/currency/asset are allowed.

## Next Steps

Once you have the basic setup running:

1. **Authentication**: Implement user registration and login
2. **Account Management**: Create accounts for tracking finances
3. **Transaction Entry**: Build the transaction input system
4. **Budget Creation**: Implement the budgeting features
5. **Dashboard**: Add charts and financial summaries

## Troubleshooting

### Common Issues

**"Cannot find module" errors:**
- Make sure you've run `npm install`
- Check that your `node_modules` directory exists

**Supabase connection errors:**
- Verify your `.env.local` file has the correct credentials
- Check that your Supabase project is active

**Build/compilation errors:**
- Run `npm run type-check` to see TypeScript errors
- Make sure you're using Node.js v18 or higher

**Port already in use:**
- Change the port in `vite.config.ts` or stop other services using port 3000

### Getting Help

- Check the main [README.md](./README.md) for project overview
- Review [TECHNICAL_ARCHITECTURE.md](./TECHNICAL_ARCHITECTURE.md) for implementation details
- Look at [.cursorrules](./.cursorrules) for development context
- Check the [types](./src/types/) directory for data model definitions

## 📋 Complete Database Setup (updated 05.10.2025)

The setup guide above covers the basic schema, but for a **production-ready installation**, you need to run additional SQL files in this order:

### 1. Base Schema
Run `supabase_setup.sql` first - this contains all core tables, types, and RLS policies.

### 2. Price Hub System (Required for Investment Tracking)

Run these SQL files in order:

```bash
# In Supabase SQL Editor:
# 1. Price tables and indexes
supabase/price_hub.sql

# 2. Rollup functions (minute → hourly → daily)
supabase/rollup_functions.sql

# 3. Net worth history tracking
supabase/net_worth_history.sql
```

After running the SQL files, **schedule the rollup cron jobs**:

```sql
-- Schedule hourly rollup (runs at :05 every hour)
SELECT cron.schedule(
  'rollup-hourly-prices',
  '5 * * * *',
  'SELECT rollup_hourly_prices();'
);

-- Schedule daily rollup (runs at 00:10 every day)
SELECT cron.schedule(
  'rollup-daily-prices',
  '10 0 * * *',
  'SELECT rollup_daily_prices();'
);

-- Verify jobs are scheduled
SELECT * FROM cron.job ORDER BY jobname;
```

### 3. Deploy Edge Functions

Deploy the price-hub edge function (fetches real-time prices every minute):

```bash
cd supabase/functions
supabase functions deploy price-hub
```

Then schedule it to run every minute in Supabase Dashboard (Database → Cron Jobs):

```sql
SELECT cron.schedule(
  'invoke-price-hub-every-minute',
  '* * * * *',
  $$
  SELECT net.http_post(
    (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/price-hub',
    '{}'::jsonb,
    '{}'::jsonb,
    jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'anon_key'),
      'apikey', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'anon_key')
    ),
    10000
  );
  $$
);
```

### 4. Additional Features (Optional)

```bash
# Budget entries table (if not in main setup)
supabase/budget.sql

# Transactions with tags
supabase/transactions.sql

# Achievements system
supabase/achievements.sql
```

### 5. Verify Everything Works

Check that your systems are running:

```sql
-- Check cron jobs
SELECT jobname, schedule, active FROM cron.job ORDER BY jobname;

-- Check recent price data
SELECT asset_type, symbol, COUNT(*) as records,
       MAX(bucket) as latest_price
FROM price_history_minute
GROUP BY asset_type, symbol;

-- Check rollup data
SELECT COUNT(*) as hourly_records FROM price_history_hourly;
SELECT COUNT(*) as daily_records FROM price_history_daily;
```

## 📊 Dependencies Status

Current stack (as of October 2025):
- **Vue 3.4** ✅ with Composition API
- **Supabase JS 2.52** ✅ 
- **Chart.js 4.5** ✅ with vue-chartjs 5.3
- **Tailwind CSS 3.4** ✅
- **TypeScript 5.3** ✅
- **Vite 5.4** ✅


---

**Happy coding! 🚀** 
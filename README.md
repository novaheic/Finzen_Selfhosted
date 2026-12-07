# Finzen Selfhosted

**Financial clarity, beautifully visualized. Comprehensive budgeting and portfolio tracking for mindful money management.**

Complete budgeting, cash-flow tracking, and portfolio management with detailed statistics.

## 🎯 Vision

Finzen helps users take complete control of their financial life by combining:
- **Zero-based budgeting** for intentional spending
- **Portfolio tracking** for investments across all asset classes
- **Cash flow analysis** for financial health insights
- **Real-time data entry** optimized for speed and efficiency

## Status

This repository starts from the Finzen application source. The packaged self-hosted installer, backup automation, and hosted-history import are still in development. Use a separate development database with sample data while evaluating it. See the [self-hosting plan](docs/self-hosting-plan.md) for milestones and test results.

## 📱 Platform Strategy

- **Primary**: Desktop web application (responsive design)
- **Mobile**: Simplified transaction entry form (not full app)
- **Future**: Native mobile companion app

## 🏗️ Tech Stack

### Frontend
- **Vue 3** with Composition API
- **TypeScript** for type safety
- **Tailwind CSS** for styling
- **Vite** for build tooling
- **Chart.js** v4.5.0 + **vue-chartjs** v5.3.2 for data visualization
- **chartjs-chart-sankey** v0.14.0 for cashflow Sankey diagrams

### Backend & Database
- **Supabase** (PostgreSQL with built-in auth)
- **Row Level Security** for data isolation
- **Real-time subscriptions** for live updates

## 🧾 Transactions System

**Complete transaction management with smart tagging and real-time updates**

### Transaction Types & Logic

#### **Inflow Transactions** 💰
- **Purpose**: Money entering your accounts (salary, dividends, gifts)
- **Category Display**: Shows "Inflow" in the category column
- **Tag System**: Smart autocomplete for income sources ("Salary", "Freelance", "Dividends")
- **Account Effects**: Increases the selected account balance
- **Investment Accounts**: For stocks/crypto, stores native units + fiat equivalent at current market price

#### **Outflow Transactions** 💸
- **Purpose**: Money leaving your accounts (expenses, purchases)
- **Category Display**: Shows "Outflow: [Category]" (e.g., "Outflow: Other")
- **Tag System**: Smart autocomplete for expense tags ("UberEats", "Gas", "Groceries")
- **Account Effects**: Decreases the selected account balance
- **Investment Accounts**: For stocks/crypto, stores native units + fiat equivalent at current market price

#### **Transfer Transactions** 🔄
- **Purpose**: Moving money between your own accounts
- **Category Display**: Shows "Transfer"
- **Tag Display**: Shows "To: [Destination Account]" (e.g., "To: Savings Account")
- **Account Effects**: Decreases source account, increases destination account
- **Currency Handling**: Supports same-currency transfers with automatic balance updates

### Smart Tag System 🏷️

- **Separate Lists**: Inflow and outflow transactions maintain separate tag histories
- **Auto-Complete**: Type to see filtered suggestions with usage frequency
- **Learning System**: Tags are automatically saved and ranked by usage
- **Visual Interface**: Recent tags shown as clickable bubbles
- **Privacy**: Each user has their own private tag collection

### Real-Time Features ⚡

- **Optimistic Updates**: Instant UI feedback before server confirmation
- **Cross-Tab Sync**: Changes sync instantly across browser tabs (BroadcastChannel)
- **Auto-Sorting**: Transactions sorted by date (newest first) with created_at as tiebreaker
- **Balance Effects**: Account balances update automatically based on transaction type

### Investment Account Handling 📈

- **Native Units**: Stores actual shares/coins/units (e.g., "1.5 AAPL", "0.025 BTC")
- **Market Pricing**: Real-time price conversion to user's primary currency
- **Display Format**: Shows "1.5 AAPL (€234.50)" with current market value
- **Balance Tracking**: Account balance in native units, fiat value calculated dynamically

### User Interface 🎨

- **Table Columns**: Star, Date, Account, Category, Tag, Outflow, Inflow, Edit
- **Quick Add**: Form row at table top for rapid transaction entry
- **Inline Editing**: Edit transactions directly in the table
- **Sorting & Filtering**: Click headers to sort, filter by account/date/category
- **Mobile Optimized**: Responsive design with simplified mobile transaction entry

### Deployment
- The frontend builds to a static site. Point it at a Supabase instance you control.

## 💰 Account Types & Creation Flow

When creating an account, users:
- Enter a custom account name (e.g., "Savings", "Bitcoin1", "Brokerage")
- Select an account type:
  - On-Budget (main currency)
  - Off-Budget (main currency)
  - Stocks
  - Crypto
  - Commodities
  - Real-Estate
  - Forex
  - Other
- Choose a currency or asset symbol:
  - On/Off-Budget: Automatically set to user's main currency
  - Stocks: Select a stock/ETF ticker (currency set to trading currency)
  - Crypto: Select a crypto asset (currency set to asset symbol, dashboard displays the actual logo/icon for each asset)
  - Commodities: Select from 4 precious metals (Gold, Silver, Palladium, Copper) with gram-based tracking
  - Real-Estate: Any currency (default main currency)
  - Forex: Any fiat currency except main currency
  - Other: Any currency or asset symbol
- Enter a starting balance (default 0.00)

Accounts can be renamed at any time. Multiple accounts of the same type/currency/asset are allowed.

## 📊 Core Features

### 🏠 Dashboard
- Net worth timeline chart (coming soon)
- Financial summary with key metrics
- Account overview grouped by type
- Portfolio allocation visualization
- Crypto accounts display the actual logo/icon for each asset
- New accounts are added instantly with zero dashboard reload (optimistic UI)

### 📝 Budget
- Monthly zero-based budgeting
- Collapsible category structure
- Real-time spending vs. budget tracking
- Month-to-month navigation
- Prior month spending comparison

### 💸 Transactions
- **Smart Transaction Entry**: Inflow, Outflow, and Transfer types with intelligent tagging
- **Tag Autocomplete**: AI-like suggestions based on usage patterns
- **Real-time Updates**: Optimistic UI with instant cross-tab synchronization
- **Investment Support**: Native unit tracking with real-time fiat conversion
- **Advanced Interface**: Inline editing, filtering, sorting, and starring

### 📈 Statistics
- Monthly financial reports
- Spending trend analysis with interactive charts
- Portfolio performance tracking with risk metrics
- Net worth progression with real-time updates
- **Cashflow Sankey diagrams** - Visual money flow from income sources through categories to spending tags
- Custom date range analysis (1M, 3M, 1Y, Max)
- **Net worth composition tracking** - Monthly snapshots store investment vs cash breakdown by asset class (stocks, crypto, commodities, forex) for future analysis features

## 🔌 API Integrations

### 📈 Stock Market Data
- **Yahoo Finance API**: Real-time stock and ETF prices
- **Features**: Global markets, real-time quotes, historical data
- **Coverage**: 100,000+ stocks and ETFs worldwide

### 🪙 Cryptocurrency Data  
- **Live prices**: DefiLlama Coins API (`coins.llama.fi`) via `price-hub` (free, no API key; uses CoinGecko ids already stored on accounts)
- **Search & popular markets**: CoinGecko via the `coingecko-proxy` edge function (not used for the every-minute price cron)
- **Features**: Top 8 popular cryptos + searchable database of 10,000+ coins
- **UI Enhancement**: Displays actual crypto logos in dashboard
- **Coverage**: Market cap, price changes, comprehensive coin data

### 🥇 Precious Metals Pricing
- **Gold-API.com**: Specialized precious metals API
- **Metals Supported**: 
  - Gold (🥇) - XAU symbol
  - Silver (🥈) - XAG symbol  
  - Palladium (⚪) - XPD symbol
  - Copper (🟤) - XCU symbol
- **Features**: Real-time pricing, gram-based calculations, 5-minute caching
- **User Experience**: Metal-specific emojis in dashboard for easy identification

### 💱 Currency Exchange Rates
- **Primary**: exchangerate-api.com with fallback to fixer.io
- **Features**: Multi-provider redundancy, 5-minute caching, 168+ currencies
- **UI Enhancement**: Displays actual currency symbols (€, £, ¥) when available

## 🌍 Multi-Currency Support

- **Primary Currency**: User-selected fiat currency (USD, EUR, etc.) ✅ *Implemented*
- **Reactive Display**: All totals and balances automatically update when primary currency changes ✅ *Implemented*  
- **Auto-Conversion**: Investment prices automatically converted from source currency to user's primary currency ✅ *Implemented*
- **Real-time Data Sources**: ✅ *Implemented*
  - **Stock Prices**: Yahoo Finance API for stocks and ETFs
  - **Cryptocurrency Prices**: DefiLlama Coins API for live USD prices (CoinGecko ids); CoinGecko proxy for search/images
  - **Precious Metals**: Gold-API.com for gold, silver, palladium, and copper prices
  - **Currency Exchange Rates**: Multiple exchange rate APIs (exchangerate-api.com, fixer.io) with fallback system for forex accounts and currency conversion
- **Asset Precision**: 
  - Fiat currencies: 2 decimal places
  - Crypto/stocks: Appropriate precision for asset value
- **Display Options**: Native units or converted to primary currency ✅ *Implemented*

## ⚡ Price Hub Aggregator (Supabase Edge Function)

To handle API rate limits at scale and provide fast, consistent price updates, Finzen uses a Supabase Edge Function called `price-hub` that:

- Batches price fetches per asset class (crypto via DefiLlama `/prices/current` + `/percentage?period=24h` in bulk, stocks via Yahoo endpoints, commodities via Gold-API, forex via a USD base sheet) and caches the latest quotes in `price_cache`.
- Applies short TTLs: 5 seconds for manual refresh, 60 seconds for browser auto refresh, and always-refresh for the authenticated cron run so every minute bucket is written.
- Persists minute-level historical averages (AVG only) in `price_history_minute` to enable future charts (hourly/daily/weekly/monthly rollups are defined as SQL views).
- Serves last-known values on provider errors or rate limiting (no static or random fallbacks).

Client behavior:
- Automatic refresh every 60 seconds.
- Manual refresh permitted every 3–5 seconds; returns instantly with cached data and revalidates in the background.
- Stocks continue to use the existing Yahoo endpoints; the hub runs these server-side (no proxy changes required).

### Setup (one-time)

1) Apply SQL to Supabase (creates cache + history and rollup views):

```
supabase/price_hub.sql
```

2) Deploy the Edge Function:

- Add the function code at `supabase/functions/price-hub/index.ts`.
- Set environment variables for the function: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.
- Deploy via Supabase CLI (e.g., `supabase functions deploy price-hub`).

3) The app will automatically prefer the aggregator via `src/services/priceHub.ts` and fall back to the existing services if the function is unavailable.

### Historical data

- Minute-level AVG stored in `price_history_minute` with `samples` count per bucket.
- Rollup views available: `price_history_hourly`, `price_history_daily`, `price_history_weekly`, `price_history_monthly` (weighted average by samples).
- We store prices in the provider’s native/quote currency; display conversion to a user’s primary currency is handled in the client (as before).

## 🔧 Development Setup

```bash
# Clone the repository
git clone https://github.com/novaheic/Finzen_Selfhosted.git
cd Finzen_Selfhosted

# Install dependencies
npm ci

# Set up environment variables
cp .env.example .env.local
# Add your Supabase URL and anon key

# Start development server
npm run dev
```

## 🗄️ Database Schema & Deployment

Use an isolated Supabase instance. The `supabase/migrations` directory contains the historical schema migrations. A clean migration sequence and full self-hosting setup still need validation. Keep financial exports and database dumps outside this repository.

The optional Price Hub cron SQL uses Vault entries named `supabase_url`, `anon_key`, and `PRICE_HUB_CRON_SECRET`. Configure them for your own instance before scheduling the job. Keep service-role credentials and `ENCRYPTION_MASTER_SECRET` on the backend, outside `VITE_` variables and Git.

## 🌐 Environment Variables

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_Publishable_key
```

## 📁 Project Structure

```
src/
├── components/          # Reusable Vue components
│   ├── forms/          # Form components
│   ├── tables/         # Table components
│   └── charts/         # Chart components
├── views/              # Page components
│   ├── Dashboard.vue
│   ├── Budget.vue
│   ├── Transactions.vue
│   └── Statistics.vue
├── composables/        # Vue composition functions
├── types/              # TypeScript type definitions
├── utils/              # Utility functions
├── stores/             # Pinia state management
└── supabase/           # Database client and queries
```

## 🎨 Design Philosophy

- **Speed First**: Zero latency data entry experience
- **Responsive Design**: Desktop, laptop, and tablet optimized
- **Clean Interface**: Minimal, professional aesthetic
- **User Control**: Flexible categorization and customization
- **Privacy Focused**: Secure data isolation per user

## 🔒 Security & Privacy

### Authentication Security
- **Row Level Security (RLS)**: Supabase enforces data isolation per user
- **User data completely isolated**: No cross-user data access
- **Secure session tokens**: Stored in localStorage with automatic rotation
- **Login Rate Limiting**: 5 failed attempts → 1 minute cooldown
- **Password Reset Rate Limiting**: 1 request → 90 second cooldown
- **localStorage Persistence**: Rate limits survive page refresh
- **Automatic Token Refresh**: Supabase refreshes access tokens hourly
- **Token Expiration**: Refresh tokens expire after 30 days

### CI/CD Security Pipeline
- **Automated Security Audits**: GitHub Actions runs `npm audit` on every pull request
- **Vulnerability Blocking**: HIGH and CRITICAL severity vulnerabilities block merges
- **Quality Checks**: Type-check and build verification before deployment
- **Cloudflare Protection**: Only audited code reaches production via branch workflow

### Content Security Policy (CSP)

**🔒 Enhanced XSS Protection**

Finzen implements a strict Content Security Policy via HTTP headers (`public/_headers`) for maximum security:

**Security Features:**
- ✅ **HTTP headers**: Applied before HTML parsing (stronger than `<meta>` tags)
- ✅ **Inline scripts blocked**: Prevents malicious script injection
- ✅ **eval() blocked**: Prevents code execution from strings
- ✅ **External APIs proxied**: Yahoo Finance, DefiLlama, CoinGecko search, etc. accessed via Supabase Edge Functions
- ✅ **Instance-specific backend**: Configure the Supabase origin for your deployment

**Supabase Edge Functions (API Proxies):**
- `yahoo-search`: Stock/crypto autocomplete (replaces public CORS proxies)
- `price-hub`: Real-time price data (stocks via Yahoo, crypto via DefiLlama, commodities via Gold-API, forex via exchangerate-api)
- `coingecko-proxy`: Crypto search and popular markets only (not live prices)

The example headers in `public/_headers` assume the frontend and backend share an origin. If they use separate origins, add your Supabase HTTP and WebSocket origins to `connect-src` in your web server’s policy. Providers that support `_headers` can apply the example directly.

## 🚦 Getting Started

1. **Set up accounts** for tracking your finances
2. **Create budget categories** that match your lifestyle
3. **Enter transactions** as they happen
4. **Review monthly budgets** to stay on track
5. **Monitor portfolio performance** across all assets

## 📞 Contributing

This is currently a personal project in active development. The codebase and features will evolve rapidly as we build towards the first stable release.

---

**Built with ❤️ for financial freedom and clarity.** 

## 🔐 Authentication (Current State)
- Supabase Auth is fully integrated.
- When you load the app, you will see a login/register modal if not authenticated.
- Once logged in, the sidebar and main app are visible.
- You can log out from the Settings page, which will show the login modal again.

**User Experience:**
- Users must log in or register to access any features.
- The sidebar navigation and all main features are only available to authenticated users.
- Logging out immediately hides the app and shows the login modal.


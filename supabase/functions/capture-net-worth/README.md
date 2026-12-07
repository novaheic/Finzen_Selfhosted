# Monthly Net Worth Capture Edge Function

Replaces the `capture_net_worth_month_end` stored procedure with a fully encrypted version.

## What it does

- Runs on the 1st of each month (via Supabase Cron)
- Captures previous month's net worth for all users
- Calculates: assets, debts, net_worth, composition
- **Encrypts everything** using AES-256-GCM
- Writes **only encrypted versions** (no plaintext)

## Deployment

### 1. Install Supabase CLI

```bash
npm install -g supabase
```

### 2. Link to your project

```bash
supabase link --project-ref bnukyyxaghmflvxssviu
```

### 3. Deploy the function with secrets

```bash
# Set the encryption secret
supabase secrets set ENCRYPTION_MASTER_SECRET=your-master-secret-here

# Deploy the function
supabase functions deploy capture-net-worth
```

### 4. Set up monthly cron schedule

In Supabase Dashboard:
1. Go to Database → Cron Jobs
2. Click "Create a new cron job"
3. Name: `monthly_net_worth_capture`
4. Schedule: `0 2 1 * *` (runs at 2am UTC on the 1st of each month)
5. Command:
```sql
SELECT
  net.http_post(
    url := "${SUPABASE_URL%/}/functions/v1/capture-net-worth",
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
```

## Testing

Test the function manually:

```bash
curl -i --location --request POST "${SUPABASE_URL%/}/functions/v1/capture-net-worth" \
  --header "Authorization: Bearer ${SUPABASE_SERVICE_ROLE_KEY}" \
  --header 'Content-Type: application/json'
```

## Replacing the old RPC

Once deployed and tested:

1. **Disable the old stored procedure:**
```sql
DROP PROCEDURE IF EXISTS capture_net_worth_month_end();
```

2. **Remove any existing pg_cron jobs** that called the old procedure

## Security

- Uses service role key (not exposed to clients)
- Encryption secret stored as Supabase secret (not in code)
- Only writes encrypted data
- No plaintext ever written to database

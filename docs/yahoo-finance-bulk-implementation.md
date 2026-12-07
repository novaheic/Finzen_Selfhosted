# Yahoo Finance Bulk Quote Implementation

## Overview

This document describes the implementation of batched stock quote fetching using Yahoo Finance's v7 bulk endpoint to resolve rate limiting issues (429 errors).

## Problem Statement

- **Before**: Individual requests for each stock symbol (v8/finance/chart endpoint)
- **Issue**: 500+ tickers × 60 requests/hour = 30,000 requests/hour
- **Yahoo Limit**: ~2,000 requests/hour
- **Result**: 429 rate limit errors, missing price data

## Solution Implemented

- **After**: Batched requests using v7/finance/quote endpoint
- **New Rate**: 500 tickers ÷ 50 per batch = 10 requests/minute = 600 requests/hour
- **Result**: Well under 2,000/hour limit, no rate limiting

## Changes Made

### 1. Configuration Constants (Lines 20-21)

```typescript
const STOCK_BATCH_SIZE = 50; // Symbols per bulk request
const STOCK_BATCH_DELAY_MS = 150; // Delay between batches
```

### 2. New Bulk Fetch Function (Lines 106-161)

```typescript
async function fetchStockQuotesBulk(symbols) {
  // Batches symbols into chunks of 50
  // Uses Yahoo Finance v7 endpoint: /v7/finance/quote?symbols=AAPL,TSLA,...
  // Adds User-Agent header
  // Adds 150ms delay between batches
  // Returns Map of symbol → {price, currency}
}
```

**Endpoint**: `https://query1.finance.yahoo.com/v7/finance/quote?symbols=AAPL,TSLA,MSFT,...`

**Response Format**:
```json
{
  "quoteResponse": {
    "result": [
      {
        "symbol": "AAPL",
        "regularMarketPrice": 178.50,
        "currency": "USD"
      }
    ]
  }
}
```

### 3. Updated Single Symbol Function (Lines 162-185)

Added User-Agent header to existing `fetchStockQuote()` for consistency.

### 4. Updated Stock Fetching Logic (Lines 420-438)

**Before**:
```typescript
Promise.all(staleStocks.map(async (s) => await fetchStockQuote(s)))
```

**After**:
```typescript
const stockQuotes = await fetchStockQuotesBulk(staleStocks);
// Process results sequentially
```

## Testing Instructions

### Option 1: Monitor Production Logs

1. Deploy the updated function (automatic on git push)
2. Monitor Supabase logs for `[STOCK]` prefixed messages:
   ```
   [STOCK] Fetching 500 symbols in 10 batches
   [STOCK] Batch 1/10 returned 50 quotes
   [STOCK] Batch 2/10 returned 50 quotes
   ...
   ```

3. Check for 429 errors (should be absent):
   ```bash
   # In Supabase Dashboard > Edge Functions > price-hub > Logs
   # Look for: "returned 429" (should NOT appear)
   ```

### Option 2: Test Locally with Deno

```bash
# Install Deno if not already installed
# Windows: choco install deno
# Mac: brew install deno

# Run test script
deno run --allow-net supabase/functions/price-hub/test-bulk-fetch.ts
```

This will test:
- Small batch (3 symbols)
- Medium batch (50 symbols)
- Large batch (200 symbols, 4 batches)

### Option 3: Manual API Test

Test the v7 endpoint directly:

```bash
curl "https://query1.finance.yahoo.com/v7/finance/quote?symbols=AAPL,TSLA,MSFT" \
  -H "User-Agent: Mozilla/5.0 (compatible; FinzenPriceHub/1.0)"
```

## Monitoring Checklist

After deployment, verify the following for 24 hours:

- [ ] No 429 errors in logs
- [ ] All stock prices updating every minute
- [ ] `price_history_minute` table receiving updates
- [ ] `price_cache` table showing recent timestamps
- [ ] Log messages show batching: "Fetching X symbols in Y batches"
- [ ] Each batch completes successfully: "Batch N/M returned Z quotes"

## Rollback Plan

If issues occur, revert by:

1. Restore previous `fetchStockQuote()` individual logic
2. Remove `fetchStockQuotesBulk()` function
3. Redeploy

Or temporarily increase `STOCK_BATCH_SIZE` to reduce number of batches.

## Performance Metrics

### Expected Improvement

| Metric | Before | After | Improvement |
|--------|--------|-------|-------------|
| Requests/hour (500 tickers) | 30,000 | 600 | 50x reduction |
| Yahoo API calls/minute | 500 | ~10 | 50x reduction |
| Rate limit errors | Common | None | 100% |
| Max tickers supported | ~100 | 1,650+ | 16x increase |

### Batch Processing Time

- 50 symbols/batch: ~500ms
- 150ms delay between batches
- Total for 500 tickers: ~7 seconds (acceptable with 60s TTL)

## Scalability

With this implementation, you can support:

- **Current**: 500 tickers ✓
- **Future**: 1,650+ tickers (at 2,000 requests/hour limit)
- **Headroom**: 3.3x growth before hitting limits

## Key Benefits

1. ✅ Eliminates 429 rate limit errors
2. ✅ Maintains minute-level data granularity (60s TTL unchanged)
3. ✅ No breaking changes to API or database
4. ✅ Follows existing crypto implementation pattern
5. ✅ Scales to 3x more users/tickers
6. ✅ Improved logging for debugging

## Technical Notes

- **User-Agent**: Added to comply with Yahoo's best practices
- **Batch Size**: 50 symbols chosen to balance speed vs. URL length limits
- **Delay**: 150ms between batches prevents burst rate limiting
- **Error Handling**: Continues processing even if one batch fails
- **Fallback**: Single-symbol function still available if needed

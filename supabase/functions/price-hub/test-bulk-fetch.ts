// Test script for Yahoo Finance v7 bulk endpoint
// Run with: deno run --allow-net test-bulk-fetch.ts

const YF_BASE = "https://query1.finance.yahoo.com";
const STOCK_BATCH_SIZE = 50;
const STOCK_BATCH_DELAY_MS = 150;

async function fetchStockQuotesBulk(symbols: string[]) {
  if (symbols.length === 0) return {};
  const batched: Record<string, { price: number; currency: string }> = {};
  
  // Batch symbols
  const chunks: string[][] = [];
  for (let i = 0; i < symbols.length; i += STOCK_BATCH_SIZE) {
    chunks.push(symbols.slice(i, i + STOCK_BATCH_SIZE));
  }
  
  console.log(`\n[TEST] Fetching ${symbols.length} symbols in ${chunks.length} batches\n`);
  
  for (let idx = 0; idx < chunks.length; idx++) {
    const chunk = chunks[idx];
    try {
      const url = `${YF_BASE}/v7/finance/quote?symbols=${encodeURIComponent(chunk.join(","))}`;
      console.log(`[BATCH ${idx + 1}/${chunks.length}] Requesting ${chunk.length} symbols...`);
      
      const startTime = Date.now();
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; FinzenPriceHub/1.0)'
        }
      });
      const elapsed = Date.now() - startTime;
      
      console.log(`[BATCH ${idx + 1}/${chunks.length}] Status: ${res.status} (${elapsed}ms)`);
      
      if (!res.ok) {
        console.error(`[BATCH ${idx + 1}/${chunks.length}] ❌ Failed with status ${res.status}`);
        if (res.status === 429) {
          console.error(`[BATCH ${idx + 1}/${chunks.length}] ⚠️ RATE LIMITED!`);
        }
        continue;
      }
      
      const data = await res.json();
      const results = data?.quoteResponse?.result || [];
      
      for (const quote of results) {
        const symbol = quote.symbol;
        const price = quote.regularMarketPrice ?? quote.previousClose ?? 0;
        const currency = quote.currency || "USD";
        
        if (symbol && price) {
          batched[symbol] = { price, currency };
        }
      }
      
      console.log(`[BATCH ${idx + 1}/${chunks.length}] ✓ Got ${results.length} quotes\n`);
      
      // Add delay between batches
      if (idx < chunks.length - 1) {
        console.log(`[DELAY] Waiting ${STOCK_BATCH_DELAY_MS}ms before next batch...\n`);
        await new Promise(resolve => setTimeout(resolve, STOCK_BATCH_DELAY_MS));
      }
    } catch (err) {
      console.error(`[BATCH ${idx + 1}/${chunks.length}] ❌ Error:`, err.message);
      continue;
    }
  }
  
  return batched;
}

// Test cases
const TEST_SYMBOLS_SMALL = ["AAPL", "TSLA", "MSFT"];
const TEST_SYMBOLS_MEDIUM = [
  "AAPL", "TSLA", "MSFT", "GOOGL", "AMZN", "META", "NVDA", "JPM", "V", "WMT",
  "PG", "UNH", "HD", "DIS", "NFLX", "PYPL", "ADBE", "CRM", "INTC", "CSCO",
  "PFE", "KO", "PEP", "MCD", "NKE", "BA", "IBM", "ORCL", "QCOM", "TXN",
  "SBUX", "GS", "MS", "BLK", "C", "WFC", "USB", "AXP", "SPGI", "MMM",
  "CAT", "DE", "UPS", "FDX", "LMT", "RTX", "GE", "HON", "EMR", "ETN"
];

async function runTests() {
  console.log("=".repeat(60));
  console.log("Yahoo Finance v7 Bulk Endpoint Test");
  console.log("=".repeat(60));
  
  // Test 1: Small batch (3 symbols)
  console.log("\n📊 TEST 1: Small batch (3 symbols)");
  console.log("-".repeat(60));
  const result1 = await fetchStockQuotesBulk(TEST_SYMBOLS_SMALL);
  console.log("\n✅ Results:", JSON.stringify(result1, null, 2));
  console.log(`Success rate: ${Object.keys(result1).length}/${TEST_SYMBOLS_SMALL.length}`);
  
  // Test 2: Medium batch (50 symbols)
  console.log("\n\n📊 TEST 2: Medium batch (50 symbols)");
  console.log("-".repeat(60));
  const result2 = await fetchStockQuotesBulk(TEST_SYMBOLS_MEDIUM);
  console.log(`\n✅ Success rate: ${Object.keys(result2).length}/${TEST_SYMBOLS_MEDIUM.length}`);
  console.log("Sample results:", Object.keys(result2).slice(0, 5).map(s => `${s}: $${result2[s].price}`));
  
  // Test 3: Large batch (200 symbols) - will be split into 4 batches
  console.log("\n\n📊 TEST 3: Large batch (200 symbols - 4 batches)");
  console.log("-".repeat(60));
  const largeSymbols = [];
  // Create 200 test symbols (repeating the medium batch)
  for (let i = 0; i < 4; i++) {
    largeSymbols.push(...TEST_SYMBOLS_MEDIUM);
  }
  const result3 = await fetchStockQuotesBulk(largeSymbols);
  console.log(`\n✅ Success rate: ${Object.keys(result3).length}/${largeSymbols.length}`);
  console.log("Note: Duplicates were overwritten, unique symbols:", new Set(largeSymbols).size);
  
  console.log("\n" + "=".repeat(60));
  console.log("🎉 All tests completed!");
  console.log("=".repeat(60));
  console.log("\nKey findings:");
  console.log(`- Small batch (3): ${Object.keys(result1).length}/${TEST_SYMBOLS_SMALL.length} success`);
  console.log(`- Medium batch (50): ${Object.keys(result2).length}/${TEST_SYMBOLS_MEDIUM.length} success`);
  console.log(`- Large batch (200/4): ${Object.keys(result3).length}/${new Set(largeSymbols).size} unique success`);
  console.log("\nIf no 429 errors appeared above, rate limiting is resolved! ✨");
}

// Run the tests
runTests().catch(console.error);

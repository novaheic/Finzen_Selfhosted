// Deno Edge Function: aggregate price fetching, cache, and minute AVG history
// Batches requests, applies short TTLs, writes minute-level averages, and serves cached data.
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
const CRON_SECRET = Deno.env.get("PRICE_HUB_CRON_SECRET");
const USE_PROVIDER_TIMESTAMPS = Deno.env.get("PRICE_HUB_PROVIDER_TIMESTAMPS") === "true";
const ALLOWED_ORIGIN = Deno.env.get("ALLOWED_ORIGIN") || "*";

// Service role client for cron operations (bypasses RLS)
const supabaseServiceRole = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: {
    persistSession: false
  }
});

const TTL_AUTO_MS = 60_000; // 60 seconds
const TTL_MANUAL_MS = 5_000; // 5 seconds (global rate limit window for manual refresh)
// Cron always refreshes. Its pg_net requests arrive with 0-15s jitter and browser requests
// also write, so any TTL near the 60s cron interval makes some runs skip their minute bucket.
const TTL_CRON_MS = 0;
const STOCK_BATCH_SIZE = 20; // Symbols per bulk request (Yahoo Finance v8 spark endpoint limit)
const STOCK_BATCH_DELAY_MS = 150; // Delay between batches to avoid rate limits
// coins.llama.fi is the working host; api.llama.fi/prices/* returns 404.
// Do not pass searchWidth: a narrow window drops long-tail coins (e.g. obol-2, clearpool).
const DEFILLAMA_BASE = "https://coins.llama.fi";
const CRYPTO_FETCH_TIMEOUT_MS = 10_000;
const CRYPTO_CHUNK_SIZE = 100;
const YF_BASE = "https://query1.finance.yahoo.com";
const GOLD_API_BASE = "https://api.gold-api.com";
const METAL_FETCH_TIMEOUT_MS = 8_000;
// Gold API drops the TLS close_notify, which Deno/rustls treats as a hard error.
// Yahoo futures are the fallback. Precious metals are USD per troy ounce.
// Copper (HG) is USD per pound on both Gold API and Yahoo HG=F, so it is stored as-is.
const YAHOO_METAL: Record<string, string> = {
  XAU: "GC=F",
  XAG: "SI=F",
  XPT: "PL=F",
  XPD: "PA=F",
  HG: "HG=F"
};
const FX_BASE = "https://api.exchangerate-api.com/v4/latest";
// CORS headers for browser preflight and responses
const corsHeaders = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret, baggage, sentry-trace",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS"
};
function nowMs() {
  return Date.now();
}
function minuteBucket(date = new Date()) {
  const ms = Math.floor(date.getTime() / 60000) * 60000;
  return new Date(ms).toISOString();
}
function parseUpdatedAt(s) {
  return new Date(s).getTime();
}
function makeKey(type, symbol) {
  return `${type}:${symbol}`;
}
async function getCache(keys) {
  if (keys.length === 0) return new Map();
  const { data, error } = await supabaseServiceRole.from("price_cache").select("*").in("key", keys);
  if (error) throw error;
  const map = new Map();
  (data || []).forEach((r)=>map.set(r.key, r));
  return map;
}
async function upsertCache(key, value) {
  const { error } = await supabaseServiceRole.from("price_cache").upsert({
    key,
    value,
    updated_at: new Date().toISOString()
  });
  if (error) throw error;
}
async function upsertMinuteHistory(params) {
  if (USE_PROVIDER_TIMESTAMPS) {
    const observed = typeof params.sourceTimestamp === "number"
      ? params.sourceTimestamp * 1000 : Date.parse(params.sourceTimestamp || "");
    const now = nowMs();
    if (!Number.isFinite(observed) || observed < now - 62 * 60_000 || observed > now) return;
    const { error } = await supabaseServiceRole.from("price_history_minute").upsert({
      asset_type: params.asset_type,
      symbol: params.symbol,
      bucket: minuteBucket(new Date(observed)),
      avg: params.price,
      samples: 1,
      currency: params.currency,
      source: params.source
    }, { onConflict: "asset_type,symbol,bucket", ignoreDuplicates: true });
    if (error) throw error;
    return;
  }
  const bucketIso = minuteBucket();
  // Read existing row to compute new avg + samples
  const { data: existing, error: readErr } = await supabaseServiceRole.from("price_history_minute").select("avg,samples").eq("asset_type", params.asset_type).eq("symbol", params.symbol).eq("bucket", bucketIso).maybeSingle();
  if (readErr) throw readErr;
  let avg = params.price;
  let samples = 1;
  if (existing && typeof existing.avg === "number" && typeof existing.samples === "number") {
    avg = (existing.avg * existing.samples + params.price) / (existing.samples + 1);
    samples = existing.samples + 1;
  }
  const row = {
    asset_type: params.asset_type,
    symbol: params.symbol,
    bucket: bucketIso,
    avg,
    samples,
    currency: params.currency,
    source: params.source
  };
  const { error } = await supabaseServiceRole.from("price_history_minute").upsert(row);
  if (error) throw error;
}
async function fetchDefiLlamaJson(label, url, count, errors) {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(CRYPTO_FETCH_TIMEOUT_MS)
    });
    if (!res.ok) {
      console.error(`[CRYPTO] defillama ${label} HTTP ${res.status} for ${count} ids`);
      errors.push(`crypto: defillama ${label} HTTP ${res.status}`);
      return null;
    }
    return await res.json();
  } catch (err) {
    console.error(`[CRYPTO] defillama ${label} request failed for ${count} ids:`, err?.message || err);
    errors.push(`crypto: defillama ${label} ${err?.name || "error"}`);
    return null;
  }
}
async function fetchCryptoPrices(ids) {
  const prices = {};
  const changes = {};
  const errors = [];
  const missing = [];
  if (ids.length === 0) return { prices, changes, errors, missing };
  const chunks = [];
  for(let i = 0; i < ids.length; i += CRYPTO_CHUNK_SIZE)chunks.push(ids.slice(i, i + CRYPTO_CHUNK_SIZE));
  for (const chunk of chunks){
    const coins = chunk.map((id)=>encodeURIComponent(`coingecko:${id}`)).join(",");
    const [current, percentage] = await Promise.all([
      fetchDefiLlamaJson("current", `${DEFILLAMA_BASE}/prices/current/${coins}`, chunk.length, errors),
      fetchDefiLlamaJson("percentage", `${DEFILLAMA_BASE}/percentage/${coins}?period=24h`, chunk.length, errors)
    ]);
    for (const id of chunk){
      const coinKey = `coingecko:${id}`;
      const pct = percentage?.coins?.[coinKey];
      if (typeof pct === "number" && Number.isFinite(pct)) changes[id] = pct;
      if (!current) continue;
      const d = current.coins?.[coinKey];
      if (d && typeof d.price === "number" && d.price > 0) {
        prices[id] = {
          price: d.price,
          currency: "USD",
          timestamp: typeof d.timestamp === "number" ? d.timestamp : null,
          confidence: typeof d.confidence === "number" ? d.confidence : null
        };
      } else {
        missing.push(id);
      }
    }
  }
  return { prices, changes, errors, missing };
}
async function fetchStockQuotesBulk(symbols) {
  if (symbols.length === 0) return {};
  const batched = {};
  // Yahoo Finance v8/spark endpoint supports comma-separated symbols (bulk request)
  const chunks = [];
  for(let i = 0; i < symbols.length; i += STOCK_BATCH_SIZE) {
    chunks.push(symbols.slice(i, i + STOCK_BATCH_SIZE));
  }

  for (let idx = 0; idx < chunks.length; idx++) {
    const chunk = chunks[idx];
    try {
      const interval = USE_PROVIDER_TIMESTAMPS ? "1m" : "1d";
      const url = `${YF_BASE}/v8/finance/spark?symbols=${encodeURIComponent(chunk.join(","))}&range=1d&interval=${interval}`;
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'application/json',
          'Accept-Language': 'en-US,en;q=0.9',
          'Referer': 'https://finance.yahoo.com/'
        }
      });
      
      if (!res.ok) {
        console.error(`[STOCK] Batch ${idx + 1}/${chunks.length} returned ${res.status} for ${chunk.length} symbols`);
        continue;
      }
      
      const data = await res.json();
      
      // Spark endpoint returns { "SYMBOL": { close: [price], timestamp: [...], ... }, ... }
      for (const symbol of Object.keys(data)) {
        const sparkData = data[symbol];
        if (sparkData?.close && sparkData.close.length > 0) {
          const latestPrice = sparkData.close[sparkData.close.length - 1];
          if (latestPrice) {
            batched[symbol] = {
              price: latestPrice,
              timestamp: sparkData.timestamp?.[sparkData.close.length - 1]
              // Note: currency will be added from cache or fetched separately for new symbols
            };
          }
        }
      }

      // Add delay between batches (except after last batch)
      if (idx < chunks.length - 1) {
        await new Promise(resolve => setTimeout(resolve, STOCK_BATCH_DELAY_MS));
      }
    } catch (err) {
      console.error(`[STOCK] Batch ${idx + 1}/${chunks.length} error:`, err.message);
      continue;
    }
  }
  
  return batched;
}
async function fetchStockQuote(symbol) {
  // Single symbol fetch (fallback or for individual use)
  const url = `${YF_BASE}/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d&includePrePost=false`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept': 'application/json',
      'Accept-Language': 'en-US,en;q=0.9',
      'Referer': 'https://finance.yahoo.com/',
      'Origin': 'https://finance.yahoo.com'
    }
  });
  if (!res.ok) {
    console.error(`[STOCK] Single fetch returned ${res.status} for ${symbol}`);
    return null;
  }
  const data = await res.json();
  const result = data?.chart?.result?.[0];
  if (!result) return null;
  const meta = result.meta;
  const price = meta?.regularMarketPrice ?? meta?.previousClose ?? 0;
  const currency = meta?.currency || "USD";
  if (!price) return null;
  return {
    price,
    currency,
    timestamp: meta?.regularMarketTime
  };
}
async function fetchGoldApiPrice(symbol) {
  const url = `${GOLD_API_BASE}/price/${encodeURIComponent(symbol)}`;
  // Retry only network/TLS failures. gold-api.com often closes without close_notify,
  // which Deno's rustls reports as UnexpectedEof before any body is delivered.
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(METAL_FETCH_TIMEOUT_MS)
      });
      if (!res.ok) {
        console.error(`[METAL] gold-api HTTP ${res.status} for ${symbol}`);
        return null;
      }
      const data = await res.json();
      const price = typeof data?.price === "number" ? data.price : 0;
      if (!price || !Number.isFinite(price)) return null;
      return {
        pricePerOz: price,
        currency: "USD",
        source: "gold-api",
        timestamp: data.updatedAt
      };
    } catch (err) {
      console.error(`[METAL] gold-api ${symbol} attempt ${attempt}:`, err?.message || err);
    }
  }
  return null;
}
async function fetchYahooMetalPrice(symbol) {
  const yahooSymbol = YAHOO_METAL[String(symbol || "").toUpperCase()];
  if (!yahooSymbol) return null;
  try {
    const quote = await fetchStockQuote(yahooSymbol);
    if (!quote?.price || !Number.isFinite(quote.price)) return null;
    return {
      pricePerOz: quote.price,
      currency: "USD",
      source: "yahoo",
      timestamp: quote.timestamp
    };
  } catch (err) {
    console.error(`[METAL] yahoo ${symbol}:`, err?.message || err);
    return null;
  }
}
async function fetchMetalPrice(symbol) {
  const fromGoldApi = await fetchGoldApiPrice(symbol);
  if (fromGoldApi) return fromGoldApi;
  const fromYahoo = await fetchYahooMetalPrice(symbol);
  if (fromYahoo) {
    console.warn(`[METAL] ${symbol} served from Yahoo fallback`);
    return fromYahoo;
  }
  return null;
}
async function fetchForexPairs(pairs) {
  if (pairs.length === 0) return { rates: {}, timestamp: null };
  // Use a USD base sheet and compute crosses
  const res = await fetch(`${FX_BASE}/USD`);
  if (!res.ok) return { rates: {}, timestamp: null };
  const data = await res.json();
  const rates = data?.rates || {};
  const out = {};
  for (const pair of pairs){
    const base = pair.slice(0, 3).toUpperCase();
    const quote = pair.slice(3).toUpperCase();
    if (base === "USD") {
      // USDXXX = direct from sheet (XXX per 1 USD)
      out[pair] = rates[quote];
    } else if (quote === "USD") {
      // XXXUSD = USD per 1 XXX = 1 / (XXX per 1 USD)
      const r = rates[base];
      out[pair] = r ? 1 / r : undefined;
    } else {
      // Cross: XXX/YYY = (USD->YYY) / (USD->XXX)
      const rBase = rates[base];
      const rQuote = rates[quote];
      out[pair] = rBase && rQuote ? rQuote / rBase : undefined;
    }
  }
  // Remove undefined values
  Object.keys(out).forEach((k)=>{
    if (typeof out[k] !== "number") delete out[k];
  });
  return { rates: out, timestamp: data?.time_last_updated };
}
async function collectTrackedAssets() {
  // Read all active accounts and aggregate symbols by category
  // This uses service role to bypass RLS (only called by authenticated cron)
  const { data, error } = await supabaseServiceRole.from('accounts').select('asset_symbol, currency_code, account_type:account_types!inner(category)').eq('is_active', true);
  if (error) throw error;
  const cryptoSet = new Set();
  const stockSet = new Set();
  const metalSet = new Set();
  const forexSet = new Set();
  for (const row of data || []){
    const cat = row.account_type?.category;
    if (cat === 'crypto' && row.asset_symbol) {
      cryptoSet.add(row.asset_symbol);
    } else if (cat === 'stocks' && row.asset_symbol) {
      stockSet.add(row.asset_symbol);
    } else if (cat === 'commodities' && row.currency_code) {
      // Metals use currency_code for XAU/XAG/etc.
      metalSet.add(row.currency_code);
    } else if (cat === 'forex' && row.currency_code) {
      // Store both directions vs USD to build a helpful FX history
      const code = row.currency_code.toUpperCase();
      if (code !== 'USD') {
        forexSet.add(`USD${code}`);
        forexSet.add(`${code}USD`);
      }
    }
  }
  return {
    cryptoIds: Array.from(cryptoSet),
    stockSymbols: Array.from(stockSet),
    metalSymbols: Array.from(metalSet),
    forexPairs: Array.from(forexSet)
  };
}
// Add USD<PRIMARY> pairs for all users so we always record FX to user primary currencies
async function collectPrimaryCurrencyPairs() {
  try {
    const { data, error } = await supabaseServiceRole.from('users').select('primary_currency');
    if (error) throw error;
    const out = new Set();
    for (const row of data || []){
      const code = (row.primary_currency || '').toUpperCase();
      if (code && code !== 'USD') out.add(`USD${code}`);
    }
    return Array.from(out);
  } catch  {
    return [];
  }
}
serve(async (req)=>{
  let isCronRequest = false;
  try {
    // Handle CORS preflight
    if (req.method === "OPTIONS") {
      return new Response("ok", {
        headers: corsHeaders
      });
    }

    // Accept the cron secret in a header. Retain the query parameter for existing jobs.
    const url = new URL(req.url);
    const suppliedSecret = req.headers.get('x-cron-secret') || url.searchParams.get('secret');
    const authHeader = req.headers.get('authorization');

    let isAuthenticated = false;

    if (suppliedSecret && CRON_SECRET && suppliedSecret === CRON_SECRET) {
      isAuthenticated = true;
      isCronRequest = true;
    }
    // Check if this is a valid user request with JWT
    else if (authHeader) {
      const token = authHeader.replace('Bearer ', '');
      const supabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        global: {
          headers: { Authorization: authHeader }
        },
        auth: {
          persistSession: false
        }
      });

      const { data: { user }, error } = await supabaseClient.auth.getUser(token);
      if (user && !error) {
        isAuthenticated = true;
      }
    }

    if (!isAuthenticated) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: {
          'content-type': 'application/json',
          ...corsHeaders
        }
      });
    }
    // If GET: treat as scheduled/cron run (scan DB for tracked assets)
    // Only allow cron requests to do full DB scans
    let body = {};
    if (req.method === 'POST') {
      body = await req.json();
    } else if (req.method === 'GET') {
      // GET requests are only allowed for authenticated cron jobs
      if (!isCronRequest) {
        return new Response(JSON.stringify({ error: 'GET method only allowed for cron jobs' }), {
          status: 403,
          headers: {
            'content-type': 'application/json',
            ...corsHeaders
          }
        });
      }
    } else {
      return new Response("Method Not Allowed", {
        status: 405,
        headers: corsHeaders
      });
    }
    const shouldScanDB = isCronRequest && (req.method === 'GET' || !body.cryptoIds && !body.stockSymbols && !body.metalSymbols && !body.forexPairs);
    const mode = body.mode || (shouldScanDB ? "auto" : "auto");
    const ttl = mode === "manual" ? TTL_MANUAL_MS : isCronRequest ? TTL_CRON_MS : TTL_AUTO_MS;
    let cryptoIds = Array.from(new Set(body.cryptoIds || []));
    let stockSymbols = Array.from(new Set(body.stockSymbols || []));
    let metalSymbols = Array.from(new Set(body.metalSymbols || []));
    let forexPairs = Array.from(new Set(body.forexPairs || []));
    if (shouldScanDB) {
      // Collect from DB to refresh prices even when no users are online
      // This is ONLY allowed for authenticated cron requests
      const collected = await collectTrackedAssets();
      cryptoIds = collected.cryptoIds;
      stockSymbols = collected.stockSymbols;
      metalSymbols = collected.metalSymbols;
      forexPairs = collected.forexPairs;
      // Ensure USD<PRIMARY> for all users
      const userPairs = await collectPrimaryCurrencyPairs();
      forexPairs = Array.from(new Set([
        ...forexPairs,
        ...userPairs
      ]));
    }
    // Build cache keys
    const keys = [
      ...cryptoIds.map((id)=>makeKey("crypto", id)),
      ...stockSymbols.map((s)=>makeKey("stock", s)),
      ...metalSymbols.map((s)=>makeKey("metal", s)),
      ...forexPairs.map((p)=>makeKey("forex", p))
    ];
    const cacheMap = await getCache(keys);
    // Decide which are stale (global 5s for manual, 60s for auto/cron)
    const staleCrypto = cryptoIds.filter((id)=>{
      const row = cacheMap.get(makeKey("crypto", id));
      return !row || nowMs() - parseUpdatedAt(row.updated_at) > ttl;
    });
    const staleStocks = stockSymbols.filter((s)=>{
      const row = cacheMap.get(makeKey("stock", s));
      return !row || nowMs() - parseUpdatedAt(row.updated_at) > ttl;
    });
    const staleMetals = metalSymbols.filter((s)=>{
      const row = cacheMap.get(makeKey("metal", s));
      return !row || nowMs() - parseUpdatedAt(row.updated_at) > ttl;
    });
    const staleForex = forexPairs.filter((p)=>{
      const row = cacheMap.get(makeKey("forex", p));
      return !row || nowMs() - parseUpdatedAt(row.updated_at) > ttl;
    });
    // Fetch in batches (in parallel across asset classes)
    const fetchTasks = [];
    const warnings = [];
    // Crypto (bulk DefiLlama request). Isolated so a crypto failure never rejects the other asset classes.
    if (staleCrypto.length > 0) {
      fetchTasks.push((async ()=>{
        try {
          const { prices, changes, errors, missing } = await fetchCryptoPrices(staleCrypto);
          warnings.push(...errors, ...missing.map((id)=>`crypto: missing ${id}`));
          // Write every returned price, even if unchanged, so minute history survives the 62-minute purge.
          // Ids without a price keep their last cached value and updated_at.
          await Promise.all(Object.keys(prices).map(async (id)=>{
            const v = prices[id];
            const key = makeKey("crypto", id);
            const pct = changes[id];
            // A missing or literal 0 change must not wipe the previous value.
            const change24h = typeof pct === "number" && pct !== 0 ? pct : cacheMap.get(key)?.value?.change24h;
            await upsertCache(key, {
              price: v.price,
              currency: v.currency,
              source: "defillama",
              change24h,
              sourceTimestamp: v.timestamp ? new Date(v.timestamp * 1000).toISOString() : null,
              confidence: v.confidence
            });
            await upsertMinuteHistory({
              asset_type: "crypto",
              symbol: id,
              price: v.price,
              currency: v.currency,
              source: "defillama",
              sourceTimestamp: v.timestamp
            });
          }));
        } catch (err) {
          console.error("[CRYPTO] update failed:", err?.message || err);
          warnings.push("crypto: update failed");
        }
      })());
    }
    // Stocks (bulk batched requests using v8 spark endpoint)
    if (staleStocks.length > 0) {
      fetchTasks.push((async ()=>{
        // Step 1: Identify which symbols need currency info (new symbols)
        const currencyMap = new Map();
        const symbolsNeedingCurrency = [];
        
        for (const symbol of staleStocks) {
          const cached = cacheMap.get(makeKey("stock", symbol));
          if (cached?.value?.currency) {
            currencyMap.set(symbol, cached.value.currency);
          } else {
            symbolsNeedingCurrency.push(symbol);
          }
        }

        // Step 2: Fetch prices for ALL stocks using spark endpoint (bulk, fast)
        const stockQuotes = await fetchStockQuotesBulk(staleStocks);
        
        // Step 3: For new symbols without currency, fetch using v8/chart (one at a time, but rare)
        if (symbolsNeedingCurrency.length > 0) {
          await Promise.all(symbolsNeedingCurrency.map(async (symbol) => {
            try {
              const detail = await fetchStockQuote(symbol);
              if (detail?.currency) {
                currencyMap.set(symbol, detail.currency);
              } else {
                currencyMap.set(symbol, "USD"); // Fallback
              }
            } catch (err) {
              console.error(`[STOCK] Failed to get currency for ${symbol}:`, err.message);
              currencyMap.set(symbol, "USD"); // Fallback
            }
          }));
        }
        
        // Step 4: Update cache and history with prices + currencies
        await Promise.all(Object.keys(stockQuotes).map(async (symbol)=>{
          const quote = stockQuotes[symbol];
          const currency = currencyMap.get(symbol) || "USD";
          
          await upsertCache(makeKey("stock", symbol), {
            price: quote.price,
            currency: currency,
            source: "yahoo"
          });
          await upsertMinuteHistory({
            asset_type: "stock",
            symbol: symbol,
            price: quote.price,
            currency: currency,
            source: "yahoo",
            sourceTimestamp: quote.timestamp
          });
        }));
      })());
    }
    // Metals (per symbol). Isolated so a TLS failure never rejects the other asset classes.
    // A miss keeps the last cached price, which the response below still returns.
    if (staleMetals.length > 0) {
      fetchTasks.push((async ()=>{
        await Promise.all(staleMetals.map(async (m)=>{
          try {
            const metal = await fetchMetalPrice(m);
            if (!metal) {
              warnings.push(`metal: ${m} unavailable, using cache`);
              return;
            }
            await upsertCache(makeKey("metal", m), {
              pricePerOz: metal.pricePerOz,
              currency: metal.currency,
              source: metal.source
            });
            await upsertMinuteHistory({
              asset_type: "commodity",
              symbol: m,
              price: metal.pricePerOz,
              currency: metal.currency,
              source: metal.source,
              sourceTimestamp: metal.timestamp
            });
          } catch (err) {
            console.error(`[METAL] ${m} update failed:`, err?.message || err);
            warnings.push(`metal: ${m} update failed`);
          }
        }));
      })());
    }
    // Forex (single base-sheet, then upserts) - run upserts concurrently
    if (staleForex.length > 0) {
      fetchTasks.push((async ()=>{
        const { rates, timestamp } = await fetchForexPairs(staleForex);
        const pairs = Object.keys(rates);
        await Promise.all(pairs.map(async (pair)=>{
          const rate = rates[pair];
          await upsertCache(makeKey("forex", pair), {
            price: rate,
            currency: pair.slice(3).toUpperCase(),
            source: "exchangerate-api"
          });
          await upsertMinuteHistory({
            asset_type: "forex",
            symbol: pair,
            price: rate,
            currency: pair.slice(3).toUpperCase(),
            source: "exchangerate-api",
            sourceTimestamp: timestamp
          });
        }));
      })());
    }
    await Promise.all(fetchTasks);
    // Return fresh-or-cached for all requested keys
    const finalCache = await getCache(keys);
    const out = {
      crypto: {},
      stocks: {},
      metals: {},
      forex: {},
      updatedAt: new Date().toISOString(),
      warnings
    };
    for (const id of cryptoIds){
      const row = finalCache.get(makeKey("crypto", id));
      if (row?.value?.price) {
        out.crypto[id] = {
          price: row.value.price,
          currency: row.value.currency,
          change24h: row.value.change24h
        };
      }
    }
    for (const s of stockSymbols){
      const row = finalCache.get(makeKey("stock", s));
      if (row?.value?.price) {
        out.stocks[s] = {
          price: row.value.price,
          currency: row.value.currency
        };
      }
    }
    for (const m of metalSymbols){
      const row = finalCache.get(makeKey("metal", m));
      if (row?.value?.pricePerOz) {
        out.metals[m] = {
          pricePerOz: row.value.pricePerOz,
          currency: row.value.currency
        };
      }
    }
    for (const p of forexPairs){
      const row = finalCache.get(makeKey("forex", p));
      if (row?.value?.price) {
        out.forex[p] = row.value.price;
      }
    }
    return new Response(JSON.stringify(out), {
      headers: {
        "content-type": "application/json",
        ...corsHeaders
      }
    });
  } catch (e) {
    console.error(e);
    // On error, return empty payload – clients fall back to last-known or local services
    return new Response(JSON.stringify({
      crypto: {},
      stocks: {},
      metals: {},
      forex: {},
      updatedAt: new Date().toISOString(),
      warnings: ["price-hub: request failed"]
    }), {
      headers: {
        "content-type": "application/json",
        ...corsHeaders
      },
      status: isCronRequest ? 502 : 200
    });
  }
});

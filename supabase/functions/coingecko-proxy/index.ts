// Deno Edge Function: CoinGecko search/discovery proxy
// Proxies requests to CoinGecko API to avoid CORS issues and maintain CSP
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
const ALLOWED_ORIGIN = Deno.env.get("ALLOWED_ORIGIN") || "*";
const COINGECKO_BASE = "https://api.coingecko.com/api/v3";

// CORS headers for browser requests
const corsHeaders = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, baggage, sentry-trace",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

serve(async (req) => {
  try {
    // Handle CORS preflight
    if (req.method === "OPTIONS") {
      return new Response("ok", { headers: corsHeaders });
    }

    // Only allow POST requests
    if (req.method !== "POST") {
      return new Response("Method Not Allowed", {
        status: 405,
        headers: corsHeaders
      });
    }

    // Authenticate the request
    const authHeader = req.headers.get('authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: {
          'content-type': 'application/json',
          ...corsHeaders
        }
      });
    }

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
    if (!user || error) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: {
          'content-type': 'application/json',
          ...corsHeaders
        }
      });
    }

    // Parse request body
    const body = await req.json();
    const { endpoint, query, perPage } = body;

    if (!endpoint || typeof endpoint !== 'string') {
      return new Response(JSON.stringify({ error: 'Invalid endpoint parameter' }), {
        status: 400,
        headers: {
          'content-type': 'application/json',
          ...corsHeaders
        }
      });
    }

    // Determine which CoinGecko endpoint to use
    let coinGeckoUrl: string;

    switch (endpoint) {
      case 'markets': // Popular cryptocurrencies by market cap
        const count = perPage || 8;
        coinGeckoUrl = `${COINGECKO_BASE}/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=${count}&page=1&sparkline=false`;
        break;

      case 'search': // Search cryptocurrencies by keyword
        if (!query || typeof query !== 'string') {
          return new Response(JSON.stringify({ error: 'Query parameter required for search' }), {
            status: 400,
            headers: {
              'content-type': 'application/json',
              ...corsHeaders
            }
          });
        }
        coinGeckoUrl = `${COINGECKO_BASE}/search?query=${encodeURIComponent(query.trim())}`;
        break;

      default:
        return new Response(JSON.stringify({ error: 'Invalid endpoint. Use "markets" or "search"' }), {
          status: 400,
          headers: {
            'content-type': 'application/json',
            ...corsHeaders
          }
        });
    }

    // Fetch from CoinGecko
    const response = await fetch(coinGeckoUrl, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });

    if (!response.ok) {
      throw new Error(`CoinGecko API error: ${response.status}`);
    }

    const data = await response.json();

    // Return the data
    return new Response(JSON.stringify(data), {
      headers: {
        "content-type": "application/json",
        ...corsHeaders
      }
    });

  } catch (e) {
    console.error('CoinGecko proxy error:', e);
    return new Response(JSON.stringify({
      error: 'Failed to fetch from CoinGecko',
      message: e.message
    }), {
      headers: {
        "content-type": "application/json",
        ...corsHeaders
      },
      status: 500
    });
  }
});

// Deno Edge Function: Yahoo Finance search proxy
// Proxies search requests to Yahoo Finance to avoid CORS issues in the browser
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
const ALLOWED_ORIGIN = Deno.env.get("ALLOWED_ORIGIN") || "*";
const YF_BASE = "https://query1.finance.yahoo.com";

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
    const { query, type } = body;

    if (!query || typeof query !== 'string') {
      return new Response(JSON.stringify({ error: 'Invalid query parameter' }), {
        status: 400,
        headers: {
          'content-type': 'application/json',
          ...corsHeaders
        }
      });
    }

    // Determine which Yahoo Finance endpoint to use based on type
    let yahooUrl: string;

    switch (type) {
      case 'securities': // Stocks and ETFs
      case 'crypto':     // Cryptocurrencies
        // Both use the same search endpoint, filtering happens client-side
        yahooUrl = `${YF_BASE}/v1/finance/search?q=${encodeURIComponent(query.trim())}&quotesCount=${type === 'crypto' ? '15' : '10'}&newsCount=0`;
        break;

      case 'quote': // Get specific quote
        yahooUrl = `${YF_BASE}/v8/finance/chart/${encodeURIComponent(query.trim())}?interval=1d&range=1d&includePrePost=false`;
        break;

      default:
        return new Response(JSON.stringify({ error: 'Invalid type parameter' }), {
          status: 400,
          headers: {
            'content-type': 'application/json',
            ...corsHeaders
          }
        });
    }

    // Fetch from Yahoo Finance
    const response = await fetch(yahooUrl, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });

    if (!response.ok) {
      throw new Error(`Yahoo Finance API error: ${response.status}`);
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
    console.error('Yahoo search proxy error:', e);
    return new Response(JSON.stringify({
      error: 'Failed to fetch from Yahoo Finance',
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

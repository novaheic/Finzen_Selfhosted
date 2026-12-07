// Deno Edge Function: delete all data for the authenticated user and remove auth account
// Requires env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, baggage, sentry-trace",
  "Access-Control-Allow-Methods": "POST, DELETE, OPTIONS"
};
async function tryDelete(client, table, filters) {
  try {
    // In supabase-js v2, filter methods like eq() are available after .delete()/select()/update()
    const delBuilder = client.from(table).delete();
    const { error } = await filters(delBuilder);
    if (error) {
      // Ignore missing table errors in case optional tables aren't present
      if (error?.code === "42P01") return; // undefined_table
      throw error;
    }
  } catch (e) {
    // Re-throw; caller will aggregate
    throw new Error(`[${table}] ${e instanceof Error ? e.message : String(e)}`);
  }
}
serve(async (req)=>{
  try {
    // CORS preflight
    if (req.method === "OPTIONS") {
      return new Response("ok", {
        headers: corsHeaders,
        status: 200
      });
    }
    if (req.method !== "POST" && req.method !== "DELETE") {
      return new Response("Method Not Allowed", {
        status: 405,
        headers: corsHeaders
      });
    }
    
    // Lazily create client so preflight can succeed even if env missing during local setup
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
    
    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !SUPABASE_ANON_KEY) {
      return new Response(JSON.stringify({
        error: "Server not configured"
      }), {
        status: 500,
        headers: {
          "content-type": "application/json",
          ...corsHeaders
        }
      });
    }
    
    // Extract JWT from Authorization header
    const authHeader = req.headers.get("Authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return new Response(JSON.stringify({
        error: "Missing or invalid Authorization header"
      }), {
        status: 401,
        headers: {
          "content-type": "application/json",
          ...corsHeaders
        }
      });
    }
    
    const jwt = authHeader.replace("Bearer ", "");

    // Create service role client for admin operations
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: {
        persistSession: false
      }
    });

    // Cryptographically validate the JWT and resolve the user ID.
    // Do NOT trust the unsigned payload; verify the signature via the auth server.
    const { data: userData, error: userErr } = await supabase.auth.getUser(jwt);
    if (userErr || !userData?.user?.id) {
      console.error("Failed to validate JWT:", userErr);
      return new Response(JSON.stringify({
        error: "Invalid or expired token"
      }), {
        status: 401,
        headers: {
          "content-type": "application/json",
          ...corsHeaders
        }
      });
    }
    const userId = userData.user.id;
    // Delete in dependency-safe order
    // 1) Transactions (references accounts)
    await tryDelete(supabase, "transactions", (q)=>q.eq("user_id", userId));
    // 2) Budget entries
    await tryDelete(supabase, "budget_entries", (q)=>q.eq("user_id", userId));
    // 3) Budget categories (delete subs first, then masters)
    await tryDelete(supabase, "budget_categories", (q)=>q.eq("user_id", userId).not("parent_id", "is", null));
    await tryDelete(supabase, "budget_categories", (q)=>q.eq("user_id", userId).is("parent_id", null));
    // 4) Transaction tags (auxiliary)
    await tryDelete(supabase, "transaction_tags", (q)=>q.eq("user_id", userId));
    // 5) Accounts (after transactions are gone)
    await tryDelete(supabase, "accounts", (q)=>q.eq("user_id", userId));
    // 6) Net worth history (if present)
    await tryDelete(supabase, "net_worth_history", (q)=>q.eq("user_id", userId));
    // 7) Finally remove auth user (cascades to public.users via FK/trigger)
    const { error: delAuthErr } = await supabase.auth.admin.deleteUser(userId);
    if (delAuthErr) throw delAuthErr;
    return new Response(JSON.stringify({
      success: true
    }), {
      headers: {
        "content-type": "application/json",
        ...corsHeaders
      },
      status: 200
    });
  } catch (e) {
    console.error("delete-user error:", e);
    return new Response(JSON.stringify({
      error: e instanceof Error ? e.message : String(e)
    }), {
      status: 500,
      headers: {
        "content-type": "application/json",
        ...corsHeaders
      }
    });
  }
});

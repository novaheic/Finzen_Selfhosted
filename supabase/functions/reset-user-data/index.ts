// Deno Edge Function: reset all data for the authenticated user but keep the account
// Requires env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, baggage, sentry-trace",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
async function tryDelete(client, table, filters) {
  try {
    // In supabase-js v2, filter methods like eq() are available after .delete()/select()/update()
    const delBuilder = client.from(table).delete();
    const { data, error, count } = await filters(delBuilder).select('*', { count: 'exact', head: true });
    if (error) {
      // Ignore missing table errors in case optional tables aren't present
      if (error?.code === "42P01") return { deleted: 0 }; // undefined_table
      throw error;
    }
    // Return count of deleted rows for verification
    return { deleted: count || 0 };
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
    if (req.method !== "POST") {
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
    const authHeader = req.headers.get("Authorization") || req.headers.get("authorization");
    if (!authHeader || !authHeader.toLowerCase().startsWith("bearer ")) {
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
    
    const jwt = authHeader.split(" ")[1];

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
    // Delete in dependency-safe order (same as delete-user but WITHOUT deleting auth user)
    // Track deletion results for verification
    const results = {
      transactions: await tryDelete(supabase, "transactions", (q)=>q.eq("user_id", userId)),
      budget_entries: await tryDelete(supabase, "budget_entries", (q)=>q.eq("user_id", userId)),
      budget_categories_subs: await tryDelete(supabase, "budget_categories", (q)=>q.eq("user_id", userId).not("parent_id", "is", null)),
      budget_categories: await tryDelete(supabase, "budget_categories", (q)=>q.eq("user_id", userId).is("parent_id", null)),
      transaction_tags: await tryDelete(supabase, "transaction_tags", (q)=>q.eq("user_id", userId)),
      accounts: await tryDelete(supabase, "accounts", (q)=>q.eq("user_id", userId)),
      net_worth_history: await tryDelete(supabase, "net_worth_history", (q)=>q.eq("user_id", userId)),
      user_achievements: await tryDelete(supabase, "user_achievements", (q)=>q.eq("user_id", userId)),
      user_stats: await tryDelete(supabase, "user_stats", (q)=>q.eq("user_id", userId))
    };

    // First, verify the user exists in public.users
    const { data: existingUser, error: checkError } = await supabase
      .from("users")
      .select("id, setup_completed")
      .eq("id", userId)
      .single();
    
    if (checkError) {
      console.error("Error checking user existence:", checkError);
      return new Response(JSON.stringify({
        error: `Failed to verify user: ${checkError.message || String(checkError)}`,
        deleted: results
      }), {
        status: 500,
        headers: {
          "content-type": "application/json",
          ...corsHeaders
        }
      });
    }

    if (!existingUser) {
      console.error("User not found in public.users table:", userId);
      return new Response(JSON.stringify({
        error: "User record not found in database",
        deleted: results
      }), {
        status: 500,
        headers: {
          "content-type": "application/json",
          ...corsHeaders
        }
      });
    }

    // Reset setup_completed using anon client (user's own session) instead of service role
    // This avoids session invalidation that happens with service role updates
    const anonClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: {
        headers: {
          Authorization: `Bearer ${jwt}`
        }
      },
      auth: { persistSession: false }
    });
    
    const { data: updateData, error: updateError } = await anonClient
      .from("users")
      .update({ setup_completed: false, updated_at: new Date().toISOString() })
      .eq("id", userId)
      .select();
    
    if (updateError) {
      console.error("Error resetting setup_completed:", updateError);
      return new Response(JSON.stringify({
        error: `Failed to reset setup_completed: ${updateError.message || String(updateError)}`,
        deleted: results
      }), {
        status: 500,
        headers: {
          "content-type": "application/json",
          ...corsHeaders
        }
      });
    }

    // Verify the update actually affected a row
    if (!updateData || updateData.length === 0) {
      console.error("Update did not affect any rows for user:", userId);
      return new Response(JSON.stringify({
        error: "Failed to reset setup_completed: No rows updated",
        deleted: results
      }), {
        status: 500,
        headers: {
          "content-type": "application/json",
          ...corsHeaders
        }
      });
    }

    // Verify the update actually changed the value
    if (updateData[0].setup_completed !== false) {
      console.error("Update did not change setup_completed to false. Current value:", updateData[0].setup_completed);
      return new Response(JSON.stringify({
        error: `Failed to reset setup_completed: Value is still ${updateData[0].setup_completed}`,
        deleted: results
      }), {
        status: 500,
        headers: {
          "content-type": "application/json",
          ...corsHeaders
        }
      });
    }

    // Note: We do NOT delete the auth user or public.users record - account is preserved
    return new Response(JSON.stringify({
      success: true,
      deleted: results,
      setup_completed_reset: true
    }), {
      headers: {
        "content-type": "application/json",
        ...corsHeaders
      },
      status: 200
    });
  } catch (e) {
    console.error("reset-user-data error:", e);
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


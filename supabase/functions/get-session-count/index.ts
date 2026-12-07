// Deno Edge Function: Get count of active sessions for authenticated user
// Requires env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, baggage, sentry-trace",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS"
};

serve(async (req) => {
  try {
    // CORS preflight
    if (req.method === "OPTIONS") {
      return new Response("ok", {
        headers: corsHeaders,
        status: 200
      });
    }

    if (req.method !== "POST" && req.method !== "GET") {
      return new Response(JSON.stringify({
        error: "Method Not Allowed"
      }), {
        status: 405,
        headers: {
          "content-type": "application/json",
          ...corsHeaders
        }
      });
    }

    // Lazily create client so preflight can succeed even if env missing during local setup
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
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

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: {
        persistSession: false
      }
    });

    // Extract and validate JWT
    const authHeader = req.headers.get("Authorization") || req.headers.get("authorization");
    if (!authHeader || !authHeader.toLowerCase().startsWith("bearer ")) {
      return new Response(JSON.stringify({
        error: "Missing Authorization bearer token"
      }), {
        status: 401,
        headers: {
          "content-type": "application/json",
          ...corsHeaders
        }
      });
    }

    const jwt = authHeader.split(" ")[1];

    // Validate token and get user id
    const { data: userData, error: userErr } = await supabase.auth.getUser(jwt);
    if (userErr || !userData?.user?.id) {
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

    // Query auth.sessions table to count active sessions for this user
    // Supabase automatically deletes sessions when signOut() is called
    const { data: sessions, error } = await supabase.rpc("get_user_session_count", {
      p_user_id: userId
    });

    if (error) {
      console.error("Failed to query sessions:", error);
      return new Response(JSON.stringify({
        error: "Failed to fetch session count"
      }), {
        status: 500,
        headers: {
          "content-type": "application/json",
          ...corsHeaders
        }
      });
    }

    // The RPC function returns a table with a count column, so it should be an array
    const sessionCount = (sessions && sessions.length > 0 && sessions[0].count) ? Number(sessions[0].count) : 0;

    return new Response(JSON.stringify({
      sessionCount
    }), {
      headers: {
        "content-type": "application/json",
        ...corsHeaders
      },
      status: 200
    });
  } catch (e) {
    console.error("get-session-count error:", e);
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

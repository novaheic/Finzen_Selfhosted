// Deno Edge Function: Revoke all active sessions for the authenticated user
// This explicitly deletes all session records for the user from auth.sessions table
// Requires env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, baggage, sentry-trace",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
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

    if (req.method !== "POST") {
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

    // Get request body to check if specific session_id was provided
    let sessionId: string | null = null;
    let exceptSessionId: string | null = null;
    try {
      if (req.method === "POST") {
        const body = await req.json();
        sessionId = body.sessionId || null;
        exceptSessionId = body.exceptSessionId || null;
      }
    } catch {
      // If body parsing fails, continue without sessionId (will delete all)
    }

    // Delete sessions using raw SQL (via RPC)
    // If exceptSessionId is provided, delete all sessions EXCEPT that one
    // If sessionId is provided, delete only that session
    // Otherwise, delete all sessions for this user
    const { data, error } = await supabase.rpc("revoke_sessions", {
      p_user_id: userId,
      p_session_id: sessionId,
      p_except_session_id: exceptSessionId
    });

    if (error) {
      console.error("Failed to revoke sessions:", error);
      return new Response(JSON.stringify({
        error: "Failed to revoke sessions"
      }), {
        status: 500,
        headers: {
          "content-type": "application/json",
          ...corsHeaders
        }
      });
    }

    let message = "All sessions have been revoked";
    if (sessionId) {
      message = "Session revoked";
    } else if (exceptSessionId) {
      message = "All other sessions have been revoked";
    }

    return new Response(JSON.stringify({
      success: true,
      message
    }), {
      headers: {
        "content-type": "application/json",
        ...corsHeaders
      },
      status: 200
    });
  } catch (e) {
    console.error("revoke-all-sessions error:", e);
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

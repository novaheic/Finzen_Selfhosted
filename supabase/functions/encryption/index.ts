// Deno Edge Function: encryption
//
// Provides per-user encryption material to the authenticated browser WITHOUT
// ever exposing the master secret to the client bundle.
//
//   action "get-key"    -> returns the user's AES-256 key bytes (PBKDF2-derived,
//                          one-way, safe to send to the browser).
//   action "hash-names" -> computes deterministic HMAC name hashes server-side.
//                          The HMAC key IS the master secret, so it must never
//                          leave the server; only the resulting hashes are returned.
//
// The user identity is taken from the verified JWT (auth.getUser) — a client
// can only ever obtain its own key / hashes, never another user's.
//
// Requires env: SUPABASE_URL, SUPABASE_ANON_KEY, ENCRYPTION_MASTER_SECRET
//
// Derivation here is byte-for-byte identical to the previous in-browser logic
// (PBKDF2: salt=userId, 100k iterations, SHA-256; HMAC-SHA-256 over trimmed name),
// so existing encrypted data and name_hash uniqueness constraints keep working.

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, baggage, sentry-trace",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

async function deriveAesKeyBytes(userId: string, masterSecret: string): Promise<string> {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(masterSecret + userId),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: new TextEncoder().encode(userId),
      iterations: 100000,
      hash: "SHA-256"
    },
    keyMaterial,
    256
  );
  return bytesToBase64(new Uint8Array(bits));
}

async function computeNameHash(name: string, userId: string, masterSecret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(masterSecret + userId),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(name.trim()));
  return bytesToBase64(new Uint8Array(signature));
}

serve(async (req) => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json", ...corsHeaders }
    });

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders, status: 200 });
  }

  try {
    if (req.method !== "POST") return json({ error: "Method Not Allowed" }, 405);

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
    const MASTER_SECRET = Deno.env.get("ENCRYPTION_MASTER_SECRET");
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !MASTER_SECRET) {
      return json({ error: "Server not configured" }, 500);
    }

    // Extract and cryptographically verify the caller's JWT.
    const authHeader = req.headers.get("Authorization") || req.headers.get("authorization");
    if (!authHeader || !authHeader.toLowerCase().startsWith("bearer ")) {
      return json({ error: "Missing Authorization bearer token" }, 401);
    }
    const jwt = authHeader.split(" ")[1];

    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false }
    });
    const { data: userData, error: userErr } = await supabase.auth.getUser(jwt);
    if (userErr || !userData?.user?.id) {
      return json({ error: "Invalid or expired token" }, 401);
    }
    const userId = userData.user.id;

    const body = await req.json().catch(() => ({} as Record<string, unknown>));
    const action = (body?.action as string) || "get-key";

    if (action === "get-key") {
      const key = await deriveAesKeyBytes(userId, MASTER_SECRET);
      return json({ key });
    }

    if (action === "hash-names") {
      const names: unknown = body?.names;
      const list = Array.isArray(names) ? names : [];
      const hashes: Record<string, string> = {};
      for (const name of list) {
        if (typeof name === "string") {
          hashes[name] = await computeNameHash(name, userId, MASTER_SECRET);
        }
      }
      return json({ hashes });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    console.error("encryption function error:", e);
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});

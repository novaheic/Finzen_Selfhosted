import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // This function allows unauthenticated access (uses anon key via apikey header)
    // Supabase automatically validates the apikey header
    // We accept requests with either:
    // 1. Bearer token (authenticated users)
    // 2. apikey header with anon key (unauthenticated, like during signup)
    
    const { email, app_url } = await req.json()

    if (!email) {
      return new Response(
        JSON.stringify({ error: 'Email is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    
    const supabase = createClient(supabaseUrl, supabaseServiceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false
      }
    })

    // Check if a confirmed user with this email already exists
    const { data: existingUsers, error: checkError } = await supabase.auth.admin.listUsers()
    
    if (checkError) {
      throw checkError
    }

    const existingUser = existingUsers.users.find(u => 
      u.email === email && u.email_confirmed_at !== null
    )

    if (!existingUser) {
      // Email doesn't exist, no need to send duplicate signup email
      return new Response(
        JSON.stringify({ message: 'Email not found in existing users' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Send magic link email to existing user
    // This will send them an email with a link they can use to sign in
    // Note: Customize the "Magic Link" email template in Supabase Dashboard
    // (Authentication > Email Templates > Magic Link) to say:
    // "You already have an account with Finzen. Click here to sign in."
    const loginUrl = app_url || `${supabaseUrl.replace('.supabase.co', '')}/login`
    
    // Create a regular client (not admin) to send the magic link email
    // Using the anon key allows us to use signInWithOtp which actually sends emails
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
    const publicSupabase = createClient(supabaseUrl, anonKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false
      }
    })

    // Send magic link email using signInWithOtp
    // This will only send if the user exists (due to Supabase's security model)
    const { error: emailError } = await publicSupabase.auth.signInWithOtp({
      email: email,
      options: {
        emailRedirectTo: loginUrl,
        shouldCreateUser: false // Don't create user if they don't exist
      }
    })

    if (emailError) {
      // If signInWithOtp fails, it might be because the user doesn't exist
      // or email is not confirmed. We'll still return success to prevent enumeration
      console.warn('Could not send magic link email:', emailError)
      // Return success anyway to prevent email enumeration
    }
    
    return new Response(
      JSON.stringify({ 
        message: 'Magic link email sent to existing user (if account exists)',
        note: 'Customize the "Magic Link" email template in Supabase Dashboard to show "You already have an account" message'
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )

  } catch (error) {
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})


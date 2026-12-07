import { serve } from "https://deno.land/std@0.168.0/http/server.ts"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, baggage, sentry-trace',
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { email, marketing_opt_in } = await req.json()

    if (!email) {
      return new Response(
        JSON.stringify({ error: 'Email is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const resendApiKey = Deno.env.get('RESEND_API_KEY')
    if (!resendApiKey) {
      console.error('RESEND_API_KEY environment variable is not set')
      return new Response(
        JSON.stringify({ error: 'Resend API key not configured' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Get audience ID from environment or use default
    // In Resend free tier, you have one audience - get the ID from Resend dashboard
    const audienceId = Deno.env.get('RESEND_AUDIENCE_ID') || 'default'

    // Always ensure contact exists in audience, then update subscription status
    // First, try to add the contact (will succeed if new, or return 409 if exists)
    const addUrl = `https://api.resend.com/audiences/${audienceId}/contacts`
    const addResponse = await fetch(addUrl, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: email,
        unsubscribed: !marketing_opt_in, // Set subscription status based on opt-in
      }),
    })

    // If contact already exists (409), update it instead
    if (addResponse.status === 409 || addResponse.status === 200) {
      // Contact exists or was just created, update subscription status
      const updateUrl = `https://api.resend.com/audiences/${audienceId}/contacts/${encodeURIComponent(email)}`
      const updateResponse = await fetch(updateUrl, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          unsubscribed: !marketing_opt_in, // false = subscribed, true = unsubscribed
        }),
      })

      if (!updateResponse.ok) {
        const errorText = await updateResponse.text()
        console.error('Resend API error updating contact:', updateResponse.status, errorText)
        
        // For errors, log but don't throw (don't block settings update)
        return new Response(
          JSON.stringify({
            message: 'Failed to update contact subscription status in Resend, but operation completed',
            error: errorText
          }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      const result = await updateResponse.json()
      
      return new Response(
        JSON.stringify({
          message: marketing_opt_in 
            ? 'Successfully subscribed contact in Resend' 
            : 'Successfully unsubscribed contact in Resend',
          data: result
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // If POST failed for other reasons, log but don't throw
    if (!addResponse.ok) {
      const errorText = await addResponse.text()
      console.error('Resend API error adding contact:', addResponse.status, errorText)
      
      return new Response(
        JSON.stringify({
          message: 'Failed to sync to Resend, but operation completed',
          error: errorText
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Contact was successfully added with correct subscription status
    const result = await addResponse.json()
    
    return new Response(
      JSON.stringify({
        message: marketing_opt_in 
          ? 'Successfully added and subscribed contact in Resend' 
          : 'Successfully added contact as unsubscribed in Resend',
        data: result
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )

  } catch (error) {
    // Log error but return success to not block registration
    console.error('Error syncing to Resend:', error)
    return new Response(
      JSON.stringify({ 
        message: 'Error syncing to Resend, but operation completed',
        error: error instanceof Error ? error.message : 'Unknown error'
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})


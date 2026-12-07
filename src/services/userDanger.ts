import { supabaseRequest } from '@/supabase/request'

export async function deleteUserAccount(): Promise<{ error: string | null }> {
  try {
    // Get fresh access token
    const { data: sessionData } = await supabaseRequest<{ session: any }>(
      client => client.auth.getSession(),
      { context: 'userDanger.deleteAccount.getSession', suppressAuthHandling: true, returnResponse: true }
    )
    const accessToken = sessionData?.session?.access_token

    if (!accessToken) {
      return { error: 'No access token available' }
    }

    // Use direct fetch to ensure Authorization header is sent properly
    const functionUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/delete-user`
    const response = await fetch(functionUrl, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'apikey': import.meta.env.VITE_SUPABASE_ANON_KEY
      }
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ error: 'Unknown error' }))
      return { error: errorData.error || `Failed with status ${response.status}` }
    }

    return { error: null }
  } catch (e: unknown) {
    return { error: e instanceof Error ? e.message : 'Failed to delete account' }
  }
}

export async function resetUserData(): Promise<{ error: string | null }> {
  try {
    // Get fresh access token
    const { data: sessionData } = await supabaseRequest<{ session: any }>(
      client => client.auth.getSession(),
      { context: 'userDanger.resetData.getSession', suppressAuthHandling: true, returnResponse: true }
    )
    const accessToken = sessionData?.session?.access_token

    if (!accessToken) {
      return { error: 'No access token available' }
    }

    // Use direct fetch to ensure Authorization header is sent properly
    const functionUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/reset-user-data`
    const response = await fetch(functionUrl, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'apikey': import.meta.env.VITE_SUPABASE_ANON_KEY
      }
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ error: 'Unknown error' }))
      return { error: errorData.error || `Failed with status ${response.status}` }
    }

    const responseData = await response.json()
    
    // Check for Edge Function response body error
    if (responseData?.error) {
      return { error: typeof responseData.error === 'string' ? responseData.error : 'Failed to reset data' }
    }

    // Verify success
    if (!responseData?.success) {
      return { error: 'Reset completed but response format was unexpected' }
    }

    return { error: null }
  } catch (e: unknown) {
    return { error: e instanceof Error ? e.message : 'Failed to reset data' }
  }
}



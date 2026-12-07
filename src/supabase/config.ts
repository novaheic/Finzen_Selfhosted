const configuredUrl = import.meta.env.VITE_SUPABASE_URL as string

export const supabaseUrl = configuredUrl === 'same-origin' ? window.location.origin : configuredUrl
export const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string

import { createClient } from '@supabase/supabase-js'

// Accept the address however it was copied: drop a trailing /rest/v1/ or slash,
// since Supabase's Data API page shows it that way.
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)
  ?.trim()
  .replace(/\/(rest|auth|functions)\/v1\/?$/, '')
  .replace(/\/+$/, '')
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim()

/** False until the Supabase project's address and key are filled in. */
export const isConfigured = Boolean(url && key)

export const supabase = createClient(url || 'https://example.supabase.co', key || 'missing-key', {
  // pkce keeps login links in the query string, so they don't clash with the app's #/ routes.
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
})

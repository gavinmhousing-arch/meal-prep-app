import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Household, Profile } from './types'

interface SessionState {
  loading: boolean
  session: Session | null
  profile: Profile | null
  household: Household | null
  members: Profile[]
  loadError: string | null
  refresh: () => Promise<void>
}

const SessionContext = createContext<SessionState | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true)
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [household, setHousehold] = useState<Household | null>(null)
  const [members, setMembers] = useState<Profile[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)

  const load = useCallback(async (s: Session | null) => {
    setSession(s)
    if (!s) {
      setProfile(null)
      setHousehold(null)
      setMembers([])
      setLoading(false)
      return
    }
    const { data: p, error } = await supabase.from('profiles').select('*').eq('id', s.user.id).maybeSingle()
    if (error) console.error('Could not load profile:', error.message)
    setLoadError(error ? error.message : null)
    setProfile(p as Profile | null)
    if (p?.household_id) {
      const [{ data: h }, { data: m }] = await Promise.all([
        supabase.from('households').select('*').eq('id', p.household_id).maybeSingle(),
        supabase.from('profiles').select('*').eq('household_id', p.household_id),
      ])
      setHousehold(h as Household | null)
      setMembers((m as Profile[]) ?? [])
    } else {
      setHousehold(null)
      setMembers([])
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => load(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      // Token refreshes don't change who is signed in; skip the reload.
      if (event === 'TOKEN_REFRESHED') {
        setSession(s)
        return
      }
      // Run outside the auth callback, as Supabase recommends.
      setTimeout(() => load(s), 0)
    })
    return () => sub.subscription.unsubscribe()
  }, [load])

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.getSession()
    await load(data.session)
  }, [load])

  return (
    <SessionContext.Provider value={{ loading, session, profile, household, members, loadError, refresh }}>
      {children}
    </SessionContext.Provider>
  )
}

export function useSession() {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error('useSession must be used inside SessionProvider')
  return ctx
}

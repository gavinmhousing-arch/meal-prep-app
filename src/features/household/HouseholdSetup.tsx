import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useSession } from '../../lib/session'

export default function HouseholdSetup() {
  const { profile, loadError, refresh } = useSession()
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(fn: () => PromiseLike<{ error: { message: string } | null }>) {
    setBusy(true)
    setError(null)
    const { error } = await fn()
    if (error) setError(error.message)
    else await refresh()
    setBusy(false)
  }

  return (
    <div className="app stack">
      <div>
        <h1>Hi{profile?.display_name ? `, ${profile.display_name}` : ''} 👋</h1>
        <p className="muted">
          Meals are shared through a household. One of you creates it, then the other joins with the invite code.
        </p>
      </div>

      <div className="card stack">
        <h2>Start a household</h2>
        <div>
          <label htmlFor="hname">Name (optional)</label>
          <input id="hname" placeholder="e.g. The Smiths" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <button className="btn block" disabled={busy} onClick={() => run(() => supabase.rpc('create_household', { p_name: name }))}>
          Create household
        </button>
      </div>

      <div className="card stack">
        <h2>Join your partner</h2>
        <div>
          <label htmlFor="code">Invite code</label>
          <input
            id="code"
            placeholder="8 letters/numbers"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            autoCapitalize="characters"
            autoComplete="off"
          />
        </div>
        <button
          className="btn secondary block"
          disabled={busy || code.trim().length < 4}
          onClick={() => run(() => supabase.rpc('join_household', { p_code: code }))}
        >
          Join household
        </button>
        <p className="small muted">Your partner finds the code in Settings after creating the household.</p>
      </div>

      {loadError && <div className="notice error">Couldn't load your account: {loadError}</div>}
      {error && <div className="notice error">{error}</div>}
      <button className="btn ghost block" onClick={() => supabase.auth.signOut()}>Sign out</button>
    </div>
  )
}

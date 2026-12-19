import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useSession } from '../../lib/session'
import { DAY_NAMES } from '../grocery/trip'
import { listRecipes } from '../meals/api'

export default function SettingsPage() {
  const { session, profile, household, members, refresh } = useSession()
  const [name, setName] = useState(profile?.display_name ?? '')
  const [householdName, setHouseholdName] = useState(household?.name ?? '')
  const [newPassword, setNewPassword] = useState('')
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const appUrl = window.location.origin + window.location.pathname
  const shortcutUrl = `${appUrl}#/meals/new?url=`

  function done(message: string) {
    setError(null)
    setStatus(message)
    setTimeout(() => setStatus(null), 2500)
  }

  async function saveNames() {
    if (!profile) return
    const { error: e1 } = await supabase.from('profiles').update({ display_name: name.trim() || null }).eq('id', profile.id)
    const { error: e2 } = household
      ? await supabase.from('households').update({ name: householdName.trim() || 'Our household' }).eq('id', household.id)
      : { error: null }
    if (e1 || e2) setError((e1 ?? e2)!.message)
    else {
      await refresh()
      done('Saved')
    }
  }

  async function saveShopDay(day: number) {
    if (!household) return
    const { error } = await supabase.from('households').update({ shop_day: day }).eq('id', household.id)
    if (error) setError(error.message)
    else {
      await refresh()
      done('Saved')
    }
  }

  async function shareInvite() {
    if (!household) return
    const text = `Join our Meal Prep household! Open ${appUrl}, create an account, then enter invite code ${household.invite_code}`
    if (navigator.share) await navigator.share({ text }).catch(() => {})
    else {
      await navigator.clipboard.writeText(text)
      done('Invite copied')
    }
  }

  async function changePassword() {
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) setError(error.message)
    else {
      setNewPassword('')
      done('Password changed')
    }
  }

  async function exportBackup() {
    const recipes = await listRecipes()
    const blob = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), recipes }, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `meal-prep-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  async function leave() {
    if (!confirm('Leave this household? You will stop seeing its meals until you join again.')) return
    const { error } = await supabase.rpc('leave_household')
    if (error) setError(error.message)
    else await refresh()
  }

  return (
    <div className="app stack">
      <h1>Settings</h1>
      {status && <div className="notice warn">{status}</div>}
      {error && <div className="notice error">{error}</div>}

      <div className="card stack">
        <h2>Household</h2>
        {household && (
          <>
            <p className="muted small" style={{ margin: 0 }}>Invite code for your partner:</p>
            <div className="code-box">{household.invite_code}</div>
            <button className="btn secondary block" onClick={shareInvite}>Send invite</button>
            <div>
              <label>Members</label>
              <p style={{ margin: 0 }}>{members.map((m) => m.display_name || 'Unnamed').join(', ')}</p>
            </div>
            <div>
              <label htmlFor="hname">Household name</label>
              <input id="hname" value={householdName} onChange={(e) => setHouseholdName(e.target.value)} />
            </div>
          </>
        )}
        <div>
          <label htmlFor="dname">Your name</label>
          <input id="dname" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <button className="btn block" onClick={saveNames}>Save</button>
      </div>

      <div className="card stack">
        <h2>Grocery shopping</h2>
        <div>
          <label htmlFor="shop-day">We shop on</label>
          <select id="shop-day" value={household?.shop_day ?? 0} onChange={(e) => saveShopDay(Number(e.target.value))}>
            {DAY_NAMES.map((d, i) => <option key={d} value={i}>{d}</option>)}
          </select>
          <p className="small muted" style={{ margin: '6px 0 0' }}>
            Each grocery list covers the meals cooked from that day until the next shopping day.
          </p>
        </div>
      </div>

      <div className="card stack">
        <h2>Save from TikTok & Instagram</h2>
        <p className="small" style={{ margin: 0 }}>
          Set up an Apple Shortcut once, and <b>Save Meal Prep</b> appears when you tap Share on a video:
        </p>
        <ol className="small" style={{ margin: 0, paddingLeft: 20 }}>
          <li>Open the <b>Shortcuts</b> app → tap <b>+</b>. Name it <b>Save Meal Prep</b>.</li>
          <li>Tap the <b>ⓘ</b> button → turn on <b>Show in Share Sheet</b>. Set it to receive <b>URLs</b> and <b>Text</b>.</li>
          <li>Add the action <b>URL Encode</b> (it uses the Shortcut Input).</li>
          <li>Add the action <b>Open URLs</b>, and set the URL to the address below, followed by the <b>URL Encoded Text</b> variable.</li>
        </ol>
        <input readOnly value={shortcutUrl} onFocus={(e) => e.target.select()} />
        <button className="btn secondary block" onClick={() => navigator.clipboard.writeText(shortcutUrl).then(() => done('Copied'))}>
          Copy address
        </button>
        <p className="small muted" style={{ margin: 0 }}>
          The shortcut opens the app in Safari, so sign in there once too. Or just copy the link in TikTok and tap Paste on the Add screen.
        </p>
      </div>

      <div className="card stack">
        <h2>Account</h2>
        <p className="small muted" style={{ margin: 0 }}>Signed in as {session?.user.email}</p>
        <div>
          <label htmlFor="pw">New password</label>
          <input id="pw" type="password" minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" />
        </div>
        <button className="btn secondary block" disabled={newPassword.length < 6} onClick={changePassword}>Change password</button>
        <button className="btn secondary block" onClick={exportBackup}>Download a backup of all meals</button>
        <button className="btn secondary block" onClick={() => supabase.auth.signOut()}>Sign out</button>
        {household && <button className="btn danger block" onClick={leave}>Leave household</button>}
      </div>
    </div>
  )
}

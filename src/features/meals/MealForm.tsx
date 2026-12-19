import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useSession } from '../../lib/session'
import type { Recipe, RecipeDraft } from '../../lib/types'
import { createRecipe, extractRecipe, findBySourceUrl, getRecipe, listRecipes, updateRecipe } from './api'
import { basisOf } from './servings'
import { DEFAULT_STYLES, PLATFORM_LABEL, findUrl } from './styles'

const EMPTY: RecipeDraft = {
  source_url: null,
  platform: 'other',
  title: '',
  author: null,
  thumbnail_url: null,
  style: 'Other',
  ingredients: [],
  instructions: [],
  servings: null,
  prep_time: null,
  notes: null,
  raw_text: null,
  favorite: false,
  est_servings: null,
  est_servings_basis: null,
}

function ListEditor({ label, items, onChange, multiline, placeholder }: {
  label: string
  items: string[]
  onChange: (items: string[]) => void
  multiline?: boolean
  placeholder: string
}) {
  const rows = items.length ? items : ['']
  const set = (i: number, v: string) => onChange(rows.map((r, j) => (j === i ? v : r)))
  const remove = (i: number) => onChange(rows.filter((_, j) => j !== i))
  return (
    <div className="list-editor">
      <label>{label}</label>
      {rows.map((v, i) => (
        <div className="item" key={i}>
          {multiline ? (
            <textarea value={v} placeholder={`${placeholder} ${i + 1}`} onChange={(e) => set(i, e.target.value)} />
          ) : (
            <input value={v} placeholder={placeholder} onChange={(e) => set(i, e.target.value)} />
          )}
          <button type="button" className="icon-btn" aria-label="Remove" onClick={() => remove(i)}>✕</button>
        </div>
      ))}
      <button type="button" className="btn ghost" onClick={() => onChange([...rows, ''])}>+ Add</button>
    </div>
  )
}

export default function MealForm() {
  const { id } = useParams()
  const editing = Boolean(id)
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { household } = useSession()

  // Step 1 (new meals): the link and optional pasted caption.
  const sharedText = params.get('url') ?? params.get('text') ?? ''
  const [link, setLink] = useState(findUrl(sharedText) ?? '')
  const [pasted, setPasted] = useState(sharedText && !findUrl(sharedText) ? sharedText : '')
  const [showPaste, setShowPaste] = useState(Boolean(pasted))
  const [step, setStep] = useState<'source' | 'details'>(editing ? 'details' : 'source')

  const [draft, setDraft] = useState<RecipeDraft>(EMPTY)
  const [styles, setStyles] = useState<string[]>(DEFAULT_STYLES)
  const [warnings, setWarnings] = useState<string[]>([])
  const [duplicate, setDuplicate] = useState<Recipe | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const autoStarted = useRef(false)

  useEffect(() => {
    listRecipes()
      .then((rs) => setStyles(Array.from(new Set([...rs.map((r) => r.style), ...DEFAULT_STYLES])).filter((s) => s !== 'Other')))
      .catch(() => {})
    if (id) {
      getRecipe(id).then((r) => {
        if (r) {
          const { id: _i, household_id: _h, added_by: _a, created_at: _c, updated_at: _u, ...rest } = r
          setDraft(rest)
        }
      })
    }
  }, [id])

  const set = <K extends keyof RecipeDraft>(key: K, value: RecipeDraft[K]) => setDraft((d) => ({ ...d, [key]: value }))

  async function pasteFromClipboard() {
    try {
      const text = await navigator.clipboard.readText()
      const url = findUrl(text)
      if (url) setLink(url)
      else {
        setPasted(text)
        setShowPaste(true)
      }
    } catch {
      setError('Your phone blocked pasting. Press and hold in the box, then tap Paste.')
    }
  }

  async function getRecipeFromSource() {
    setBusy(true)
    setError(null)
    setWarnings([])
    setDuplicate(null)
    try {
      const url = link.trim()
      const r = await extractRecipe({ url: url || undefined, text: pasted || undefined, styles })
      // Short links resolve to the full address, so check both.
      for (const candidate of new Set([url, r.source_url].filter(Boolean) as string[])) {
        const existing = await findBySourceUrl(candidate)
        if (existing) {
          setDuplicate(existing)
          break
        }
      }
      setDraft({
        ...EMPTY,
        source_url: r.source_url ?? (url || null),
        platform: r.platform,
        title: r.title,
        author: r.author,
        thumbnail_url: r.thumbnail_url,
        style: r.style || 'Other',
        ingredients: r.ingredients,
        instructions: r.instructions,
        servings: r.servings,
        prep_time: r.prep_time,
        raw_text: r.raw_text,
        est_servings: r.estimated_servings ?? null,
        est_servings_basis: r.estimated_servings ? basisOf(r.ingredients) : null,
      })
      setWarnings(r.warnings ?? [])
      setStep('details')
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }

  // Opened from the share shortcut with a link: start reading right away.
  useEffect(() => {
    if (!editing && link && sharedText && !autoStarted.current) {
      autoStarted.current = true
      getRecipeFromSource()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function save() {
    if (!household) return
    if (!draft.title.trim()) {
      setError('Give the meal a name.')
      return
    }
    setBusy(true)
    setError(null)
    const clean: RecipeDraft = {
      ...draft,
      title: draft.title.trim(),
      style: draft.style.trim() || 'Other',
      ingredients: draft.ingredients.map((s) => s.trim()).filter(Boolean),
      instructions: draft.instructions.map((s) => s.trim()).filter(Boolean),
      servings: draft.servings?.trim() || null,
      prep_time: draft.prep_time?.trim() || null,
      notes: draft.notes?.trim() || null,
      source_url: draft.source_url?.trim() || null,
    }
    try {
      const saved = id ? await updateRecipe(id, clean) : await createRecipe(household.id, clean)
      // A new meal, or one whose ingredients changed since its estimate, gets a fresh one on its page.
      const reestimate = clean.ingredients.length > 0 && clean.est_servings_basis !== basisOf(clean.ingredients) &&
        (!id || clean.est_servings_basis !== null)
      navigate(`/meals/${saved.id}`, { replace: true, state: { estimate: reestimate } })
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  if (step === 'source') {
    return (
      <div className="app stack">
        <div className="page-header">
          <h1>Add a meal</h1>
          <Link to="/" className="btn ghost">Cancel</Link>
        </div>
        <div className="card stack">
          <div>
            <label htmlFor="link">Link to the video or recipe</label>
            <div className="row">
              <input
                id="link"
                type="url"
                inputMode="url"
                placeholder="https://www.tiktok.com/…"
                value={link}
                onChange={(e) => setLink(e.target.value)}
              />
              <button type="button" className="btn secondary" onClick={pasteFromClipboard}>Paste</button>
            </div>
            <p className="small muted" style={{ marginTop: 6 }}>TikTok, Instagram Reels, YouTube or any recipe website.</p>
          </div>
          {showPaste ? (
            <div>
              <label htmlFor="pasted">Caption or recipe text (optional)</label>
              <textarea
                id="pasted"
                placeholder="Paste the caption here if the recipe is in it. Useful for Instagram."
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
              />
            </div>
          ) : (
            <button type="button" className="btn ghost" onClick={() => setShowPaste(true)}>+ Paste caption text too</button>
          )}
          {error && <div className="notice error">{error}</div>}
          <button className="btn block" disabled={busy || (!link.trim() && !pasted.trim())} onClick={getRecipeFromSource}>
            {busy ? <><span className="spinner" /> Reading the recipe…</> : 'Get recipe'}
          </button>
        </div>
        <button className="btn ghost block" onClick={() => setStep('details')}>Skip and type it in myself</button>
      </div>
    )
  }

  return (
    <div className="app stack">
      <div className="page-header">
        <h1>{editing ? 'Edit meal' : 'Check & save'}</h1>
        <button className="btn ghost" onClick={() => (editing ? navigate(-1) : setStep('source'))}>
          {editing ? 'Cancel' : 'Back'}
        </button>
      </div>

      {duplicate && (
        <div className="notice warn">
          You already saved this one: <Link to={`/meals/${duplicate.id}`}>{duplicate.title}</Link>
        </div>
      )}
      {warnings.map((w) => <div key={w} className="notice warn">{w}</div>)}

      <div className="card stack">
        {draft.thumbnail_url && (
          <img src={draft.thumbnail_url} alt="" className="hero" style={{ maxHeight: 220 }} />
        )}
        {draft.source_url && (
          <p className="small muted" style={{ margin: 0 }}>
            From {PLATFORM_LABEL[draft.platform]}{draft.author ? ` · ${draft.author}` : ''}
          </p>
        )}
        <div>
          <label htmlFor="title">Meal name</label>
          <input id="title" value={draft.title} onChange={(e) => set('title', e.target.value)} />
        </div>
        <div>
          <label htmlFor="style">Style</label>
          <input id="style" list="style-options" value={draft.style} onChange={(e) => set('style', e.target.value)} />
          <datalist id="style-options">
            {styles.map((s) => <option key={s} value={s} />)}
          </datalist>
          <div className="chips" style={{ marginTop: 8, marginBottom: 0 }}>
            {styles.slice(0, 15).map((s) => (
              <button key={s} type="button" className={`chip ${draft.style === s ? 'active' : ''}`} onClick={() => set('style', s)}>
                {s}
              </button>
            ))}
          </div>
        </div>
        <div className="row">
          <div className="grow">
            <label htmlFor="servings">Servings</label>
            <input id="servings" placeholder="e.g. 5 containers" value={draft.servings ?? ''} onChange={(e) => set('servings', e.target.value)} />
          </div>
          <div className="grow">
            <label htmlFor="time">Time</label>
            <input id="time" placeholder="e.g. 45 min" value={draft.prep_time ?? ''} onChange={(e) => set('prep_time', e.target.value)} />
          </div>
        </div>
      </div>

      <div className="card">
        <ListEditor label="Ingredients" placeholder="e.g. 2 lb chicken thighs" items={draft.ingredients} onChange={(v) => set('ingredients', v)} />
      </div>
      <div className="card">
        <ListEditor label="Steps" placeholder="Step" multiline items={draft.instructions} onChange={(v) => set('instructions', v)} />
      </div>

      <div className="card stack">
        <div>
          <label htmlFor="notes">Notes</label>
          <textarea id="notes" placeholder="Swaps, tips, what you thought…" value={draft.notes ?? ''} onChange={(e) => set('notes', e.target.value)} />
        </div>
        <div>
          <label htmlFor="source">Original link</label>
          <input id="source" type="url" value={draft.source_url ?? ''} onChange={(e) => set('source_url', e.target.value)} />
        </div>
      </div>

      {error && <div className="notice error">{error}</div>}
      <button className="btn block" disabled={busy} onClick={save}>
        {busy ? <span className="spinner" /> : editing ? 'Save changes' : 'Save meal'}
      </button>
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useSession } from '../../lib/session'
import type { Recipe, RecipeDraft } from '../../lib/types'
import { createRecipe, extractRecipe, findBySourceUrl, getRecipe, listRecipes, savePicture, updateRecipe } from './api'
import { MAX_PHOTOS, preparePhoto, type RecipePhoto } from './photos'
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
  macro_calories: null,
  macro_protein: null,
  macro_carbs: null,
  macro_fat: null,
  macros_estimated: false,
}

const MACRO_FIELDS = [
  { key: 'macro_calories', label: 'Calories', unit: '' },
  { key: 'macro_protein', label: 'Protein', unit: 'g' },
  { key: 'macro_carbs', label: 'Carbs', unit: 'g' },
  { key: 'macro_fat', label: 'Fat', unit: 'g' },
] as const

/** A typed-in macro: blank = not given; otherwise a number (calories rounded to whole). */
function macroValue(text: string, whole: boolean): number | null {
  const n = Number(text.replace(',', '.'))
  if (!text.trim() || !Number.isFinite(n) || n < 0) return null
  return whole ? Math.round(n) : Math.round(n * 10) / 10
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

  // Photos of the recipe (cookbook pages, screenshots, cards) and which one becomes the meal's picture.
  const [photos, setPhotos] = useState<RecipePhoto[]>([])
  const [addingPhotos, setAddingPhotos] = useState(false)
  const photoInput = useRef<HTMLInputElement>(null)
  const [linkThumb, setLinkThumb] = useState<string | null>(null)
  const [picture, setPicture] = useState<number | 'link' | null>(null)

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

  async function addPhotos(files: FileList | null) {
    if (!files?.length) return
    setError(null)
    const room = MAX_PHOTOS - photos.length
    const picked = Array.from(files).slice(0, Math.max(0, room))
    if (files.length > room) setError(`Up to ${MAX_PHOTOS} photos per recipe, so only the first ${room} were added.`)
    setAddingPhotos(true)
    try {
      const ready: RecipePhoto[] = []
      for (const f of picked) ready.push(await preparePhoto(f))
      setPhotos((p) => [...p, ...ready])
    } catch (e) {
      setError((e as Error).message)
    }
    setAddingPhotos(false)
    if (photoInput.current) photoInput.current.value = ''
  }

  async function getRecipeFromSource() {
    setBusy(true)
    setError(null)
    setWarnings([])
    setDuplicate(null)
    try {
      const url = link.trim()
      const r = await extractRecipe({
        url: url || undefined,
        text: pasted || undefined,
        photos: photos.length ? photos.map((p) => p.data) : undefined,
        styles,
      })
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
        macro_calories: r.macros?.calories != null ? Math.round(r.macros.calories) : null,
        macro_protein: r.macros?.protein_g ?? null,
        macro_carbs: r.macros?.carbs_g ?? null,
        macro_fat: r.macros?.fat_g ?? null,
      })
      setLinkThumb(r.thumbnail_url)
      const shown = typeof r.picture_photo === 'number' && r.picture_photo < photos.length ? r.picture_photo : null
      setPicture(shown ?? (r.thumbnail_url ? 'link' : null))
      setWarnings(r.warnings ?? [])
      setStep('details')
      window.scrollTo(0, 0) // show the "Check this" notes at the top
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
      if (!editing && photos.length) {
        clean.thumbnail_url = typeof picture === 'number'
          ? await savePicture(photos[picture].data)
          : picture === 'link' ? linkThumb : null
      }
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
          <div>
            <label>Or photos of the recipe</label>
            {photos.length > 0 && (
              <div className="photo-grid">
                {photos.map((p, i) => (
                  <div key={p.id} className="photo-tile">
                    <img src={p.preview} alt={`Photo ${i + 1}`} />
                    <span className="photo-num">{i + 1}</span>
                    <button
                      type="button"
                      className="photo-remove"
                      aria-label={`Remove photo ${i + 1}`}
                      onClick={() => setPhotos((ps) => ps.filter((x) => x.id !== p.id))}
                    >✕</button>
                  </div>
                ))}
              </div>
            )}
            <input
              ref={photoInput}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => addPhotos(e.target.files)}
            />
            {photos.length < MAX_PHOTOS && (
              <button type="button" className="btn secondary block" disabled={addingPhotos} onClick={() => photoInput.current?.click()}>
                {addingPhotos ? <><span className="spinner" /> Adding…</> : photos.length ? '📷 Add another photo' : '📷 Add photos'}
              </button>
            )}
            <p className="small muted" style={{ marginTop: 6 }}>
              Cookbook pages, screenshots or recipe cards. Take a photo or pick from your library. Add pages in order, up to {MAX_PHOTOS}.
            </p>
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
          <button className="btn block" disabled={busy || addingPhotos || (!link.trim() && !pasted.trim() && !photos.length)} onClick={getRecipeFromSource}>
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
        {!editing && photos.length > 0 ? (
          <div>
            <label>Meal picture</label>
            {picture !== null && (
              <img
                src={picture === 'link' ? linkThumb ?? '' : photos[picture]?.preview}
                alt=""
                className="hero"
                style={{ maxHeight: 220, marginBottom: 8 }}
              />
            )}
            <div className="photo-grid">
              {linkThumb && (
                <button type="button" className={`photo-tile pick ${picture === 'link' ? 'active' : ''}`} onClick={() => setPicture('link')}>
                  <img src={linkThumb} alt="Picture from the link" />
                </button>
              )}
              {photos.map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  className={`photo-tile pick ${picture === i ? 'active' : ''}`}
                  aria-label={`Use photo ${i + 1}`}
                  onClick={() => setPicture(i)}
                >
                  <img src={p.preview} alt="" />
                  <span className="photo-num">{i + 1}</span>
                </button>
              ))}
              <button type="button" className={`photo-tile pick none ${picture === null ? 'active' : ''}`} onClick={() => setPicture(null)}>
                No picture
              </button>
            </div>
            <p className="small muted" style={{ marginTop: 6, marginBottom: 0 }}>
              Tap the photo to show on this meal. The other photos aren't kept.
            </p>
          </div>
        ) : draft.thumbnail_url && (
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
        <label>Macros per serving</label>
        <div className="macro-grid">
          {MACRO_FIELDS.map((f) => (
            <div key={f.key}>
              <label htmlFor={f.key} className="small muted">{f.label}{f.unit ? ` (${f.unit})` : ''}</label>
              <input
                id={f.key}
                type="number"
                inputMode="decimal"
                min={0}
                step={f.unit ? 0.1 : 1}
                value={draft[f.key] ?? ''}
                onChange={(e) => {
                  set(f.key, macroValue(e.target.value, !f.unit))
                  set('macros_estimated', false) // typed or fixed by hand
                }}
              />
            </div>
          ))}
        </div>
        <p className="small muted" style={{ margin: '6px 0 0' }}>
          {draft.macros_estimated
            ? 'Estimated by Claude from the ingredients. Change any number to fix it.'
            : "As the recipe states them, for one of its servings. Leave blank if it doesn't say."}
        </p>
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
      {!editing && photos.length > 0 && (
        <p className="small muted center" style={{ margin: 0 }}>Check the amounts against your photos before saving.</p>
      )}
    </div>
  )
}

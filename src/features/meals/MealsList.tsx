import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Thumb from '../../components/Thumb'
import type { Recipe } from '../../lib/types'
import { listRecipes } from './api'
import { PLATFORM_LABEL } from './styles'

const ALL = '__all__'
const FAVS = '__favs__'

export default function MealsList() {
  const [recipes, setRecipes] = useState<Recipe[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState(ALL)

  useEffect(() => {
    listRecipes().then(setRecipes).catch((e) => setError(e.message))
  }, [])

  const styles = useMemo(
    () => Array.from(new Set((recipes ?? []).map((r) => r.style))).sort((a, b) => a.localeCompare(b)),
    [recipes],
  )

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const shown = (recipes ?? []).filter((r) => {
      if (filter === FAVS && !r.favorite) return false
      if (filter !== ALL && filter !== FAVS && r.style !== filter) return false
      if (!q) return true
      return [r.title, r.style, r.author ?? '', r.notes ?? '', ...r.ingredients].join(' ').toLowerCase().includes(q)
    })
    const byStyle = new Map<string, Recipe[]>()
    for (const r of shown) byStyle.set(r.style, [...(byStyle.get(r.style) ?? []), r])
    return Array.from(byStyle.entries()).sort(([a], [b]) => a.localeCompare(b))
  }, [recipes, query, filter])

  return (
    <div className="app">
      <div className="page-header">
        <h1>Meals</h1>
        {recipes && <span className="muted small">{recipes.length} saved</span>}
      </div>

      {recipes && recipes.length > 0 && (
        <>
          <input
            type="search"
            placeholder="Search meals or ingredients"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ marginBottom: 12 }}
          />
          <div className="chips">
            <button className={`chip ${filter === ALL ? 'active' : ''}`} onClick={() => setFilter(ALL)}>All</button>
            <button className={`chip ${filter === FAVS ? 'active' : ''}`} onClick={() => setFilter(FAVS)}>★ Favorites</button>
            {styles.map((s) => (
              <button key={s} className={`chip ${filter === s ? 'active' : ''}`} onClick={() => setFilter(s)}>{s}</button>
            ))}
          </div>
        </>
      )}

      {error && <div className="notice error">{error}</div>}
      {!recipes && !error && <p className="center muted"><span className="spinner" /></p>}

      {recipes && recipes.length === 0 && (
        <div className="empty">
          <div className="big">🥡</div>
          <h2>No meals yet</h2>
          <p className="muted">Tap + to save your first meal prep from TikTok, Instagram, YouTube or a recipe site.</p>
        </div>
      )}

      {recipes && recipes.length > 0 && groups.length === 0 && <p className="center muted">No meals match.</p>}

      {groups.map(([style, items]) => (
        <section key={style} className="style-group">
          <h2>{style} <span className="count">{items.length}</span></h2>
          <div className="meal-grid">
            {items.map((r) => (
              <Link key={r.id} to={`/meals/${r.id}`} className="meal-card">
                <Thumb src={r.thumbnail_url} style={r.style} className="thumb">
                  {r.favorite && <span className="fav-badge">★</span>}
                </Thumb>
                <div className="body">
                  <div className="title">{r.title}</div>
                  <div className="meta">{PLATFORM_LABEL[r.platform]}{r.author ? ` · ${r.author}` : ''}</div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ))}

      <Link to="/meals/new" className="fab" aria-label="Add a meal">+</Link>
    </div>
  )
}

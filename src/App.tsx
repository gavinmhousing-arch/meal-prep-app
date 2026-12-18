import { HashRouter, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import AuthPage from './features/household/AuthPage'
import HouseholdSetup from './features/household/HouseholdSetup'
import MealDetail from './features/meals/MealDetail'
import MealForm from './features/meals/MealForm'
import MealsList from './features/meals/MealsList'
import { sections } from './features/registry'
import SettingsPage from './features/settings/SettingsPage'
import { SessionProvider, useSession } from './lib/session'
import { isConfigured } from './lib/supabase'

function TabBar() {
  const { pathname } = useLocation()
  return (
    <nav className="tabbar">
      {sections.map((s) => {
        const active = s.path === '/' ? pathname === '/' || pathname.startsWith('/meals') : pathname.startsWith(s.path)
        return (
          <NavLink key={s.path} to={s.path} className={active ? 'active' : ''} end={s.path === '/'}>
            <span className="icon">{s.icon}</span>
            {s.label}
          </NavLink>
        )
      })}
    </nav>
  )
}

function Shell() {
  const { loading, session, household } = useSession()
  if (loading) return <div className="app center muted" style={{ paddingTop: 80 }}><span className="spinner" /></div>
  if (!session) return <AuthPage />
  if (!household) return <HouseholdSetup />
  return (
    <>
      <Routes>
        <Route path="/" element={<MealsList />} />
        <Route path="/meals/new" element={<MealForm />} />
        <Route path="/meals/:id" element={<MealDetail />} />
        <Route path="/meals/:id/edit" element={<MealForm />} />
        <Route path="/settings" element={<SettingsPage />} />
        {/* New sections go here, e.g. <Route path="/plan" element={<MealPlan />} /> */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <TabBar />
    </>
  )
}

export default function App() {
  if (!isConfigured) {
    return (
      <div className="app">
        <h1>Almost there</h1>
        <p>The app isn't connected to its database yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (see SETUP.md).</p>
      </div>
    )
  }
  return (
    <SessionProvider>
      <HashRouter>
        <Shell />
      </HashRouter>
    </SessionProvider>
  )
}

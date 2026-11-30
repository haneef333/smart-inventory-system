import { useCallback, useEffect, useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { getAuthStatus, getMe, ownerToken } from './api/client'
import AuthScreen from './components/AuthScreen'
import Sidebar from './components/Sidebar'
import MobileNav from './components/MobileNav'
import BottomNav from './components/BottomNav'
import OnlineOrdersBanner from './components/OnlineOrdersBanner'
import Home from './pages/Home'
import OrdersHub from './pages/OrdersHub'
import StockHub from './pages/StockHub'
import CalendarPage from './pages/CalendarPage'
import Expenses from './pages/Expenses'
import Analytics from './pages/Analytics'
import Portfolio from './pages/Portfolio'

// Go to the top when the page changes (but not when only the tab changes)
function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return null
}

export default function App() {
  // 'checking' until we know whether the backend has a password set
  const [auth, setAuth] = useState({ state: 'checking', required: false })
  const [user, setUser] = useState(null) // { name, role: 'admin' | 'user', ... }

  useEffect(() => {
    getAuthStatus()
      .then(({ auth_required }) => {
        if (auth_required && !ownerToken.get()) return setAuth({ required: true, state: 'login' })
        // already logged in (or login is off): find out who we are
        return getMe()
          .then(u => { setUser(u); setAuth({ required: auth_required, state: 'ok' }) })
          .catch(err => {
            if (err?.response?.status === 401) { ownerToken.set(null); setAuth({ required: auth_required, state: 'login' }) }
            else setAuth({ required: auth_required, state: 'ok' }) // older backend: behave as the owner
          })
      })
      .catch(() => setAuth({ required: false, state: 'ok' })) // older backend or offline: carry on as before
    const onLoggedOut = () => setAuth(a => ({ ...a, state: 'login' }))
    window.addEventListener('owner:logged-out', onLoggedOut)
    return () => window.removeEventListener('owner:logged-out', onLoggedOut)
  }, [])

  const logout = useCallback(() => {
    ownerToken.set(null)
    setUser(null)
    setAuth(a => ({ ...a, state: 'login' }))
  }, [])

  if (auth.state === 'checking') return null
  if (auth.state === 'login') return <AuthScreen onLoggedIn={u => { setUser(u || null); setAuth(a => ({ ...a, state: 'ok' })) }} />

  const isAdmin = !user || user.role === 'admin'
  const onLogout = auth.required ? logout : null

  return (
    <BrowserRouter>
      <ScrollToTop />
      <div className="app-shell">
        <div className="desktop-sidebar">
          <Sidebar onLogout={onLogout} user={user} />
        </div>
        <MobileNav />
        <main className="app-main">
          {isAdmin && <OnlineOrdersBanner />}
          <Routes>
            <Route path="/" element={<Home user={user} />} />
            <Route path="/orders" element={<OrdersHub user={user} />} />
            <Route path="/stock" element={<StockHub />} />
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/expenses" element={<Expenses />} />
            <Route path="/analytics" element={<Analytics />} />
            <Route path="/portfolio" element={<Portfolio />} />

            {/* old addresses still work (bookmarks, order alerts) */}
            <Route path="/dashboard" element={<Navigate to="/" replace />} />
            <Route path="/online-orders" element={<Navigate to="/orders?tab=online" replace />} />
            <Route path="/inventory" element={<Navigate to="/stock" replace />} />
            <Route path="/recipes" element={<Navigate to="/stock?tab=recipes" replace />} />
            <Route path="/shopping-list" element={<Navigate to="/stock?tab=shopping" replace />} />
            <Route path="/forecast" element={<Navigate to="/analytics?tab=forecast" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <BottomNav onLogout={onLogout} user={user} />
      </div>
    </BrowserRouter>
  )
}

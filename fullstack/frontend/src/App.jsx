import { useCallback, useEffect, useState } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { getAuthStatus, getMe, ownerToken } from './api/client'
import AuthScreen from './components/AuthScreen'
import Sidebar from './components/Sidebar'
import MobileNav from './components/MobileNav'
import Dashboard from './pages/Dashboard'
import Inventory from './pages/Inventory'
import Recipes from './pages/Recipes'
import Orders from './pages/Orders'
import Forecast from './pages/Forecast'
import Expenses from './pages/Expenses'
import ShoppingList from './pages/ShoppingList'
import Portfolio from './pages/Portfolio'
import OnlineOrders from './pages/OnlineOrders'
import OnlineOrdersBanner from './components/OnlineOrdersBanner'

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

  return (
    <BrowserRouter>
      <div className="app-shell">
        <div className="desktop-sidebar">
          <Sidebar onLogout={auth.required ? logout : null} user={user} />
        </div>
        <MobileNav onLogout={auth.required ? logout : null} user={user} />
        <main className="app-main" style={{ flex: 1, padding: '28px 36px', maxWidth: 1280 }}>
          {(!user || user.role === 'admin') && <OnlineOrdersBanner />}
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/inventory" element={<Inventory />} />
            <Route path="/recipes" element={<Recipes />} />
            <Route path="/orders" element={<Orders />} />
            <Route path="/online-orders" element={<OnlineOrders />} />
            <Route path="/forecast" element={<Forecast />} />
            <Route path="/expenses" element={<Expenses />} />
            <Route path="/shopping-list" element={<ShoppingList />} />
            <Route path="/portfolio" element={<Portfolio />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  )
}

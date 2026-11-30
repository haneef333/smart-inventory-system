import { useState } from 'react'
import { ownerLogin, userLogin, signup, ownerToken } from '../api/client'
import { buttonPrimary, input, label } from './ui'
import BrandMark from './BrandMark'

// Sign in / create account / owner (admin) login, all on one screen.
export default function AuthScreen({ onLoggedIn }) {
  const [mode, setMode] = useState('login') // 'login' | 'signup' | 'admin'
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function switchMode(m) { setMode(m); setError(''); setPassword('') }

  async function submit(e) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      const res =
        mode === 'signup' ? await signup(name, email, password)
        : mode === 'admin' ? await ownerLogin(password)
        : await userLogin(email, password)
      ownerToken.set(res.token)
      onLoggedIn(res.user)
    } catch (err) {
      const detail = err?.response?.data?.detail
      setError(
        Array.isArray(detail) ? 'Please check what you entered. Passwords need at least 8 characters.'
        : detail || 'Could not reach the server. Try again in a moment.'
      )
      setBusy(false)
    }
  }

  const title = mode === 'signup' ? 'Create your account' : mode === 'admin' ? 'Owner login' : 'Welcome back'
  const subtitle =
    mode === 'signup' ? 'Start with a clean, empty workspace for your own business.'
    : mode === 'admin' ? 'Enter the owner password to open the main shop account.'
    : 'Log in to manage your stock, recipes and orders.'

  return (
    <div style={wrap}>
      <form onSubmit={submit} style={card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
          <BrandMark size={34} />
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 24 }}>Smart Inventory</div>
        </div>

        {mode !== 'admin' && (
          <div style={tabs}>
            <button type="button" onClick={() => switchMode('login')} style={{ ...tab, ...(mode === 'login' ? tabOn : {}) }}>Log in</button>
            <button type="button" onClick={() => switchMode('signup')} style={{ ...tab, ...(mode === 'signup' ? tabOn : {}) }}>Create account</button>
          </div>
        )}

        <h2 style={{ fontSize: 20, marginBottom: 4 }}>{title}</h2>
        <p style={{ color: 'var(--flour-dim)', margin: '0 0 18px', fontSize: 14 }}>{subtitle}</p>

        {mode === 'signup' && (
          <>
            <label htmlFor="auth-name" style={label}>Your name or business name</label>
            <input id="auth-name" style={{ ...input, marginBottom: 14 }} value={name} onChange={e => setName(e.target.value)} autoComplete="name" required />
          </>
        )}

        {mode !== 'admin' && (
          <>
            <label htmlFor="auth-email" style={label}>Email</label>
            <input id="auth-email" type="email" style={{ ...input, marginBottom: 14 }} value={email} onChange={e => setEmail(e.target.value)}
              autoComplete="email" autoFocus={mode === 'login'} required />
          </>
        )}

        <label htmlFor="auth-password" style={label}>{mode === 'admin' ? 'Owner password' : 'Password'}</label>
        <input id="auth-password" type="password" style={input} value={password} onChange={e => setPassword(e.target.value)}
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} autoFocus={mode === 'admin'}
          minLength={mode === 'signup' ? 8 : undefined} required />
        {mode === 'signup' && <p style={{ color: 'var(--flour-dim)', fontSize: 12, margin: '6px 0 0' }}>At least 8 characters.</p>}

        {error && <p style={{ color: 'var(--jam)', fontSize: 13, marginTop: 12 }}>{error}</p>}

        <button type="submit" disabled={busy} style={{ ...buttonPrimary, width: '100%', marginTop: 18, opacity: busy ? 0.6 : 1 }}>
          {busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Log in'}
        </button>

        <div style={{ textAlign: 'center', marginTop: 16 }}>
          {mode === 'admin'
            ? <button type="button" onClick={() => switchMode('login')} style={linkBtn}>← Back to normal login</button>
            : <button type="button" onClick={() => switchMode('admin')} style={linkBtn}>Owner / admin login</button>}
        </div>
      </form>
    </div>
  )
}

const wrap = { minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 20 }
const card = {
  width: '100%', maxWidth: 400, padding: 28, borderRadius: 16,
  background: 'var(--panel)', border: '1px solid var(--panel-border)',
}
const tabs = { display: 'flex', gap: 6, padding: 4, background: 'var(--charcoal-soft)', borderRadius: 10, marginBottom: 20 }
const tab = { flex: 1, padding: '9px 0', border: 'none', borderRadius: 8, background: 'transparent', color: 'var(--flour-dim)', cursor: 'pointer', fontSize: 14, fontWeight: 500 }
const tabOn = { background: 'var(--panel)', color: 'var(--flour)', boxShadow: '0 1px 4px rgba(0,0,0,0.3)' }
const linkBtn = { background: 'none', border: 'none', color: 'var(--flour-dim)', cursor: 'pointer', fontSize: 13, textDecoration: 'underline' }

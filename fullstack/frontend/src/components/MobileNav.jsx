import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import Sidebar from './Sidebar'

// Phone-only top bar with a hamburger that opens the full navigation drawer.
export default function MobileNav({ onLogout, user }) {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()

  // close the drawer whenever the page changes
  useEffect(() => { setOpen(false) }, [pathname])

  // lock page scroll while the drawer is open
  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : ''
    return () => { document.body.style.overflow = '' }
  }, [open])

  return (
    <>
      <header className="mobile-topbar">
        <button
          type="button"
          className="mobile-menu-btn"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          onClick={() => setOpen(o => !o)}
        >
          <span /><span /><span />
        </button>
        <div className="mobile-brand">
          <span className="mobile-brand-mark">C&amp;L</span>
          <span className="mobile-brand-name">Crumb &amp; Ledger</span>
        </div>
      </header>

      <div className={`mobile-backdrop${open ? ' open' : ''}`} onClick={() => setOpen(false)} />
      <div className={`mobile-drawer${open ? ' open' : ''}`}>
        <Sidebar onLogout={onLogout} user={user} />
      </div>
    </>
  )
}

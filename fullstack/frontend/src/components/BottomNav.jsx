import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useOnlineOrderSummary } from '../hooks/useOnlineOrderSummary'
import Icon from './Icon'

const TABS = [
  { to: '/', label: 'Home', icon: 'home' },
  { to: '/orders', label: 'Orders', icon: 'orders', badgeKey: 'new' },
  { to: '/stock', label: 'Stock', icon: 'stock' },
  { to: '/calendar', label: 'Calendar', icon: 'calendar' },
]

const MORE = [
  { to: '/stock?tab=recipes', label: 'Recipes', icon: 'recipes' },
  { to: '/stock?tab=shopping', label: 'Shopping list', icon: 'list' },
  { to: '/expenses', label: 'Expenses', icon: 'expenses' },
  { to: '/analytics', label: 'Analytics', icon: 'analytics' },
  { to: '/portfolio', label: 'Portfolio', icon: 'photo' },
]
const MORE_PATHS = ['/expenses', '/analytics', '/portfolio']

// Phone navigation: four tabs and a "More" sheet, always in reach of the thumb.
export default function BottomNav({ onLogout, user }) {
  const summary = useOnlineOrderSummary()
  const isAdmin = !user || user.role === 'admin'
  const { pathname, search } = useLocation()
  const [open, setOpen] = useState(false)
  const sheetRef = useRef(null)
  const moreBtnRef = useRef(null)

  // close the sheet when the page changes
  useEffect(() => { setOpen(false) }, [pathname, search])

  useEffect(() => {
    if (!open) return
    document.body.style.overflow = 'hidden'
    sheetRef.current?.querySelector('a, button')?.focus()
    const onKey = e => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    const moreBtn = moreBtnRef.current
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', onKey)
      moreBtn?.focus()
    }
  }, [open])

  const moreActive = MORE_PATHS.includes(pathname)

  return (
    <>
      <nav className="bottom-nav" aria-label="Main">
        {TABS.map(tab => {
          const count = isAdmin && tab.badgeKey ? summary[tab.badgeKey] : 0
          return (
            <NavLink key={tab.to} to={tab.to} end={tab.to === '/'} className="bottom-tab">
              <span className="bottom-tab-icon">
                <Icon name={tab.icon} size={22} />
                {count > 0 && <span className="bottom-badge" aria-label={`${count} new`}>{count}</span>}
              </span>
              <span>{tab.label}</span>
            </NavLink>
          )
        })}
        <button
          ref={moreBtnRef}
          type="button"
          className={`bottom-tab${moreActive || open ? ' active' : ''}`}
          aria-expanded={open}
          aria-controls="more-sheet"
          onClick={() => setOpen(o => !o)}
        >
          <span className="bottom-tab-icon"><Icon name="more" size={22} /></span>
          <span>More</span>
        </button>
      </nav>

      <div className={`sheet-backdrop${open ? ' open' : ''}`} onClick={() => setOpen(false)} aria-hidden="true" />
      <div
        id="more-sheet"
        ref={sheetRef}
        className={`sheet${open ? ' open' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="More pages"
        inert={!open}
      >
        <div className="sheet-handle" aria-hidden="true" />
        <ul className="sheet-list">
          {MORE.map(item => (
            <li key={item.to}>
              <Link to={item.to} className="sheet-link" onClick={() => setOpen(false)}>
                <Icon name={item.icon} size={21} />
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
        {(user || onLogout) && (
          <div className="sheet-foot">
            {user && <span className="signed-in">Signed in as <b>{user.name}</b></span>}
            {onLogout && (
              <button type="button" className="sheet-link sheet-logout" onClick={onLogout}>
                <Icon name="logout" size={21} /> Log out
              </button>
            )}
          </div>
        )}
      </div>
    </>
  )
}

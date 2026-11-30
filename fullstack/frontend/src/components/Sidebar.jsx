import { NavLink } from 'react-router-dom'
import { useOnlineOrderSummary } from '../hooks/useOnlineOrderSummary'
import Icon from './Icon'
import BrandMark from './BrandMark'

const NAV_ITEMS = [
  { to: '/', label: 'Home', icon: 'home' },
  { to: '/orders', label: 'Orders', icon: 'orders', badgeKey: 'new' },
  { to: '/stock', label: 'Stock', icon: 'stock' },
  { to: '/calendar', label: 'Calendar', icon: 'calendar' },
  { to: '/expenses', label: 'Expenses', icon: 'expenses' },
  { to: '/analytics', label: 'Analytics', icon: 'analytics' },
  { to: '/portfolio', label: 'Portfolio', icon: 'photo' },
]

// Desktop menu down the left side. Phones use BottomNav instead.
export default function Sidebar({ onLogout, user }) {
  const summary = useOnlineOrderSummary()
  const isAdmin = !user || user.role === 'admin'

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <BrandMark />
        <span className="brand-name">Smart Inventory</span>
      </div>

      <nav className="sidebar-nav" aria-label="Main">
        {NAV_ITEMS.map(item => {
          const count = isAdmin && item.badgeKey ? summary[item.badgeKey] : 0
          return (
            <NavLink key={item.to} to={item.to} end={item.to === '/'} className="sidebar-link">
              <Icon name={item.icon} size={19} />
              <span>{item.label}</span>
              {count > 0 && <span className="nav-badge" aria-label={`${count} new`}>{count}</span>}
            </NavLink>
          )
        })}
      </nav>

      <div className="sidebar-foot">
        {user && (
          <div className="signed-in">
            Signed in as <b>{user.name}</b>
          </div>
        )}
        {onLogout && (
          <button type="button" onClick={onLogout} className="sidebar-link sidebar-logout">
            <Icon name="logout" size={19} />
            <span>Log out</span>
          </button>
        )}
      </div>
    </aside>
  )
}

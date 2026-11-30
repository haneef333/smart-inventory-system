import BrandMark from './BrandMark'

// Phone-only top bar with the app name. Navigation lives in BottomNav.
export default function MobileNav() {
  return (
    <header className="mobile-topbar">
      <BrandMark size={28} />
      <span className="mobile-brand-name">Smart Inventory</span>
    </header>
  )
}

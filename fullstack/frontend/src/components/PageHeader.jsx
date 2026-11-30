import { useContext } from 'react'
import { EmbeddedContext } from './embedded'

export default function PageHeader({ title, subtitle, children }) {
  const embedded = useContext(EmbeddedContext)

  if (embedded) {
    if (!subtitle && !children) return null
    return (
      <div className="page-head page-head-embedded">
        {subtitle && <p className="page-sub">{subtitle}</p>}
        {children}
      </div>
    )
  }

  return (
    <header className="page-head">
      <h1>{title}</h1>
      {subtitle && <p className="page-sub">{subtitle}</p>}
      {children}
    </header>
  )
}

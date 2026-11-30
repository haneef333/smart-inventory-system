import { useSearchParams } from 'react-router-dom'
import { EmbeddedContext } from './embedded'

// One page with tabs along the top, e.g. Stock = Inventory | Recipes | Shopping list.
// The open tab is kept in the address (?tab=recipes), so links and the back button work.
export default function HubPage({ title, tabs }) {
  const [params, setParams] = useSearchParams()
  const visible = tabs.filter(t => !t.hidden)
  const wanted = params.get('tab')
  const current = visible.find(t => t.key === wanted) || visible[0]

  function open(key) {
    setParams(key === visible[0].key ? {} : { tab: key }, { replace: true })
    window.scrollTo({ top: 0 })
  }

  return (
    <div>
      <header className="page-head hub-head">
        <h1>{title}</h1>
      </header>

      {visible.length > 1 && (
        <div className="tabs" role="tablist" aria-label={title}>
          {visible.map(t => {
            const active = t.key === current.key
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                id={`tab-${t.key}`}
                aria-selected={active}
                aria-controls={`panel-${t.key}`}
                className={`tab${active ? ' active' : ''}`}
                onClick={() => open(t.key)}
              >
                {t.label}
                {t.badge > 0 && <span className="tab-badge" aria-label={`${t.badge} new`}>{t.badge}</span>}
              </button>
            )
          })}
        </div>
      )}

      <div role="tabpanel" id={`panel-${current.key}`} aria-labelledby={`tab-${current.key}`}>
        <EmbeddedContext.Provider value={true}>
          {current.element}
        </EmbeddedContext.Provider>
      </div>
    </div>
  )
}

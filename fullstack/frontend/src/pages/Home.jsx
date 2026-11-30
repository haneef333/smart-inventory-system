import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getHome, getOnlineOrders, restockItem } from '../api/client'
import { refreshOnlineOrderSummary, useOnlineOrderEvents } from '../hooks/useOnlineOrderSummary'
import { OrderCard } from './OnlineOrders'
import OrderTicket from '../components/OrderTicket'
import TaskList from '../components/TaskList'
import Icon from '../components/Icon'
import { inr, isoDate, niceDate, qty, tzOffset } from '../utils/format'

const WHEN_TITLE = { late: 'Late', today: 'Today', tomorrow: 'Tomorrow' }

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

export default function Home({ user }) {
  const isAdmin = !user || user.role === 'admin'
  const [home, setHome] = useState(null)
  const [waiting, setWaiting] = useState([])
  const [error, setError] = useState(null)

  const today = isoDate(new Date())

  const load = useCallback(() => {
    getHome({ today, tz: tzOffset() })
      .then(d => { setHome(d); setError(null) })
      .catch(() => setError('Could not load your day. Check that the backend is running, then refresh.'))
    if (isAdmin) getOnlineOrders('new').then(setWaiting).catch(() => {})
  }, [today, isAdmin])

  useEffect(() => {
    load()
    const t = setInterval(load, 60000)
    return () => clearInterval(t)
  }, [load])

  // a new storefront order shows up here straight away
  useOnlineOrderEvents(useCallback(() => { load() }, [load]))

  const afterOrderChange = () => { load(); refreshOnlineOrderSummary() }

  if (error && !home) return <p className="form-error">{error}</p>
  if (!home) return <p className="muted">Loading your day…</p>

  const groups = ['late', 'today', 'tomorrow']
    .map(w => ({ when: w, orders: home.due.filter(o => o.when === w) }))
    .filter(g => g.orders.length)
  const dueToday = home.due.filter(o => o.when !== 'tomorrow').length
  const lowCount = home.low_stock.length

  const headline = [
    isAdmin && waiting.length ? `${waiting.length} new order${waiting.length > 1 ? 's' : ''} to accept` : null,
    dueToday ? `${dueToday} to hand over today` : 'nothing due today',
    lowCount ? `${lowCount} item${lowCount > 1 ? 's' : ''} running low` : null,
  ].filter(Boolean).join(', ')

  return (
    <div className="home">
      <header className="page-head home-head">
        <p className="home-greeting">{greeting()}</p>
        <h1>{niceDate(home.today, { weekday: 'long', day: 'numeric', month: 'long' })}</h1>
        <p className="page-sub">{headline.charAt(0).toUpperCase() + headline.slice(1)}.</p>
      </header>

      <div className="home-grid">
        <div className="home-col home-col-main">
          {isAdmin && (
            <section className="section home-waiting" aria-labelledby="waiting-title">
              <div className="section-head">
                <h2 id="waiting-title">Waiting for you {waiting.length > 0 && <span className="count">{waiting.length}</span>}</h2>
                {waiting.length > 0 && <Link to="/orders" className="link">All online orders</Link>}
              </div>
              {waiting.length === 0
                ? <p className="empty">No new orders to accept. Orders from your website appear here the moment they’re placed.</p>
                : <div className="card-grid">{waiting.map(o => <OrderCard key={o.id} order={o} onChange={afterOrderChange} compact />)}</div>}
            </section>
          )}

          <section className="section home-due" aria-labelledby="due-title">
            <div className="section-head">
              <h2 id="due-title">Due today and tomorrow</h2>
              <Link to="/calendar" className="link">Calendar</Link>
            </div>
            {groups.length === 0 && (
              <p className="empty">Nothing to bake or hand over today or tomorrow. Accepted orders and walk-in orders with a due date show up here.</p>
            )}
            {groups.map(g => (
              <div key={g.when} className="due-group">
                <h3 className={`due-when due-when-${g.when}`}>{WHEN_TITLE[g.when]}</h3>
                <div className="ticket-list">
                  {g.orders.map(o => (
                    <OrderTicket key={`${o.kind}-${o.id}`} order={o} onChange={load} showDate={g.when === 'late'} />
                  ))}
                </div>
              </div>
            ))}
          </section>
        </div>

        <div className="home-col home-col-side">
          <section className="section home-low panel-box" aria-labelledby="low-title">
            <div className="section-head">
              <h2 id="low-title">Running low {lowCount > 0 && <span className="count count-warn">{lowCount}</span>}</h2>
              <Link to="/stock?tab=shopping" className="link">Shopping list</Link>
            </div>
            {lowCount === 0
              ? <p className="empty-quiet">Everything is above its reorder level.</p>
              : <ul className="low-list">{home.low_stock.map(it => <LowItem key={it.id} item={it} onSaved={load} />)}</ul>}
          </section>

          <section className="section home-money panel-box" aria-labelledby="money-title">
            <div className="section-head">
              <h2 id="money-title">This month</h2>
              <Link to="/analytics" className="link">Analytics</Link>
            </div>
            <MoneySummary money={home.money} />
          </section>

          <section className="section home-tasks panel-box" aria-labelledby="tasks-title">
            <div className="section-head">
              <h2 id="tasks-title">Today’s tasks</h2>
              <Link to="/calendar" className="link">Plan ahead</Link>
            </div>
            <TaskList date={home.today} emptyText="No tasks for today." />
          </section>
        </div>
      </div>
    </div>
  )
}

function MoneySummary({ money }) {
  const m = money.this_month
  const last = money.last_month
  const monthName = niceDate(`${last.month}-01`, { month: 'long' })
  return (
    <>
      <dl className="money">
        <div>
          <dt>Sales</dt>
          <dd className="num">{inr(m.sales)}</dd>
        </div>
        <div>
          <dt>Spent</dt>
          <dd className="num">{inr(m.spent)}</dd>
        </div>
        <div className="money-left">
          <dt>Left after spending</dt>
          <dd className={`num${m.left < 0 ? ' neg' : ''}`}>{m.left < 0 ? '−' : ''}{inr(Math.abs(m.left))}</dd>
        </div>
      </dl>
      <p className="muted small money-note">
        {m.items_sold} item{m.items_sold === 1 ? '' : 's'} sold so far. {monthName}: {inr(last.sales)} sales, {inr(last.spent)} spent.
      </p>
    </>
  )
}

// A low item with its own "add stock" box, so a delivery can be logged from the home page
function LowItem({ item, onSaved }) {
  const [open, setOpen] = useState(false)
  const [amount, setAmount] = useState('')
  const [paid, setPaid] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function save(e) {
    e.preventDefault()
    if (!(Number(amount) > 0)) { setError(`Enter how much ${item.unit} you bought.`); return }
    setBusy(true); setError(null)
    try {
      await restockItem(item.id, Number(amount), { unit: item.unit, ...(Number(paid) > 0 ? { total_cost: Number(paid) } : {}) })
      setOpen(false); setAmount(''); setPaid('')
      onSaved()
    } catch (err) {
      const detail = err?.response?.data?.detail
      setError(typeof detail === 'string' ? detail : 'Could not save. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="low-item">
      <div className="low-row">
        <div>
          <div className="low-name">{item.item_name}</div>
          <div className="muted small">
            {qty(item.quantity)} {item.unit} left · reorder at {qty(item.reorder_threshold)} {item.unit}
          </div>
        </div>
        {!open && (
          <button type="button" className="btn btn-small" onClick={() => setOpen(true)}>
            <Icon name="plus" size={15} /> Add stock
          </button>
        )}
      </div>
      {open && (
        <form className="low-form" onSubmit={save}>
          <label>
            <span>Bought ({item.unit})</span>
            <input className="field-input" type="number" inputMode="decimal" min="0" step="any" autoFocus value={amount} onChange={e => setAmount(e.target.value)} />
          </label>
          <label>
            <span>Paid (₹)</span>
            <input className="field-input" type="number" inputMode="decimal" min="0" step="any" value={paid} onChange={e => setPaid(e.target.value)} />
          </label>
          <div className="low-form-actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            <button type="button" className="btn" onClick={() => { setOpen(false); setError(null) }}>Cancel</button>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
        </form>
      )}
    </li>
  )
}

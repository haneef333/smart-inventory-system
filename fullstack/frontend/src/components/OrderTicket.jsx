import { useState } from 'react'
import { Link } from 'react-router-dom'
import { updateOnlineOrder, updateOrderStatus } from '../api/client'
import { refreshOnlineOrderSummary } from '../hooks/useOnlineOrderSummary'
import { inr, niceDate } from '../utils/format'
import Icon from './Icon'

const ONLINE_NEXT = {
  accepted: { status: 'baking', label: 'Start baking' },
  baking: { status: 'ready', label: 'Mark ready' },
  ready: { status: 'completed', label: 'Mark completed' },
}

const STATUS_TEXT = {
  new: 'Waiting for you', accepted: 'Accepted', baking: 'Baking', ready: 'Ready',
  completed: 'Completed', pending: 'To hand over', delivered: 'Delivered', cancelled: 'Cancelled',
}

// One order as a slip: the time on the stub, who it's for and what to make,
// and the next step as a single button. Used on Home and the Calendar.
export default function OrderTicket({ order, onChange, showDate = false }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const online = order.kind === 'online'
  const next = online ? ONLINE_NEXT[order.status] : (order.status === 'pending' ? { label: 'Mark delivered' } : null)

  async function advance() {
    setBusy(true); setError(null)
    try {
      if (online) {
        await updateOnlineOrder(order.id, { status: next.status })
        refreshOnlineOrderSummary()
      } else {
        await updateOrderStatus(order.id, { delivery_status: 'delivered' })
      }
      onChange?.()
    } catch (err) {
      const detail = err?.response?.data?.detail
      setError(typeof detail === 'string' ? detail : 'Could not update this order. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const done = ['completed', 'delivered', 'cancelled'].includes(order.status)

  return (
    <article className={`ticket${order.when ? ` ticket-${order.when}` : ''}${done ? ' ticket-done' : ''}`}>
      <div className="ticket-stub">
        <Icon name="clock" size={15} />
        <span className="ticket-slot">{order.time_slot || 'Any time'}</span>
        {showDate && <span className="ticket-date">{niceDate(order.due_date)}</span>}
      </div>

      <div className="ticket-body">
        <div className="ticket-top">
          <span className="ticket-name">{order.customer_name || (online ? 'Online customer' : 'Walk-in customer')}</span>
          <span className={`chip chip-${order.status}`}>
            {online ? 'Online' : 'Walk-in'} · {STATUS_TEXT[order.status] || order.status}
          </span>
        </div>

        <ul className="ticket-items">
          {order.items.map((it, i) => (
            <li key={i}><span className="num">{it.quantity} ×</span> {it.name}</li>
          ))}
        </ul>

        <div className="ticket-foot">
          <span className="ticket-money">
            <span className="num">{inr(order.total)}</span>
            <span className={order.payment_status === 'paid' ? 'paid' : 'unpaid'}>
              {order.payment_status === 'paid' ? 'Paid' : 'Not paid yet'}
            </span>
            {order.fulfilment === 'delivery' && <span>Delivery</span>}
          </span>

          {order.status === 'new' && (
            <Link to="/orders" className="btn btn-small">Review order</Link>
          )}
          {next && (
            <button type="button" className="btn btn-small btn-primary" disabled={busy} onClick={advance}>
              {busy ? 'Saving…' : next.label}
            </button>
          )}
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
    </article>
  )
}

import { useCallback, useEffect, useState } from 'react'
import { getOrdersByDate, getTasksForMonth } from '../api/client'
import PageHeader from '../components/PageHeader'
import OrderTicket from '../components/OrderTicket'
import TaskList from '../components/TaskList'
import Icon from '../components/Icon'
import { isoDate, monthKey, niceDate } from '../utils/format'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export default function CalendarPage() {
  const now = new Date()
  const todayIso = isoDate(now)
  const [cursor, setCursor] = useState(new Date(now.getFullYear(), now.getMonth(), 1))
  const [selected, setSelected] = useState(todayIso)
  const [orders, setOrders] = useState([])
  const [tasks, setTasks] = useState([])

  const month = monthKey(cursor)

  const loadOrders = useCallback(() => getOrdersByDate(month).then(setOrders).catch(() => setOrders([])), [month])
  const loadTasks = useCallback(() => getTasksForMonth(month).then(setTasks).catch(() => setTasks([])), [month])
  useEffect(() => { loadOrders(); loadTasks() }, [loadOrders, loadTasks])

  function changeMonth(delta) {
    const next = new Date(cursor.getFullYear(), cursor.getMonth() + delta, 1)
    setCursor(next)
    // keep a day selected inside the month on screen
    setSelected(monthKey(next) === todayIso.slice(0, 7) ? todayIso : isoDate(next))
  }

  function goToday() {
    setCursor(new Date(now.getFullYear(), now.getMonth(), 1))
    setSelected(todayIso)
  }

  const ordersByDay = {}
  for (const o of orders) (ordersByDay[o.due_date.slice(0, 10)] ||= []).push(o)
  const openTasksByDay = {}
  for (const t of tasks) if (!t.is_done) openTasksByDay[t.task_date] = (openTasksByDay[t.task_date] || 0) + 1

  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1)
  const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate()
  const cells = [...Array(first.getDay()).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)]

  const dayOrders = ordersByDay[selected] || []
  const monthTitle = cursor.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })

  return (
    <div>
      <PageHeader title="Calendar" subtitle="Orders that are due and your own tasks, day by day. Pick a day to see it." />

      <div className="cal-layout">
        <section className="panel-box cal-month" aria-label={`Calendar for ${monthTitle}`}>
          <div className="cal-nav">
            <button type="button" className="icon-btn" onClick={() => changeMonth(-1)} aria-label="Previous month"><Icon name="left" /></button>
            <h2 aria-live="polite">{monthTitle}</h2>
            <button type="button" className="icon-btn" onClick={() => changeMonth(1)} aria-label="Next month"><Icon name="right" /></button>
            {month !== todayIso.slice(0, 7) && <button type="button" className="btn btn-small cal-today-btn" onClick={goToday}>Today</button>}
          </div>

          <div className="cal-weekdays" aria-hidden="true">
            {WEEKDAYS.map(w => <span key={w}>{w}</span>)}
          </div>
          <div className="cal-grid">
            {cells.map((d, i) => {
              if (d === null) return <span key={`b${i}`} />
              const iso = `${month}-${String(d).padStart(2, '0')}`
              const n = ordersByDay[iso]?.length || 0
              const waiting = ordersByDay[iso]?.some(o => o.status === 'new')
              const t = openTasksByDay[iso] || 0
              const label = [niceDate(iso, { weekday: 'long', day: 'numeric', month: 'long' }),
                n ? `${n} order${n > 1 ? 's' : ''}` : null, t ? `${t} task${t > 1 ? 's' : ''}` : null].filter(Boolean).join(', ')
              return (
                <button
                  key={iso}
                  type="button"
                  className={`cal-day${iso === selected ? ' selected' : ''}${iso === todayIso ? ' today' : ''}${iso < todayIso ? ' past' : ''}`}
                  aria-pressed={iso === selected}
                  aria-label={label}
                  onClick={() => setSelected(iso)}
                >
                  <span className="cal-num">{d}</span>
                  <span className="cal-marks">
                    {n > 0 && <span className={`cal-orders${waiting ? ' waiting' : ''}`}>{n}</span>}
                    {t > 0 && <span className="cal-task-dot" />}
                  </span>
                </button>
              )
            })}
          </div>
          <p className="cal-legend">
            <span><span className="cal-orders">2</span> orders due</span>
            <span><span className="cal-orders waiting">1</span> has an order to accept</span>
            <span><span className="cal-task-dot" /> tasks</span>
          </p>
        </section>

        <section className="cal-day-panel" aria-labelledby="day-title">
          <h2 id="day-title" className="cal-day-title">
            {selected === todayIso ? 'Today, ' : ''}{niceDate(selected, { weekday: 'long', day: 'numeric', month: 'long' })}
          </h2>

          <h3 className="sub-head">Orders due {dayOrders.length > 0 && <span className="count">{dayOrders.length}</span>}</h3>
          {dayOrders.length === 0
            ? <p className="empty">No orders due this day.</p>
            : <div className="ticket-list">{dayOrders.map(o => <OrderTicket key={`${o.kind}-${o.id}`} order={o} onChange={loadOrders} />)}</div>}

          <h3 className="sub-head">Tasks</h3>
          <div className="panel-box">
            <TaskList date={selected} onChange={loadTasks} />
          </div>
        </section>
      </div>
    </div>
  )
}

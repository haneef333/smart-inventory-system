import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AreaChart, Area, BarChart, Bar, LineChart, Line,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts'
import { getDashboardMeta, getDashboardSummary } from '../api/client'
import HubPage from '../components/HubPage'
import Panel from '../components/Panel'
import TicketCard from '../components/TicketCard'
import Forecast from './Forecast'
import { inr, inrShort, niceDateTime } from '../utils/format'

// One colour per measure, used the same way on every chart
const COLOR = { sales: '#c17a3d', profit: '#7c9473', spent: '#c1503a', count: '#d99257' }

const axisTick = { fontSize: 11, fill: 'var(--flour-dim)' }
const tooltipStyle = {
  background: 'var(--charcoal-soft)',
  border: '1px solid var(--panel-border)',
  borderRadius: 8,
  fontSize: 12,
  color: 'var(--flour)',
}

// Keep the biggest few and add the rest up as "Other", so the chart stays readable
function topWithOther(rows, key, valueKey, keep = 8) {
  const sorted = [...rows].sort((a, b) => b[valueKey] - a[valueKey])
  if (sorted.length <= keep) return sorted
  const rest = sorted.slice(keep).reduce((s, r) => s + r[valueKey], 0)
  return [...sorted.slice(0, keep), { [key]: `Other (${sorted.length - keep})`, [valueKey]: rest }]
}

export default function Analytics() {
  const [meta, setMeta] = useState(null)
  const [filters, setFilters] = useState({ start_date: '', end_date: '', product: 'All' })
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    getDashboardMeta().then(m => {
      setMeta(m)
      if (m.min_date) {
        setFilters({ start_date: m.min_date, end_date: m.max_date, product: 'All' })
      } else {
        // no sales yet: still load expenses
        getDashboardSummary({}).then(d => { setSummary(d); setLoading(false) })
      }
    })
  }, [])

  useEffect(() => {
    if (!filters.start_date || !filters.end_date) return
    setLoading(true)
    getDashboardSummary(filters).then(d => { setSummary(d); setLoading(false) })
  }, [filters])

  const filterBar = (withProduct) => meta?.min_date && (
    <div className="filter-row">
      <label className="filter">
        <span>From</span>
        <input type="date" className="field-input" value={filters.start_date} min={meta.min_date} max={meta.max_date}
          onChange={e => setFilters(f => ({ ...f, start_date: e.target.value }))} />
      </label>
      <label className="filter">
        <span>To</span>
        <input type="date" className="field-input" value={filters.end_date} min={meta.min_date} max={meta.max_date}
          onChange={e => setFilters(f => ({ ...f, end_date: e.target.value }))} />
      </label>
      {withProduct && (
        <label className="filter filter-wide">
          <span>Product</span>
          <select className="field-input" value={filters.product} onChange={e => setFilters(f => ({ ...f, product: e.target.value }))}>
            <option value="All">All products</option>
            {meta.products.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
      )}
    </div>
  )

  const waiting = !meta || (loading && !summary)

  const tabs = [
    {
      key: 'sales',
      label: 'Sales',
      element: waiting ? <p className="muted">Loading…</p> : (
        <>
          {filterBar(true)}
          <SalesTab meta={meta} summary={summary} loading={loading} />
        </>
      ),
    },
    {
      key: 'expenses',
      label: 'Expenses',
      element: waiting ? <p className="muted">Loading…</p> : (
        <>
          {filterBar(false)}
          <ExpensesTab summary={summary} loading={loading} />
        </>
      ),
    },
    { key: 'forecast', label: 'Forecast', element: <Forecast /> },
  ]

  return <HubPage title="Analytics" tabs={tabs} />
}

function SalesTab({ meta, summary, loading }) {
  if (!meta.min_date) {
    return (
      <Panel title="No sales yet">
        <p className="muted" style={{ marginTop: 0 }}>
          Charts appear here once you record sales. Every walk-in order and every accepted online order counts.
        </p>
        <Link to="/orders?tab=walkin" className="btn btn-primary">Record an order</Link>
      </Panel>
    )
  }
  if (loading) return <p className="muted">Loading…</p>
  if (summary.empty) return <Panel><p className="muted" style={{ margin: 0 }}>No sales in this date range. Try a wider range.</p></Panel>

  const k = summary.kpis
  const ex = summary.executive_summary
  const best = summary.charts.top_products.slice(0, 8)
  const byProduct = topWithOther(summary.charts.product_revenue, 'product', 'revenue')

  return (
    <div className="stack">
      <div className="kpi-row">
        <TicketCard eyebrow="Sales" value={inr(k.total_revenue)} accent="amber" />
        <TicketCard eyebrow="Profit" value={inr(k.total_profit)} accent="sage" />
        <TicketCard eyebrow="Items sold" value={k.total_orders.toLocaleString('en-IN')} accent="butter" />
        <TicketCard eyebrow="Average sale" value={inr(ex.average_order_value)} accent="amber" />
      </div>

      <Panel title="Highlights">
        <dl className="facts">
          <div><dt>Most revenue</dt><dd>{ex.highest_revenue_product}</dd></div>
          <div><dt>Most profit</dt><dd>{ex.highest_profit_product}</dd></div>
          <div><dt>Profit after expenses</dt><dd className="num">{inr(k.net_profit)}</dd></div>
        </dl>
      </Panel>

      <Panel title="Daily sales">
        <ResponsiveContainer width="100%" height={260}>
          <AreaChart data={summary.charts.daily_revenue} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={COLOR.sales} stopOpacity={0.35} />
                <stop offset="100%" stopColor={COLOR.sales} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--panel-border)" />
            <XAxis dataKey="date" tick={axisTick} tickLine={false} axisLine={false} minTickGap={40} />
            <YAxis tick={axisTick} tickLine={false} axisLine={false} width={52} tickFormatter={inrShort} />
            <Tooltip contentStyle={tooltipStyle} formatter={v => [inr(v), 'Sales']} />
            <Area type="monotone" dataKey="revenue" stroke={COLOR.sales} fill="url(#salesFill)" strokeWidth={2} />
          </AreaChart>
        </ResponsiveContainer>
      </Panel>

      <div className="two-col">
        <Panel title="Sales by month">
          <ResponsiveContainer width="100%" height={230}>
            <BarChart data={summary.charts.monthly_revenue} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--panel-border)" />
              <XAxis dataKey="month" tick={axisTick} tickLine={false} axisLine={false} />
              <YAxis tick={axisTick} tickLine={false} axisLine={false} width={52} tickFormatter={inrShort} />
              <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'rgba(245,241,232,0.05)' }} formatter={v => [inr(v), 'Sales']} />
              <Bar dataKey="revenue" fill={COLOR.sales} radius={[4, 4, 0, 0]} maxBarSize={36} />
            </BarChart>
          </ResponsiveContainer>
        </Panel>

        <Panel title="Profit by month">
          <ResponsiveContainer width="100%" height={230}>
            <BarChart data={summary.charts.monthly_profit} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--panel-border)" />
              <XAxis dataKey="month" tick={axisTick} tickLine={false} axisLine={false} />
              <YAxis tick={axisTick} tickLine={false} axisLine={false} width={52} tickFormatter={inrShort} />
              <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'rgba(245,241,232,0.05)' }} formatter={v => [inr(v), 'Profit']} />
              <Bar dataKey="profit" fill={COLOR.profit} radius={[4, 4, 0, 0]} maxBarSize={36} />
            </BarChart>
          </ResponsiveContainer>
        </Panel>
      </div>

      <Panel title="Daily profit">
        <ResponsiveContainer width="100%" height={230}>
          <LineChart data={summary.charts.daily_profit} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--panel-border)" />
            <XAxis dataKey="date" tick={axisTick} tickLine={false} axisLine={false} minTickGap={40} />
            <YAxis tick={axisTick} tickLine={false} axisLine={false} width={52} tickFormatter={inrShort} />
            <Tooltip contentStyle={tooltipStyle} formatter={v => [inr(v), 'Profit']} />
            <Line type="monotone" dataKey="profit" stroke={COLOR.profit} strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </Panel>

      <div className="two-col">
        <Panel title="Best sellers (items sold)">
          <HorizontalBars data={best} nameKey="product" valueKey="orders" color={COLOR.count} format={v => v.toLocaleString('en-IN')} label="Items sold" />
        </Panel>
        <Panel title="Sales by product">
          <HorizontalBars data={byProduct} nameKey="product" valueKey="revenue" color={COLOR.sales} format={inr} tick={inrShort} label="Sales" />
        </Panel>
      </div>

      <Panel title="Latest sales">
        <table className="data-table card-table">
          <thead>
            <tr><th>Product</th><th>Sale</th><th>Cost</th><th>Profit</th><th>When</th></tr>
          </thead>
          <tbody>
            {summary.recent_sales.map((r, i) => (
              <tr key={i}>
                <td data-label="Product" className="card-title">{r.product_name}</td>
                <td data-label="Sale" className="num">{inr(r.revenue)}</td>
                <td data-label="Cost" className="num">{inr(r.cost)}</td>
                <td data-label="Profit" className="num">{inr(r.profit)}</td>
                <td data-label="When" className="muted">{niceDateTime(r.sale_date)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </div>
  )
}

function ExpensesTab({ summary, loading }) {
  if (loading || !summary) return <p className="muted">Loading…</p>
  const e = summary.expenses
  if (!e.total_expenses) {
    return (
      <Panel title="No expenses in this range">
        <p className="muted" style={{ marginTop: 0 }}>Stock you buy is added to Expenses automatically. You can also log rent, gas and other costs.</p>
        <Link to="/expenses" className="btn btn-primary">Log an expense</Link>
      </Panel>
    )
  }
  return (
    <div className="stack">
      <div className="kpi-row kpi-row-2">
        <TicketCard eyebrow="Spent in this range" value={inr(e.total_expenses)} accent="jam" />
        <TicketCard eyebrow="Biggest category" value={e.by_category[0]?.category || '—'} accent="amber" />
      </div>
      <div className="two-col">
        <Panel title="Spent by category">
          <HorizontalBars data={topWithOther(e.by_category, 'category', 'amount')} nameKey="category" valueKey="amount" color={COLOR.spent} format={inr} tick={inrShort} label="Spent" />
        </Panel>
        <Panel title="Spent by month">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={e.monthly_expenses} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--panel-border)" />
              <XAxis dataKey="month" tick={axisTick} tickLine={false} axisLine={false} />
              <YAxis tick={axisTick} tickLine={false} axisLine={false} width={52} tickFormatter={inrShort} />
              <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'rgba(245,241,232,0.05)' }} formatter={v => [inr(v), 'Spent']} />
              <Bar dataKey="amount" fill={COLOR.spent} radius={[4, 4, 0, 0]} maxBarSize={36} />
            </BarChart>
          </ResponsiveContainer>
        </Panel>
      </div>
      <p className="muted small">To add or delete an expense, open <Link to="/expenses" className="link">Expenses</Link>.</p>
    </div>
  )
}

// Ranked bars with the names on the left: easier to read than a pie on a phone
function HorizontalBars({ data, nameKey, valueKey, color, format, tick, label }) {
  const height = Math.max(120, data.length * 34 + 30)
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 12, left: 0, bottom: 0 }} barCategoryGap={6}>
        <CartesianGrid horizontal={false} stroke="var(--panel-border)" />
        <XAxis type="number" tick={axisTick} tickLine={false} axisLine={false} tickFormatter={tick} />
        <YAxis dataKey={nameKey} type="category" width={104} tick={axisTick} tickLine={false} axisLine={false} interval={0} />
        <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'rgba(245,241,232,0.05)' }} formatter={v => [format(v), label]} />
        <Bar dataKey={valueKey} fill={color} radius={[0, 4, 4, 0]} maxBarSize={22} />
      </BarChart>
    </ResponsiveContainer>
  )
}

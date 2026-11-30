// Money, dates and quantities written the way people in India read them.

export const inr = n => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`

// Short money for chart axes: ₹950, ₹12k, ₹2.6L
export function inrShort(n) {
  const v = Number(n || 0)
  const abs = Math.abs(v)
  if (abs >= 100000) return `₹${+(v / 100000).toFixed(1)}L`
  if (abs >= 1000) return `₹${+(v / 1000).toFixed(1)}k`
  return `₹${Math.round(v)}`
}

// 0.5 -> "0.5", 9 -> "9", 1.2345 -> "1.235"
export const qty = n => String(+Number(n || 0).toFixed(3))

const pad = n => String(n).padStart(2, '0')
export const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const monthKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`

// 'YYYY-MM-DD' -> Date at local midnight
export function fromIsoDate(iso) {
  if (!iso) return null
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}

// 'YYYY-MM-DD' -> "Wed, 2 Dec"
export function niceDate(iso, opts = { weekday: 'short', day: 'numeric', month: 'short' }) {
  const d = fromIsoDate(iso)
  return d ? d.toLocaleDateString('en-IN', opts) : '—'
}

// SQLite CURRENT_TIMESTAMP is UTC without a zone marker. A plain date is left as it is.
export function fromSqlite(ts) {
  if (!ts) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(ts)) return fromIsoDate(ts)
  return new Date(ts.replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(ts) ? '' : 'Z'))
}

// Saved timestamp -> "1 Dec, 1:43 pm" (adds the year when it isn't this year)
export function niceDateTime(ts) {
  const d = fromSqlite(ts)
  if (!d || Number.isNaN(d.getTime())) return ts || '—'
  const sameYear = d.getFullYear() === new Date().getFullYear()
  const day = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) })
  if (/^\d{4}-\d{2}-\d{2}$/.test(ts)) return day
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }).toLowerCase()
  return `${day}, ${time}`
}

// Browser offset in minutes east of UTC (India = 330), for the server's "today"
export const tzOffset = () => -new Date().getTimezoneOffset()

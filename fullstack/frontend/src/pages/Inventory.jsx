import { useEffect, useState } from 'react'
import { getInventory, addInventoryItem, restockItem, deleteInventoryItem, updateInventoryItem } from '../api/client'
import Panel from '../components/Panel'
import VoiceAdd from '../components/VoiceAdd'
import { input, label, field, buttonPrimary, buttonGhost, buttonDanger, table, th, td, badge } from '../components/ui'

// Stock is kept in kg, litres, pieces or packets. Grams and ml are entered as kg and litres (500 g = 0.5).
const UNITS = ['kg', 'l', 'pcs', 'packet']
const emptyForm = { item_name: '', category: '', quantity: '', unit: 'kg', total_cost: '', reorder_threshold: 1 }

const unitWord = u => ({ pcs: 'piece', l: 'litre' }[u] || u)
const money = n => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const qty = n => Number(Math.round(Number(n || 0) * 1000) / 1000).toLocaleString('en-IN', { maximumFractionDigits: 3 })
const shortDate = s => (s ? new Date(s.replace(' ', 'T') + 'Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '')

export default function Inventory() {
  const [items, setItems] = useState([])
  const [form, setForm] = useState(emptyForm)
  const [restock, setRestock] = useState({})   // id -> { qty, cost }
  const [editing, setEditing] = useState(null) // { id, quantity, cost_per_unit, reorder_threshold }
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = () => getInventory().then(setItems)

  useEffect(() => { load() }, [])

  const say = (text, isError = false) => { setNotice(isError ? '' : text); setError(isError ? text : '') }
  const detail = (err, fallback) => {
    const d = err?.response?.data?.detail
    return Array.isArray(d) ? d.map(x => x.msg || x).join(' ') : d || fallback
  }

  async function handleAdd(e) {
    e.preventDefault()
    try {
      const saved = await addInventoryItem({
        item_name: form.item_name,
        category: form.category,
        quantity: Number(form.quantity) || 0,
        unit: form.unit,
        total_cost: Number(form.total_cost) || 0,
        reorder_threshold: Number(form.reorder_threshold) || 0,
      })
      setForm(emptyForm)
      say(`${saved.item_name} added: ${qty(saved.quantity)} ${saved.unit}${saved.stock_value ? ` for ${money(saved.stock_value)}` : ''}.`)
      load()
    } catch (err) {
      say(detail(err, 'Could not add the item.'), true)
    }
  }

  async function handleRestock(it) {
    const r = restock[it.id] || {}
    const add = Number(r.qty || 0)
    if (!add) return
    const paid = Number(r.cost) > 0 ? Number(r.cost) : null
    try {
      const saved = await restockItem(it.id, add, { unit: it.unit, total_cost: paid })
      setRestock(s => ({ ...s, [it.id]: {} }))
      say(`${it.item_name}: ${qty(it.quantity)} → ${qty(saved.quantity)} ${saved.unit}, stock value ${money(it.stock_value)} → ${money(saved.stock_value)}.`)
      load()
    } catch (err) {
      say(detail(err, 'Could not add the stock.'), true)
    }
  }

  async function saveEdit() {
    try {
      const saved = await updateInventoryItem(editing.id, {
        quantity: Number(editing.quantity),
        cost_per_unit: Number(editing.cost_per_unit),
        reorder_threshold: Number(editing.reorder_threshold),
      })
      setEditing(null)
      say(`${saved.item_name} updated: ${money(saved.cost_per_unit)} per ${unitWord(saved.unit)}, stock value ${money(saved.stock_value)}.`)
      load()
    } catch (err) {
      say(detail(err, 'Could not save the changes.'), true)
    }
  }

  async function handleDelete(id, name) {
    if (!window.confirm(`Delete ${name} from your inventory?`)) return
    await deleteInventoryItem(id)
    say(`${name} deleted.`)
    load()
  }

  const totals = items.reduce((t, it) => ({ value: t.value + Number(it.stock_value || 0), spent: t.spent + Number(it.total_spent || 0) }), { value: 0, spent: 0 })
  const perUnitPreview = Number(form.quantity) > 0 && Number(form.total_cost) > 0 ? Number(form.total_cost) / Number(form.quantity) : 0

  return (
    <div>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 30 }}>Inventory</h1>
        <p style={{ color: 'var(--flour-dim)', marginTop: 6 }}>Ingredients, what you paid for them, and reorder levels. Weights are in kg, liquids in litres.</p>
      </div>

      {notice && <Banner text={notice} color="var(--sage)" />}
      {error && <Banner text={error} color="var(--jam)" />}

      <VoiceAdd existing={items} onDone={m => { say(m); load() }} />

      <Panel title={`Current stock (${items.length})`} style={{ marginBottom: 20 }}>
        <p style={{ color: 'var(--flour-dim)', fontSize: 12, marginTop: 0 }}>
          <strong>Stock value</strong> is what's on your shelf now, at the average price you paid; it goes down as orders use the stock.{' '}
          <strong>Spent so far</strong> is everything you've paid for the item; it only goes up when you buy more.
        </p>
        <div style={{ overflowX: 'auto' }}>
          <table style={table} className="wide-table inventory-table">
            <thead>
              <tr>
                {['Item', 'In stock', 'Avg price', 'Stock value', 'Spent so far', 'Last bought', 'Status', 'Add stock (qty, ₹ paid)', ''].map(h => (
                  <th key={h} style={th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map(it => {
                const low = it.quantity <= it.reorder_threshold
                const r = restock[it.id] || {}
                const isEditing = editing?.id === it.id
                const last = it.last_purchase
                return (
                  <tr key={it.id}>
                    <td style={td}>
                      {it.item_name}
                      <div style={{ color: 'var(--flour-dim)', fontSize: 11 }}>{it.category}</div>
                    </td>
                    <td style={td} className="num">
                      {isEditing
                        ? <input type="number" step="any" min="0" style={{ ...input, width: 80, padding: '6px 8px' }} value={editing.quantity}
                            onChange={e => setEditing(x => ({ ...x, quantity: e.target.value }))} aria-label={`${it.item_name} quantity in ${it.unit}`} />
                        : <>{qty(it.quantity)} {it.unit}</>}
                    </td>
                    <td style={td} className="num">
                      {isEditing
                        ? <input type="number" step="any" min="0" style={{ ...input, width: 90, padding: '6px 8px' }} value={editing.cost_per_unit}
                            onChange={e => setEditing(x => ({ ...x, cost_per_unit: e.target.value }))} aria-label={`${it.item_name} price per ${it.unit}`} />
                        : <>{money(it.cost_per_unit)}<span style={{ color: 'var(--flour-dim)' }}>/{it.unit}</span></>}
                    </td>
                    <td style={td} className="num">{money(it.stock_value)}</td>
                    <td style={td} className="num">{money(it.total_spent)}</td>
                    <td style={{ ...td, fontSize: 12 }} className="num">
                      {last
                        ? <>{qty(last.quantity)} {last.unit}{last.cost ? ` for ${money(last.cost)}` : ''}<div style={{ color: 'var(--flour-dim)' }}>{shortDate(last.purchased_at)}</div></>
                        : <span style={{ color: 'var(--flour-dim)' }}>—</span>}
                    </td>
                    <td style={td}>
                      {isEditing
                        ? <label style={{ fontSize: 11, color: 'var(--flour-dim)' }}>Reorder at
                            <input type="number" step="any" min="0" style={{ ...input, width: 70, padding: '6px 8px', marginTop: 3 }} value={editing.reorder_threshold}
                              onChange={e => setEditing(x => ({ ...x, reorder_threshold: e.target.value }))} />
                          </label>
                        : <span style={badge(low ? 'var(--jam)' : 'var(--sage)')}>{low ? 'Low stock' : 'OK'}</span>}
                    </td>
                    <td style={td}>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <input
                          type="number" min="0" step="any" placeholder={it.unit}
                          style={{ ...input, width: 64, padding: '6px 8px' }}
                          value={r.qty || ''}
                          onChange={e => setRestock(s => ({ ...s, [it.id]: { ...r, qty: e.target.value } }))}
                          aria-label={`Add ${it.item_name} in ${it.unit}`}
                        />
                        <input
                          type="number" min="0" step="any" placeholder="₹"
                          style={{ ...input, width: 72, padding: '6px 8px' }}
                          value={r.cost || ''}
                          onChange={e => setRestock(s => ({ ...s, [it.id]: { ...r, cost: e.target.value } }))}
                          aria-label={`Price paid for the ${it.item_name}`}
                        />
                        <button style={{ ...buttonPrimary, padding: '6px 10px', fontSize: 12 }} onClick={() => handleRestock(it)}>Add</button>
                      </div>
                    </td>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>
                      {isEditing
                        ? <>
                            <button style={{ ...buttonPrimary, padding: '6px 10px', fontSize: 12, marginRight: 6 }} onClick={saveEdit}>Save</button>
                            <button style={{ ...buttonGhost, padding: '6px 10px', fontSize: 12 }} onClick={() => setEditing(null)}>Cancel</button>
                          </>
                        : <>
                            <button style={{ ...buttonGhost, padding: '6px 10px', fontSize: 12, marginRight: 6 }}
                              onClick={() => setEditing({ id: it.id, quantity: it.quantity, cost_per_unit: it.cost_per_unit, reorder_threshold: it.reorder_threshold })}>
                              Edit
                            </button>
                            <button style={buttonDanger} onClick={() => handleDelete(it.id, it.item_name)}>Delete</button>
                          </>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
            {items.length > 0 && (
              <tfoot>
                <tr>
                  <td style={{ ...td, fontWeight: 600 }} colSpan={3}>Total</td>
                  <td style={{ ...td, fontWeight: 600 }} className="num">{money(totals.value)}</td>
                  <td style={{ ...td, fontWeight: 600 }} className="num">{money(totals.spent)}</td>
                  <td style={td} colSpan={4} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <p style={{ color: 'var(--flour-dim)', fontSize: 12, marginBottom: 0 }}>
          Bought more? Enter the quantity and what you paid, then Add. Wrong price? Use Edit to set the price per kg; this revalues the stock but doesn't change what you've spent.
        </p>
      </Panel>

      <Panel title="Add new item">
        <form onSubmit={handleAdd} className="add-item-form">
          <div className="grid-3">
            <div style={field}>
              <label style={label}>Item name</label>
              <input style={input} required value={form.item_name} placeholder="Sugar"
                onChange={e => setForm(f => ({ ...f, item_name: e.target.value }))} />
            </div>
            <div style={field}>
              <label style={label}>Category</label>
              <input style={input} value={form.category} placeholder="Raw Material"
                onChange={e => setForm(f => ({ ...f, category: e.target.value }))} />
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <div style={{ ...field, flex: 1 }}>
                <label style={label}>Quantity</label>
                <input type="number" step="any" min="0" style={input} value={form.quantity} placeholder="5"
                  onChange={e => setForm(f => ({ ...f, quantity: e.target.value }))} />
              </div>
              <div style={{ ...field, width: 96 }}>
                <label style={label}>Unit</label>
                <select style={input} value={form.unit} onChange={e => setForm(f => ({ ...f, unit: e.target.value }))}>
                  {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
            </div>
            <div style={field}>
              <label style={label}>Price paid (total ₹)</label>
              <input type="number" step="any" min="0" style={input} value={form.total_cost} placeholder="300"
                onChange={e => setForm(f => ({ ...f, total_cost: e.target.value }))} />
              <div style={{ color: 'var(--flour-dim)', fontSize: 11, marginTop: 4 }}>
                {perUnitPreview ? `${money(perUnitPreview)} per ${unitWord(form.unit)}` : 'What you paid for this quantity'}
              </div>
            </div>
            <div style={field}>
              <label style={label}>Reorder when below ({form.unit})</label>
              <input type="number" step="any" min="0" style={input} value={form.reorder_threshold}
                onChange={e => setForm(f => ({ ...f, reorder_threshold: e.target.value }))} />
            </div>
            <div style={{ ...field, display: 'flex', alignItems: 'flex-end' }}>
              <button type="submit" style={{ ...buttonPrimary, width: '100%' }}>Add item</button>
            </div>
          </div>
          <p style={{ color: 'var(--flour-dim)', fontSize: 12, margin: 0 }}>For grams, type the kg amount: 500 g = 0.5 kg, 250 ml = 0.25 l.</p>
        </form>
      </Panel>
    </div>
  )
}

function Banner({ text, color }) {
  return (
    <div style={{
      padding: '10px 14px', borderRadius: 8, marginBottom: 16,
      background: `${color}18`, border: `1px solid ${color}55`, color, fontSize: 13,
    }}>
      {text}
    </div>
  )
}

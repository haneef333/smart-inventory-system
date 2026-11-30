import { useEffect, useRef, useState } from 'react'
import { addInventoryItem, restockItem } from '../api/client'
import Panel from './Panel'
import { parseStock, guessCategory } from '../utils/parseStock'
import { input, buttonPrimary, buttonGhost, buttonDanger, badge } from './ui'

const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null

const ERRORS = {
  'not-allowed': 'The microphone is blocked. Click the 🔒 icon next to the web address, allow the microphone, and try again.',
  'service-not-allowed': 'The microphone is blocked. Allow it in your browser settings and try again.',
  'audio-capture': 'No microphone was found. Check that one is connected, or type below.',
  network: 'Voice typing needs an internet connection, and does not work in Brave or some privacy browsers. Try Chrome, or type below.',
}

// Quick-add stock by speaking or typing: "sugar 5kg cost 300, 16 eggs 100 rupees, butter 500 grams for 250"
export default function VoiceAdd({ existing, onDone }) {
  const [text, setText] = useState('')
  const [rows, setRows] = useState(null)       // null = nothing parsed yet
  const [listening, setListening] = useState(false)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [log, setLog] = useState([])       // tiny status trail so we can see what the mic is doing
  const note = t => setLog(l => [...l.slice(-5), t])

  const recRef = useRef(null)
  const wantRef = useRef(false)    // true from "Speak" until the person taps "Stop"
  const baseRef = useRef('')       // what was already in the box when the mic started
  const finalRef = useRef('')      // everything heard so far (survives restarts)
  const failRef = useRef(0)
  const textRef = useRef('')
  useEffect(() => { textRef.current = text }, [text])

  // leaving the page switches the mic off
  useEffect(() => () => { wantRef.current = false; recRef.current?.abort?.() }, [])

  // Chrome ends a session on its own after a pause; we quietly start the next one
  // so listening only stops when the person taps Stop.
  function startSession() {
    const rec = new SR()
    rec.lang = 'en-IN'
    rec.continuous = true
    rec.interimResults = true
    const startedAt = Date.now()
    let gotResult = false

    rec.onresult = e => {
      gotResult = true
      failRef.current = 0
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]
        if (r.isFinal) finalRef.current += r[0].transcript.trim() + ' '
        else interim += r[0].transcript
      }
      setText((baseRef.current + finalRef.current + interim).trim())
    }

    rec.onerror = e => {
      note(`error: ${e.error}`)
      if (e.error === 'no-speech' || e.error === 'aborted') return // onend restarts it
      wantRef.current = false
      setMsg(ERRORS[e.error] || `Voice typing stopped (${e.error}). You can type below instead.`)
    }

    rec.onend = () => {
      note('session ended')
      if (!wantRef.current) { setListening(false); return }
      // if it keeps dying instantly, give up instead of looping forever
      if (!gotResult && Date.now() - startedAt < 800) failRef.current++
      else failRef.current = 0
      if (failRef.current >= 4) {
        wantRef.current = false
        setListening(false)
        setMsg('Voice typing is not working in this browser. Type below, or use the 🎤 key on your phone keyboard.')
        return
      }
      setTimeout(() => { if (wantRef.current) startSession() }, 200)
    }

    rec.onstart = () => note('mic started')
    rec.onaudiostart = () => note('hearing audio from the mic')
    rec.onspeechstart = () => note('speech detected')

    recRef.current = rec
    try { rec.start() } catch (err) { note(`could not start: ${err?.message || err}`) }
  }

  function startListening() {
    if (!SR) return
    setMsg('')
    baseRef.current = text.trim() ? text.trim() + ', ' : ''
    finalRef.current = ''
    failRef.current = 0
    wantRef.current = true
    setListening(true)
    startSession()
  }

  function stopListening() {
    wantRef.current = false
    recRef.current?.stop()
    setListening(false)
    // show what it understood straight away
    setTimeout(() => review(textRef.current), 500)
  }

  function review(t = text) {
    const found = prepare(parseStock(t), existing)
    if (!found.length) { setMsg('I could not find any items. Try "sugar 5kg cost 300, 16 eggs 100 rupees".'); setRows(null); return }
    setMsg(''); setRows(found)
  }

  const update = (i, patch) => setRows(rs => rs.map((r, idx) => idx === i ? { ...r, ...patch } : r))

  async function saveAll() {
    setBusy(true); setMsg('')
    const failed = []
    let ok = 0
    for (const r of rows) {
      try {
        const paid = Number(r.price_total) > 0 ? Number(r.price_total) : null
        if (r.match) await restockItem(r.match.id, Number(r.quantity), { unit: r.unit, total_cost: paid })
        else await addInventoryItem({
          item_name: r.item_name,
          category: r.category,
          quantity: Number(r.quantity),
          unit: r.unit,
          total_cost: paid || 0,
          reorder_threshold: Number(r.reorder_threshold),
        })
        ok++
      } catch (err) {
        failed.push(r)
      }
    }
    setBusy(false)
    onDone?.(`${ok} item${ok === 1 ? '' : 's'} saved${failed.length ? `, ${failed.length} failed` : ''}.`)
    if (failed.length) { setRows(failed); setMsg('Some items could not be saved. They are still listed below.') }
    else { setRows(null); setText(''); finalRef.current = '' }
  }

  return (
    <Panel title="Quick add by voice or text" style={{ marginBottom: 20 }}>
      <p style={{ color: 'var(--flour-dim)', fontSize: 13.5, marginTop: 0, lineHeight: 1.5 }}>
        Say or type everything at once, like <em>“sugar 5kg cost 300, 16 eggs 100 rupees”</em>.
      </p>
      <details className="help">
        <summary>More about prices and units</summary>
        <p>
          The price is what you paid in total. Say <em>“rate 60”</em> or <em>“60 per kg”</em> to give the price per kg instead.
          Grams are saved as kg (500 g = 0.5 kg) and ml as litres. If you already have the item, the new stock and money are added to it.
          You can check and fix everything before it is saved.
        </p>
      </details>

      <textarea
        value={text}
        onChange={e => setText(e.target.value)}
        readOnly={listening}
        rows={3}
        placeholder="Tap Speak and talk, or type here…"
        style={{ ...input, resize: 'vertical', fontFamily: 'inherit' }}
      />

      <div style={{ display: 'flex', gap: 10, marginTop: 10, flexWrap: 'wrap' }}>
        {SR && (
          <button type="button" onClick={listening ? stopListening : startListening}
            style={{ ...buttonGhost, ...(listening ? { borderColor: 'var(--jam)', color: 'var(--jam)' } : {}) }}>
            {listening ? '■ Stop' : '🎤 Speak'}
          </button>
        )}
        <button type="button" style={buttonPrimary} onClick={() => review()} disabled={!text.trim() || listening}>Review items</button>
        {text && !listening && <button type="button" style={buttonGhost} onClick={() => { setText(''); finalRef.current = ''; setRows(null); setMsg('') }}>Clear</button>}
      </div>

      {listening && <p style={{ color: 'var(--jam)', fontSize: 13, marginBottom: 0 }}>● Listening. Take your time, it keeps going until you tap Stop.</p>}
      {!SR && <p style={{ color: 'var(--flour-dim)', fontSize: 12, marginBottom: 0 }}>
        This browser has no built-in voice input. Use the 🎤 key on your phone keyboard to dictate into the box instead.
      </p>}
      {msg && <p style={{ color: 'var(--jam)', fontSize: 13, marginBottom: 0 }}>{msg}</p>}
      {log.length > 0 && (
        <p className="num" style={{ color: 'var(--flour-dim)', fontSize: 11, marginBottom: 0 }}>
          Mic status: {log.join(' → ')}
        </p>
      )}

      {rows && (
        <div style={{ marginTop: 16 }}>
          <div className="eyebrow" style={{ marginBottom: 8 }}>Check before saving ({rows.length})</div>
          <div className="table-scroll">
            <table className="data-table card-table wide-table review-table">
              <thead><tr>
                {['Item', 'Category', 'Qty', 'Unit', 'Price paid ₹', 'After saving', ''].map(h => <th key={h}>{h}</th>)}
              </tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i}>
                    <td data-label="Item" className="card-full">
                      <input style={cell} aria-label="Item name" value={r.item_name} onChange={e => update(i, { item_name: e.target.value })} disabled={!!r.match} />
                      {r.match && <div style={{ marginTop: 4 }}>
                        <span style={badge('#7c9473')}>adds to existing stock</span>
                        {r.match.unit !== r.unit && <div style={{ color: 'var(--jam)', fontSize: 11, marginTop: 3 }}>
                          Existing stock is in {r.match.unit}
                        </div>}
                      </div>}
                    </td>
                    <td data-label="Category"><input style={cell} aria-label="Category" value={r.category} onChange={e => update(i, { category: e.target.value })} disabled={!!r.match} /></td>
                    <td data-label="Qty"><input style={{ ...cell, width: 80 }} aria-label="Quantity" type="number" step="any" min="0" value={r.quantity} onChange={e => update(i, { quantity: e.target.value })} /></td>
                    <td data-label="Unit">
                      <select style={{ ...cell, width: 74 }} aria-label="Unit" value={r.unit} onChange={e => update(i, { unit: e.target.value })}>
                        {unitChoices(r.unit).map(u => <option key={u} value={u}>{u}</option>)}
                      </select>
                    </td>
                    <td data-label="Price paid ₹">
                      <input style={{ ...cell, width: 90 }} aria-label="Price paid in rupees" type="number" step="any" min="0" placeholder="0" value={r.price_total}
                        onChange={e => update(i, { price_total: e.target.value })} />
                      <div style={{ color: 'var(--flour-dim)', fontSize: 11, marginTop: 3 }}>
                        {perUnit(r) > 0 ? `₹${round(perUnit(r))} per ${unitWord(r.unit)}` : 'total for this quantity'}
                      </div>
                    </td>
                    <td data-label="After saving" style={{ fontSize: 12 }} className="num">{afterSaving(r)}</td>
                    <td className="card-actions"><button type="button" style={buttonDanger} onClick={() => setRows(rs => rs.filter((_, idx) => idx !== i))}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" style={{ ...buttonPrimary, marginTop: 14 }} onClick={saveAll} disabled={busy || !rows.length}>
            {busy ? 'Saving…' : `Save ${rows.length} item${rows.length === 1 ? '' : 's'}`}
          </button>
        </div>
      )}
    </Panel>
  )
}

const cell = { ...input, padding: '6px 8px', fontSize: 13, minWidth: 0 }

// the app stores cost per unit; people say what they paid in total
const perUnit = r => (Number(r.quantity) > 0 ? Number(r.price_total || 0) / Number(r.quantity) : 0)
const round = n => (n >= 1 ? Math.round(n * 100) / 100 : Math.round(n * 10000) / 10000)
const money = n => `₹${Math.round(Number(n || 0)).toLocaleString('en-IN')}`

const UNIT_LIST = ['kg', 'l', 'pcs', 'packet']
const unitWord = u => ({ pcs: 'piece', l: 'litre' }[u] || u || 'unit')
const unitChoices = u => (UNIT_LIST.includes(u) ? UNIT_LIST : [u, ...UNIT_LIST])

// grams/ml typed into a kg/litre item are converted, like the server does
const SAME = { kg: 1, g: 0.001, l: 1, ml: 0.001 }
function inItemUnit(qty, from, to) {
  if (from === to || !(from in SAME) || !(to in SAME)) return qty
  const kgFamily = u => u === 'kg' || u === 'g'
  if (kgFamily(from) !== kgFamily(to)) return qty
  return (qty * SAME[from]) / SAME[to]
}

// "4 kg → 9 kg · ₹400 → ₹900" for items you already have, "new item" otherwise
function afterSaving(r) {
  const qty = Number(r.quantity) || 0
  const paid = Number(r.price_total) || 0
  if (!r.match) return paid ? `new: ${qty} ${r.unit}, ${money(paid)}` : `new: ${qty} ${r.unit}`
  const m = r.match
  const added = inItemUnit(qty, r.unit, m.unit)
  const value = Number(m.stock_value || 0)
  const newValue = value + (paid || added * Number(m.cost_per_unit || 0))
  return (
    <>
      {round(m.quantity)} → {round(Number(m.quantity) + added)} {m.unit}
      <div style={{ color: 'var(--flour-dim)' }}>{money(value)} → {money(newValue)}{paid ? '' : ' (at current price)'}</div>
    </>
  )
}

function prepare(parsed, existing) {
  const byName = new Map((existing || []).map(i => [i.item_name.trim().toLowerCase(), i]))
  return parsed.map(r => ({
    ...r,
    category: guessCategory(r.item_name),
    reorder_threshold: r.unit === 'pcs' ? 10 : r.unit === 'packet' ? 2 : 1,
    match: byName.get(r.item_name.trim().toLowerCase()) || null,
  }))
}

// Turns a spoken/typed sentence into inventory rows.
//   "sugar 5kg cost 300, 16 eggs 100 rupees, butter 500 grams for 250"
//   -> Sugar 5 kg ₹300, Eggs 16 pcs ₹100, Butter 0.5 kg ₹250
// Stock is kept in kg and litres: 500 g becomes 0.5 kg, 250 ml becomes 0.25 l.
// Works with commas, "and", new lines, or no separators at all.

const SMALL_NUMBERS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70,
  eighty: 80, ninety: 90,
}

// spoken unit -> [stored unit, multiplier]
const UNITS = {
  kg: ['kg', 1], kgs: ['kg', 1], kilo: ['kg', 1], kilos: ['kg', 1], kilogram: ['kg', 1], kilograms: ['kg', 1],
  g: ['kg', 0.001], gm: ['kg', 0.001], gms: ['kg', 0.001], gram: ['kg', 0.001], grams: ['kg', 0.001], gr: ['kg', 0.001],
  l: ['l', 1], lt: ['l', 1], ltr: ['l', 1], ltrs: ['l', 1], litre: ['l', 1], litres: ['l', 1], liter: ['l', 1], liters: ['l', 1],
  ml: ['l', 0.001], millilitre: ['l', 0.001], milliliter: ['l', 0.001], millilitres: ['l', 0.001], milliliters: ['l', 0.001],
  pcs: ['pcs', 1], pc: ['pcs', 1], piece: ['pcs', 1], pieces: ['pcs', 1], nos: ['pcs', 1],
  dozen: ['pcs', 12], dozens: ['pcs', 12],
  packet: ['packet', 1], packets: ['packet', 1], pack: ['packet', 1], packs: ['packet', 1],
}

// rupees, rupee, rupess, rupaye, rs, inr ...  (speech and typing are both messy)
const isCurrency = t => /^(rs|inr|rup\w*|bucks)$/.test(t || '')

// "cost 300", "price is 300", "paid 300", "total 300", "for 300" -> what was paid for this quantity
const TOTAL_WORDS = new Set(['cost', 'costs', 'costing', 'coast', 'price', 'priced', 'paid', 'pay', 'total', 'amount', 'for', 'spent'])
// "rate 60", "at 60", "@ 60" -> price per kg / litre / piece
const RATE_WORDS = new Set(['rate', 'at', '@'])
// words that can sit between "cost" and the number: "cost is 300", "price of rs 300"
const LINKERS = new Set(['is', 'was', 'of', 'about', 'around', 'only', 'just', '='])

const FILLER = new Set(['and', 'of', 'add', 'adding', 'please', 'i', 'we', 'need', 'have', 'got', 'bought', 'buy', 'also', 'then', 'next', 'a', 'an', 'the', 'some', 'worth', 'is', 'was', 'with', 'weight', 'quantity', 'qty'])

const CATEGORY_HINTS = [
  ['Dairy', ['milk', 'butter', 'cheese', 'cream', 'egg', 'eggs', 'curd', 'yogurt', 'yoghurt', 'paneer', 'ghee']],
  ['Spice', ['cinnamon', 'cardamom', 'clove', 'nutmeg', 'pepper', 'spice', 'masala', 'turmeric']],
  ['Flavoring', ['vanilla', 'essence', 'extract', 'flavour', 'flavor', 'colour', 'color']],
  ['Packaging', ['box', 'boxes', 'bag', 'bags', 'wrapper', 'foil', 'tray', 'ribbon', 'container']],
]

export function guessCategory(name) {
  const words = name.toLowerCase().split(/\s+/)
  for (const [cat, hints] of CATEGORY_HINTS) {
    if (words.some(w => hints.includes(w))) return cat
  }
  return 'Raw Material'
}

const titleCase = s => s.replace(/\b([a-z])/g, c => c.toUpperCase())
const isDigits = t => /^\d+(\.\d+)?$/.test(t || '')

function tokenize(text) {
  return text
    .toLowerCase()
    .replace(/(\d),(\d{3})\b/g, '$1$2')     // 1,500 -> 1500 (before commas split items)
    .replace(/(\d),(\d{3})\b/g, '$1$2')     // 1,00,000
    .replace(/₹/g, ' rs ')
    .replace(/\brs\./g, ' rs ')
    .replace(/\/|\bper\b/g, ' per ')
    .replace(/(\d)([a-z₹]+)/g, '$1 $2')     // 5kg -> 5 kg
    .replace(/([a-z])(\d)/g, '$1 $2')
    .replace(/[,;\n]+/g, ' | ')               // hard separators
    .replace(/[^a-z0-9.|@=\s/-]/g, ' ')
    .split(/\s+/)
    .map(t => (t === '.' ? '' : t.replace(/\.+$/, '')))
    .filter(Boolean)
}

// Reads "300", "3.5", "three hundred fifty", "one thousand two hundred", "two and a half".
// Returns { value, end } where end is the index after the number, or null.
function readNumber(toks, j) {
  if (isDigits(toks[j])) return { value: parseFloat(toks[j]), end: j + 1 }
  let total = 0, current = 0, k = j, seen = false
  while (k < toks.length) {
    const w = toks[k]
    if (w in SMALL_NUMBERS) { current += SMALL_NUMBERS[w]; seen = true; k++; continue }
    if (w === 'hundred') { current = (current || 1) * 100; seen = true; k++; continue }
    if (w === 'thousand') { total += (current || 1) * 1000; current = 0; seen = true; k++; continue }
    if (w === 'lakh' || w === 'lakhs') { total += (current || 1) * 100000; current = 0; seen = true; k++; continue }
    if (w === 'half') { current += 0.5; seen = true; k++; continue }
    if (w === 'quarter') { current += 0.25; seen = true; k++; continue }
    // "two and a half", "one and half", "three hundred and fifty"
    if ((w === 'and' || w === 'a') && seen) {
      const nxt = toks[k + 1] === 'a' ? toks[k + 2] : toks[k + 1]
      if (nxt === 'half' || nxt === 'quarter' || nxt in SMALL_NUMBERS) { k += toks[k + 1] === 'a' ? 2 : 1; continue }
    }
    break
  }
  return seen ? { value: total + current, end: k } : null
}

// Prices:
//   "sugar 5kg cost 300" / "300 rupees" / "rs 300" / "for 300" -> total paid for that quantity
//   "sugar 5kg rate 60" / "at 60" / "60 per kg"                 -> price per kg (5 x 60 = 300 total)
export function parseStock(text) {
  const toks = tokenize(text)
  const rows = []
  let name = []          // words collected for the current item
  let qty = null         // quantity waiting for / holding a name
  let price = null       // { value, perUnit } waiting for its row

  const totalOf = (p, q) => (p.perUnit ? p.value * (q ? q.value * q.mult : 1) : p.value)

  const flush = () => {
    const cleaned = name.filter(w => !FILLER.has(w)).join(' ').trim()
    if (cleaned) {
      rows.push({
        item_name: titleCase(cleaned),
        quantity: qty ? round(qty.value * qty.mult) : 0,
        unit: qty ? qty.unit : 'pcs',
        price_total: price ? round(totalOf(price, qty)) : 0,
        _q: qty,
      })
    }
    name = []; qty = null; price = null
  }

  const givePrice = p => {
    const hasPending = name.some(w => !FILLER.has(w))
    const last = rows[rows.length - 1]
    if (!hasPending && !qty && last) last.price_total = round(totalOf(p, last._q))  // "sugar 5kg cost 300"
    else price = p                                                                // "16 eggs 100 rupees"
  }

  // After a price number: skip "rupees", then "per kg" makes it a price per unit
  const finishPrice = (k, perUnit) => {
    if (isCurrency(toks[k])) k++
    if (toks[k] === 'per' && UNITS[toks[k + 1]]) { perUnit = true; k += 2 }
    else if (toks[k] === 'per' && (toks[k + 1] === 'a' || toks[k + 1] === 'one') && UNITS[toks[k + 2]]) { perUnit = true; k += 3 }
    return { k, perUnit }
  }

  for (let i = 0; i < toks.length; i++) {
    const t = toks[i]
    if (t === '|') { flush(); continue }

    // "cost 300", "price is rs 300", "rate 60", "at 60 per kg"
    if (TOTAL_WORDS.has(t) || RATE_WORDS.has(t)) {
      let j = i + 1
      while (LINKERS.has(toks[j]) || isCurrency(toks[j])) j++
      const n = readNumber(toks, j)
      if (n && !UNITS[toks[n.end]]) {   // "for 2 kg" is a quantity, not a price
        const { k, perUnit } = finishPrice(n.end, RATE_WORDS.has(t))
        givePrice({ value: n.value, perUnit })
        i = k - 1
        continue
      }
      if (t === 'for' || TOTAL_WORDS.has(t)) continue   // a stray "for"/"cost" is not part of the name
    }

    // "rs 300", "₹300"
    if (isCurrency(t)) {
      const n = readNumber(toks, i + 1)
      if (n) {
        const { k, perUnit } = finishPrice(n.end, false)
        givePrice({ value: n.value, perUnit })
        i = k - 1
      }
      continue
    }

    const n = readNumber(toks, i)
    if (n) {
      // "300 rupees" -> price;  "60 per kg" -> price per unit
      if (isCurrency(toks[n.end]) || (toks[n.end] === 'per' && UNITS[toks[n.end + 1]])) {
        const { k, perUnit } = finishPrice(n.end, false)
        givePrice({ value: n.value, perUnit })
        i = k - 1
        continue
      }

      let unit = 'pcs', mult = 1
      let k = n.end
      if (toks[k] === 'a' && UNITS[toks[k + 1]]) k++               // "half a kilo"
      if (UNITS[toks[k]]) { [unit, mult] = UNITS[toks[k]]; k++ }
      const q = { value: n.value, unit, mult }
      i = k - 1

      const nameWords = name.filter(w => !FILLER.has(w))
      if (qty && nameWords.length) {
        flush(); qty = q                  // "16 eggs" is finished, this number starts the next item
      } else if (nameWords.length) {
        qty = q; flush()                  // "sugar 5kg"
      } else {
        qty = q                           // "16 eggs": the name comes next
      }
      continue
    }
    if (t === 'per' || t === '=' || t === '@') continue
    name.push(t)
  }
  flush()
  return rows.map(({ _q, ...r }) => r)
}

// Keeps 0.25 kg and ₹33.33 tidy without losing grams
function round(n) {
  return Math.round(n * 1000) / 1000
}

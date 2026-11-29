// Turns a spoken/typed sentence into inventory rows.
//   "sugar 5kg 16 eggs 1kg dark compound"
//   -> Sugar 5000 g, Eggs 16 pcs, Dark Compound 1000 g
// Works with commas, "and", new lines, or no separators at all.

const NUMBER_WORDS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100, half: 0.5,
}

// spoken unit -> [stored unit, multiplier]
const UNITS = {
  kg: ['g', 1000], kgs: ['g', 1000], kilo: ['g', 1000], kilos: ['g', 1000], kilogram: ['g', 1000], kilograms: ['g', 1000],
  g: ['g', 1], gm: ['g', 1], gms: ['g', 1], gram: ['g', 1], grams: ['g', 1],
  l: ['ml', 1000], lt: ['ml', 1000], ltr: ['ml', 1000], litre: ['ml', 1000], litres: ['ml', 1000], liter: ['ml', 1000], liters: ['ml', 1000],
  ml: ['ml', 1], millilitre: ['ml', 1], milliliter: ['ml', 1], millilitres: ['ml', 1], milliliters: ['ml', 1],
  pcs: ['pcs', 1], pc: ['pcs', 1], piece: ['pcs', 1], pieces: ['pcs', 1], nos: ['pcs', 1],
  dozen: ['pcs', 12], dozens: ['pcs', 12],
  packet: ['packet', 1], packets: ['packet', 1], pack: ['packet', 1], packs: ['packet', 1],
}

// rupees, rupee, rupess, rupaye, rs, inr ...  (speech and typing are both messy)
const isCurrency = t => /^(rs|inr|rup\w*)$/.test(t || '')

const FILLER = new Set(['and', 'of', 'add', 'adding', 'please', 'i', 'we', 'need', 'have', 'got', 'bought', 'buy', 'also', 'then', 'next', 'a', 'an', 'the', 'some', 'worth'])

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

function tokenize(text) {
  return text
    .toLowerCase()
    .replace(/₹/g, ' rs ')
    .replace(/\/|\bper\b/g, ' per ')
    .replace(/(\d)([a-z]+)/g, '$1 $2')       // 5kg -> 5 kg
    .replace(/([a-z])(\d)/g, '$1 $2')
    .replace(/[,;\n]+/g, ' | ')               // hard separators
    .replace(/[^a-z0-9.|@\s/-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

// Prices:
//   "sugar 5kg 250 rupees" / "for 250" / "rs 250"  -> total paid for that quantity
//   "sugar 5kg at 50" / "50 per kg" / "50/kg"       -> price per spoken unit (5 x 50 = 250 total)
export function parseStock(text) {
  const toks = tokenize(text)
  const rows = []
  let name = []          // words collected for the current item
  let qty = null         // quantity waiting for / holding a name
  let price = null       // { value, perUnit } waiting for its row

  const totalOf = (p, q) => (p.perUnit ? p.value * (q ? q.value : 1) : p.value)

  const flush = () => {
    const cleaned = name.filter(w => !FILLER.has(w)).join(' ').trim()
    if (cleaned) {
      rows.push({
        item_name: titleCase(cleaned),
        quantity: qty ? qty.value * qty.mult : 0,
        unit: qty ? qty.unit : 'pcs',
        price_total: price ? totalOf(price, qty) : 0,
        _q: qty,
      })
    }
    name = []; qty = null; price = null
  }

  const givePrice = p => {
    const hasPending = name.some(w => !FILLER.has(w))
    const last = rows[rows.length - 1]
    if (!hasPending && !qty && last) last.price_total = totalOf(p, last._q)  // "sugar 5kg 250 rupees"
    else price = p                                                         // "16 eggs 100 rupees"
  }

  for (let i = 0; i < toks.length; i++) {
    const t = toks[i]
    if (t === '|') { flush(); continue }

    const nextIsNum = k => /^\d+(\.\d+)?$/.test(toks[k] || '')

    // "at 50" / "@ 50"  -> per unit
    if ((t === 'at' || t === '@') && nextIsNum(i + 1)) {
      givePrice({ value: parseFloat(toks[i + 1]), perUnit: true }); i++
      if (isCurrency(toks[i + 1])) i++
      continue
    }
    // "rs 250" / "rupees 250" / "for 250" -> total
    if ((isCurrency(t) || t === 'for') && nextIsNum(i + 1)) {
      givePrice({ value: parseFloat(toks[i + 1]), perUnit: false }); i++
      if (isCurrency(toks[i + 1])) i++
      continue
    }
    // "250 rupees" -> total;  "50 per kg" -> per unit
    if (nextIsNum(i) && isCurrency(toks[i + 1])) {
      givePrice({ value: parseFloat(t), perUnit: false }); i++
      continue
    }
    if (nextIsNum(i) && toks[i + 1] === 'per' && UNITS[toks[i + 2]]) {
      givePrice({ value: parseFloat(t), perUnit: true }); i += 2
      continue
    }

    const isNum = /^\d+(\.\d+)?$/.test(t) || t in NUMBER_WORDS
    if (isNum) {
      const value = /^\d/.test(t) ? parseFloat(t) : NUMBER_WORDS[t]
      let unit = 'pcs', mult = 1
      let next = toks[i + 1]
      if (next === 'a' && UNITS[toks[i + 2]]) { i++; next = toks[i + 1] } // "half a kilo"
      if (next && UNITS[next]) { [unit, mult] = UNITS[next]; i++ }
      const q = { value, unit, mult }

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
    if (t === 'per') continue
    name.push(t)
  }
  flush()
  return rows.map(({ _q, ...r }) => r)
}

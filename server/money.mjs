export const CURRENCIES = ['USD', 'COP', 'MXN', 'EUR', 'ARS', 'CLP', 'PEN', 'GBP']

export function parseMoneyToCents(input) {
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input < 0 || input > 1e9) return null
    return Math.round(input * 100)
  }
  let s = String(input ?? '').trim().replace(/\s/g, '').replace(/[^\d.,]/g, '')
  if (!s || !/\d/.test(s)) return null
  const commas = (s.match(/,/g) || []).length
  const dots = (s.match(/\./g) || []).length
  const lastComma = s.lastIndexOf(',')
  const lastDot = s.lastIndexOf('.')
  if (commas && dots) {
    s = lastComma > lastDot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  } else if (commas + dots > 1) {
    s = s.replace(/[.,]/g, '')
  } else if (commas + dots === 1) {
    const idx = Math.max(lastComma, lastDot)
    const frac = s.length - idx - 1
    s = frac === 3 ? s.replace(/[.,]/g, '') : s.replace(',', '.')
  }
  const n = Number(s)
  if (!Number.isFinite(n) || n < 0 || n > 1e9) return null
  return Math.round(n * 100)
}

const SYMBOLS = { USD: '$', EUR: '€', GBP: '£', MXN: 'MX$', COP: 'COP', ARS: 'ARS', CLP: 'CLP', PEN: 'S/' }

export function formatMoney(cents, currency) {
  const digits = cents % 100 === 0 ? 0 : 2
  const amount = new Intl.NumberFormat('es', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(cents / 100)
  const symbol = SYMBOLS[currency] || currency
  const tight = symbol === '$' || symbol === '€' || symbol === '£' || symbol.endsWith('$') || symbol === 'S/'
  return tight ? `${symbol}${amount}` : `${symbol} ${amount}`
}

export function formatDate(iso) {
  if (!iso) return ''
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', year: 'numeric' }).format(d)
}

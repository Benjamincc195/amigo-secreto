export const CURRENCIES = [
  { code: 'PEN', label: 'Sol' },
  { code: 'USD', label: 'Dólar' },
  { code: 'EUR', label: 'Euro' },
  { code: 'COP', label: 'Peso colombiano' },
  { code: 'MXN', label: 'Peso mexicano' },
  { code: 'ARS', label: 'Peso argentino' },
  { code: 'CLP', label: 'Peso chileno' },
  { code: 'GBP', label: 'Libra' },
]

export function parseMoneyToCents(input: string): number | null {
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

const SYMBOLS: Record<string, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  MXN: 'MX$',
  COP: 'COP',
  ARS: 'ARS',
  CLP: 'CLP',
  PEN: 'S/',
}

export function money(cents: number, currency: string) {
  const digits = cents % 100 === 0 ? 0 : 2
  const amount = new Intl.NumberFormat('es', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(cents / 100)
  const symbol = SYMBOLS[currency] || currency
  const tight = symbol === '$' || symbol === '€' || symbol === '£' || symbol.endsWith('$') || symbol === 'S/'
  return tight ? `${symbol}${amount}` : `${symbol} ${amount}`
}

export function centsToInput(cents: number) {
  return (cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)
}

export function fecha(iso: string | null) {
  if (!iso) return 'Sin fecha'
  const date = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso)
  if (Number.isNaN(date.getTime())) return 'Sin fecha'
  return new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', year: 'numeric' }).format(date)
}

export function fechaHora(iso: string) {
  return new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))
}

export function listaNombres(names: string[]) {
  if (names.length <= 1) return names[0] || ''
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
}

export function sumGifts(gifts: { priceCents: number }[]) {
  return gifts.reduce((total, gift) => total + gift.priceCents, 0)
}

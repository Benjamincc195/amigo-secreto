import { lookup } from 'node:dns/promises'
import net from 'node:net'
import { parseMoneyToCents } from './money.mjs'

const NAMED = {
  amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú',
  Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú',
  ntilde: 'ñ', Ntilde: 'Ñ', uuml: 'ü', Uuml: 'Ü',
  laquo: '«', raquo: '»', mdash: '—', ndash: '–',
}

function decode(value) {
  return String(value || '').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, ent) => {
    if (ent[0] === '#') {
      const code = ent[1] === 'x' || ent[1] === 'X' ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10)
      if (!Number.isFinite(code)) return all
      try { return String.fromCodePoint(code) } catch { return all }
    }
    return NAMED[ent] ?? all
  }).replace(/\s+/g, ' ').trim()
}

function isPrivate(address) {
  if (net.isIP(address) === 4) {
    const [a, b] = address.split('.').map(Number)
    if (a === 10 || a === 127 || a === 0) return true
    if (a === 169 && b === 254) return true
    if (a === 172 && b >= 16 && b <= 31) return true
    if (a === 192 && b === 168) return true
    if (a === 100 && b >= 64 && b <= 127) return true
    return false
  }
  const value = address.toLowerCase()
  if (value === '::1' || value === '::') return true
  if (value.startsWith('fc') || value.startsWith('fd') || value.startsWith('fe80')) return true
  const mapped = value.match(/::ffff:(\d+\.\d+\.\d+\.\d+)/)
  if (mapped) return isPrivate(mapped[1])
  return false
}

export async function assertPublicHttp(raw) {
  let url
  try { url = new URL(String(raw || '').trim()) } catch {
    const error = new Error('El enlace no es válido.')
    error.status = 400
    throw error
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    const error = new Error('El enlace tiene que empezar por https://')
    error.status = 400
    throw error
  }
  if (url.username || url.password || url.href.length > 2000) {
    const error = new Error('Ese enlace no se puede leer.')
    error.status = 400
    throw error
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    const error = new Error('Ese enlace no se puede leer.')
    error.status = 400
    throw error
  }
  if (net.isIP(host) && isPrivate(host)) {
    const error = new Error('Ese enlace no se puede leer.')
    error.status = 400
    throw error
  }
  if (!net.isIP(host)) {
    let records = []
    try { records = await lookup(host, { all: true }) } catch {
      const error = new Error('No pude abrir ese enlace.')
      error.status = 422
      throw error
    }
    if (records.length === 0 || records.some((record) => isPrivate(record.address))) {
      const error = new Error('Ese enlace no se puede leer.')
      error.status = 400
      throw error
    }
  }
  return url
}

function absUrl(value, base) {
  if (!value) return null
  try {
    const url = new URL(value, base)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url.href
  } catch {
    return null
  }
}

function metas(html) {
  const found = []
  for (const tag of html.matchAll(/<meta\s+[^>]*>/gi)) {
    const attr = (name) => {
      const match = tag[0].match(new RegExp(`${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'))
      return match ? decode(match[2] ?? match[3] ?? '') : ''
    }
    const key = (attr('property') || attr('name') || attr('itemprop')).toLowerCase()
    const content = attr('content')
    if (key && content) found.push([key, content])
  }
  return found
}

function metaValue(pairs, keys) {
  for (const key of keys) {
    const hit = pairs.find(([name]) => name === key)
    if (hit) return hit[1]
  }
  return ''
}

function firstImage(image) {
  if (!image) return ''
  if (typeof image === 'string') return image
  if (Array.isArray(image)) return firstImage(image[0])
  if (typeof image === 'object' && typeof image.url === 'string') return image.url
  return ''
}

function offerPrice(offers) {
  const list = Array.isArray(offers) ? offers : offers ? [offers] : []
  for (const offer of list) {
    if (!offer || typeof offer !== 'object') continue
    if (offer.price != null) return String(offer.price)
    if (offer.lowPrice != null) return String(offer.lowPrice)
    const spec = Array.isArray(offer.priceSpecification) ? offer.priceSpecification[0] : offer.priceSpecification
    if (spec?.price != null) return String(spec.price)
  }
  return null
}

function walkProducts(node, found, seen) {
  if (!node || typeof node !== 'object') return
  if (seen.has(node)) return
  seen.add(node)
  if (Array.isArray(node)) {
    node.forEach((item) => walkProducts(item, found, seen))
    return
  }
  const type = node['@type']
  const types = (Array.isArray(type) ? type : type ? [type] : []).map((item) => String(item).toLowerCase())
  if (types.some((item) => item.includes('product'))) found.push(node)
  for (const value of Object.values(node)) {
    if (value && typeof value === 'object') walkProducts(value, found, seen)
  }
}

export function extractProduct(html, pageUrl) {
  const pairs = metas(html)
  const products = []
  for (const block of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { walkProducts(JSON.parse(block[1]), products, new Set()) } catch { /* la página sigue teniendo metas */ }
  }

  let name = ''
  let priceCents = null
  let imageUrl = null
  for (const product of products) {
    const productName = typeof product.name === 'string' ? decode(product.name) : ''
    const cents = offerPrice(product.offers) != null ? parseMoneyToCents(offerPrice(product.offers)) : null
    const image = absUrl(firstImage(product.image), pageUrl)
    if (!name && productName) name = productName
    if (priceCents == null && cents != null) priceCents = cents
    if (!imageUrl && image) imageUrl = image
    if (name && priceCents != null && imageUrl) break
  }

  if (!name) {
    name = metaValue(pairs, ['og:title', 'twitter:title', 'title'])
  }
  if (!name) {
    const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
    if (title) name = decode(title[1].replace(/<[^>]+>/g, ''))
  }
  if (priceCents == null) {
    const raw = metaValue(pairs, ['product:price:amount', 'og:price:amount', 'price', 'pricerange'])
    if (raw) priceCents = parseMoneyToCents(raw)
  }
  if (!imageUrl) {
    imageUrl = absUrl(metaValue(pairs, ['og:image', 'twitter:image', 'image']), pageUrl)
  }

  let source = ''
  try { source = new URL(pageUrl).hostname.replace(/^www\./, '') } catch { source = '' }

  return {
    ok: Boolean(name),
    name: name.slice(0, 160),
    priceCents,
    imageUrl,
    productUrl: pageUrl,
    source,
    warning: name && priceCents == null ? 'Encontré el nombre, pero no el precio. Escríbelo para poder sumar.' : null,
    error: name ? null : 'No pude leer el nombre. Escríbelo tú. El enlace se guarda.',
  }
}

export async function previewUrl(raw) {
  let current = (await assertPublicHttp(raw)).href
  for (let hop = 0; hop < 4; hop++) {
    await assertPublicHttp(current)
    const response = await fetch(current, {
      redirect: 'manual',
      signal: AbortSignal.timeout(12000),
      headers: {
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        accept: 'text/html,application/xhtml+xml',
        'accept-language': 'es-ES,es;q=0.9,en;q=0.8',
      },
    })
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location')
      if (!location) {
        const error = new Error('La página redirigió mal.')
        error.status = 422
        throw error
      }
      current = new URL(location, current).href
      continue
    }
    if (!response.ok) {
      const error = new Error('La tienda no dejó leer esa página. Escribe el nombre y el precio; el enlace se guarda.')
      error.status = 422
      throw error
    }
    const bytes = await response.arrayBuffer()
    if (bytes.byteLength > 1_500_000) {
      const error = new Error('La página es demasiado grande. Escribe el nombre y el precio.')
      error.status = 422
      throw error
    }
    const html = new TextDecoder('utf-8').decode(bytes)
    return extractProduct(html, current)
  }
  const error = new Error('Esa página redirige demasiado.')
  error.status = 422
  throw error
}

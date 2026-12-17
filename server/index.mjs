import crypto from 'node:crypto'
import http from 'node:http'
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { db, tx } from './db.mjs'
import { draw } from './draw.mjs'
import { CURRENCIES, parseMoneyToCents } from './money.mjs'
import { previewUrl } from './preview.mjs'

function loadEnv() {
  const path = join(dirname(fileURLToPath(import.meta.url)), '..', '.env')
  if (!existsSync(path)) return
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue
    const index = trimmed.indexOf('=')
    const key = trimmed.slice(0, index).trim()
    let value = trimmed.slice(index + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    if (process.env[key] == null) process.env[key] = value
  }
}

loadEnv()
process.env.PORT ??= '8787'
if (process.env.NODE_ENV !== 'production') process.env.APP_URL ??= 'http://localhost:5173'

const distDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'dist')
const FILE_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
}

function rememberUrl(req) {
  if (process.env.APP_URL) return
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim()
  if (!host) return
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim()
  process.env.APP_URL = `${proto}://${host}`
}

function serveApp(req, res) {
  if (!existsSync(join(distDir, 'index.html'))) {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('La aplicación está en http://localhost:5173')
    return
  }
  const url = new URL(req.url || '/', 'http://127.0.0.1')
  let pathname = decodeURIComponent(url.pathname)
  if (pathname.endsWith('/')) pathname += 'index.html'
  const file = resolve(distDir, `.${pathname}`)
  const root = resolve(distDir)
  const inside = file === root || file.startsWith(root + sep)
  const safe = inside && existsSync(file) && statSync(file).isFile() ? file : join(distDir, 'index.html')
  const type = FILE_TYPES[extname(safe)] || 'application/octet-stream'
  res.writeHead(200, {
    'content-type': type,
    'cache-control': safe.endsWith('index.html') ? 'no-cache' : 'public, max-age=3600',
  })
  createReadStream(safe).pipe(res)
}

function bad(status, error) {
  const err = new Error(error)
  err.status = status
  throw err
}

function json(res, status, data) {
  const body = JSON.stringify(data)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  })
  res.end(body)
}

function cookies(req) {
  const out = {}
  for (const part of String(req.headers.cookie || '').split(';')) {
    const index = part.indexOf('=')
    if (index === -1) continue
    out[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim())
  }
  return out
}

function setSession(res, token) {
  const secure = (process.env.APP_URL || '').startsWith('https://') ? '; Secure' : ''
  res.setHeader('Set-Cookie', `session=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}${secure}`)
}

function clearSession(res) {
  res.setHeader('Set-Cookie', 'session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0')
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    let settled = false
    const fail = (error) => {
      if (settled) return
      settled = true
      reject(error)
    }
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > 1_000_000) {
        fail(Object.assign(new Error('Demasiado grande.'), { status: 413 }))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (settled) return
      settled = true
      if (!chunks.length) return resolve({})
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))) }
      catch { reject(Object.assign(new Error('No entendí los datos.'), { status: 400 })) }
    })
    req.on('error', fail)
  })
}

function cleanText(value, max) {
  return String(value || '').replace(/[\u0000-\u001F]/g, '').replace(/\s+/g, ' ').trim().slice(0, max)
}

function cleanName(value) {
  const name = cleanText(value, 80)
  return name.length ? name : ''
}

function normEmail(value) {
  return String(value || '').trim().toLowerCase()
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 200
}

function cleanHttpUrl(value) {
  const raw = String(value || '').trim()
  if (!raw) return null
  let url
  try { url = new URL(raw) } catch { bad(400, 'El enlace no es válido.') }
  if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:') || url.href.length > 2000) {
    bad(400, 'El enlace tiene que empezar por https://')
  }
  return url.href
}

function accountFrom(req) {
  const token = cookies(req).session
  if (!token) return null
  return db.prepare('SELECT * FROM accounts WHERE session_token = ?').get(token) || null
}

function participantById(id, email) {
  return db.prepare(`
    SELECT p.*, e.name AS event_name, e.event_date, e.budget_cents, e.currency,
           e.message AS event_message, e.drawn_at
    FROM participants p
    JOIN events e ON e.id = p.event_id
    WHERE p.id = ? AND p.email = ?
  `).get(id, email) || null
}

function userFrom(req) {
  const token = cookies(req).session
  if (!token) return null
  const account = accountFrom(req)
  if (account?.active_participant_id) {
    const active = participantById(account.active_participant_id, account.email)
    if (active) {
      active.pin_hash = account.pin_hash
      return active
    }
  }
  return db.prepare(`
    SELECT p.*, e.name AS event_name, e.event_date, e.budget_cents, e.currency,
           e.message AS event_message, e.drawn_at
    FROM participants p
    JOIN events e ON e.id = p.event_id
    WHERE p.session_token = ?
  `).get(token) || null
}

function accountEvents(email) {
  return db.prepare(`
    SELECT p.id, p.is_organizer, p.confirmed_at, e.name AS event_name, e.event_date, e.drawn_at
    FROM participants p
    JOIN events e ON e.id = p.event_id
    WHERE p.email = ?
    ORDER BY e.created_at DESC
  `).all(email).map((row) => ({
    participantId: row.id,
    eventName: row.event_name,
    eventDate: row.event_date,
    organizer: Boolean(row.is_organizer),
    drawn: Boolean(row.drawn_at),
    confirmed: Boolean(row.confirmed_at),
  }))
}

function accountPayload(account) {
  return {
    name: account.name,
    email: account.email,
    events: accountEvents(account.email),
  }
}

function startAccount(res, account) {
  const session = crypto.randomBytes(24).toString('hex')
  db.prepare('UPDATE accounts SET session_token = ?, active_participant_id = NULL WHERE id = ?').run(session, account.id)
  setSession(res, session)
  return accountPayload(db.prepare('SELECT * FROM accounts WHERE id = ?').get(account.id))
}

function deleteEvent(eventId) {
  const people = db.prepare('SELECT id FROM participants WHERE event_id = ?').all(eventId)
  tx(() => {
    const options = db.prepare('SELECT id FROM options WHERE event_id = ?').all(eventId)
    for (const option of options) db.prepare('DELETE FROM gifts WHERE option_id = ?').run(option.id)
    db.prepare('DELETE FROM options WHERE event_id = ?').run(eventId)
    db.prepare('DELETE FROM assignments WHERE event_id = ?').run(eventId)
    db.prepare('DELETE FROM exclusions WHERE event_id = ?').run(eventId)
    db.prepare('DELETE FROM messages WHERE event_id = ?').run(eventId)
    if (people.length) {
      const marks = people.map(() => '?').join(', ')
      db.prepare(`UPDATE accounts SET active_participant_id = NULL WHERE active_participant_id IN (${marks})`).run(...people.map((person) => person.id))
    }
    db.prepare('DELETE FROM participants WHERE event_id = ?').run(eventId)
    db.prepare('DELETE FROM events WHERE id = ?').run(eventId)
  })
}

function todayStamp() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

function purgeExpired() {
  const expired = db.prepare(`
    SELECT id FROM events
    WHERE event_date IS NOT NULL AND event_date != '' AND event_date < ?
  `).all(todayStamp())
  for (const event of expired) deleteEvent(event.id)
}

function personLink(token) {
  const base = String(process.env.APP_URL || 'http://localhost:5173').replace(/\/$/, '')
  return `${base}/#/join/${token}`
}

function leaveExchange(account, participantId) {
  const person = db.prepare(`
    SELECT p.*, e.drawn_at
    FROM participants p
    JOIN events e ON e.id = p.event_id
    WHERE p.id = ? AND p.email = ?
  `).get(participantId, account.email)
  if (!person) bad(404, 'No estás en ese sorteo.')
  if (person.drawn_at) bad(409, 'El sorteo ya se hizo. Ya no te puedes retirar.')
  const others = Number(db.prepare('SELECT COUNT(*) AS n FROM participants WHERE event_id = ? AND id != ?').get(person.event_id, person.id).n)
  if (person.is_organizer && others > 0) {
    bad(409, 'Quien organiza no se retira si hay más gente. El grupo sigue contigo.')
  }
  tx(() => {
    const options = db.prepare('SELECT id FROM options WHERE owner_id = ?').all(person.id)
    for (const option of options) db.prepare('DELETE FROM gifts WHERE option_id = ?').run(option.id)
    db.prepare('DELETE FROM options WHERE owner_id = ?').run(person.id)
    db.prepare('DELETE FROM exclusions WHERE a_id = ? OR b_id = ?').run(person.id, person.id)
    db.prepare('DELETE FROM assignments WHERE giver_id = ? OR receiver_id = ?').run(person.id, person.id)
    db.prepare('DELETE FROM participants WHERE id = ?').run(person.id)
    if (person.is_organizer && others === 0) {
      db.prepare('DELETE FROM messages WHERE event_id = ?').run(person.event_id)
      db.prepare('DELETE FROM events WHERE id = ?').run(person.event_id)
    }
    if (account.active_participant_id === person.id) {
      db.prepare('UPDATE accounts SET active_participant_id = NULL WHERE id = ?').run(account.id)
    }
  })
}

function requireUser(req) {
  const user = userFrom(req)
  if (!user) bad(401, 'Entra de nuevo para continuar.')
  return user
}

function requireOrganizer(req) {
  const user = requireUser(req)
  if (!user.is_organizer) bad(403, 'Solo quien organiza puede hacer eso.')
  return user
}

function assertOpen(user) {
  if (user.drawn_at) bad(409, 'El sorteo ya se hizo. Esa parte quedó cerrada.')
}

function mePayload(row) {
  const group = db.prepare('SELECT name FROM participants WHERE event_id = ? ORDER BY name').all(row.event_id)
  return {
    person: {
      id: row.id,
      name: row.name,
      email: row.email,
      organizer: Boolean(row.is_organizer),
      hasPin: Boolean(row.pin_hash),
    },
    event: {
      id: row.event_id,
      name: row.event_name,
      eventDate: row.event_date,
      budgetCents: row.budget_cents,
      currency: row.currency,
      message: row.event_message || '',
      drawn: Boolean(row.drawn_at),
    },
    group: group.map((item) => ({ name: item.name })),
  }
}

const pinTries = new Map()

function cleanPin(value) {
  const pin = String(value ?? '').trim()
  if (!/^\d{4}$/.test(pin)) bad(400, 'El PIN son 4 números.')
  return pin
}

function hashPin(pin) {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto.scryptSync(pin, salt, 32).toString('hex')
  return `${salt}:${hash}`
}

function pinMatches(pin, stored) {
  const [salt, hash] = String(stored || '').split(':')
  if (!salt || !hash) return false
  const next = crypto.scryptSync(pin, salt, 32)
  const prev = Buffer.from(hash, 'hex')
  if (next.length !== prev.length) return false
  return crypto.timingSafeEqual(next, prev)
}

function storedPin(email) {
  return db.prepare('SELECT pin_hash FROM participants WHERE email = ? AND pin_hash IS NOT NULL LIMIT 1').get(email)?.pin_hash || null
}

function savePin(email, pin) {
  const hash = hashPin(pin)
  const result = db.prepare('UPDATE participants SET pin_hash = ? WHERE email = ? AND pin_hash IS NULL').run(hash, email)
  if (result.changes > 0) return
  const current = storedPin(email)
  if (!current || !pinMatches(pin, current)) bad(409, 'Ese correo ya tiene un PIN. Escríbelo para entrar.')
}

function assertPinWait(email) {
  const hit = pinTries.get(email)
  if (hit?.until > Date.now()) bad(429, 'Demasiados intentos. Espera un momento y prueba otra vez.')
}

function notePinFail(email) {
  const hit = pinTries.get(email) || { fails: 0, until: 0 }
  hit.fails += 1
  if (hit.fails >= 5) {
    hit.until = Date.now() + 10 * 60 * 1000
    hit.fails = 0
  }
  pinTries.set(email, hit)
}

function notePinOk(email) {
  pinTries.delete(email)
}

function peopleByEmail(email) {
  return db.prepare(`
    SELECT p.id, p.confirmed_at, p.is_organizer, e.name AS event_name, e.drawn_at
    FROM participants p
    JOIN events e ON e.id = p.event_id
    WHERE p.email = ?
    ORDER BY e.created_at DESC
  `).all(email)
}

function openSession(res, personId) {
  const person = reload(personId)
  if (!person) bad(404, 'No encontré ese lugar.')
  if (person.drawn_at && !person.confirmed_at) {
    bad(409, 'El sorteo ya pasó y esta invitación se quedó afuera.')
  }
  const session = crypto.randomBytes(24).toString('hex')
  const now = new Date().toISOString()
  const firstConfirm = !person.confirmed_at
  db.prepare('UPDATE participants SET session_token = ?, confirmed_at = COALESCE(confirmed_at, ?) WHERE id = ?')
    .run(session, now, person.id)
  setSession(res, session)
  return { row: reload(person.id), firstConfirm }
}

function reload(id) {
  return db.prepare(`
    SELECT p.*, e.name AS event_name, e.event_date, e.budget_cents, e.currency,
           e.message AS event_message, e.drawn_at
    FROM participants p
    JOIN events e ON e.id = p.event_id
    WHERE p.id = ?
  `).get(id)
}

function optionsFor(ownerId) {
  const options = db.prepare('SELECT * FROM options WHERE owner_id = ? ORDER BY position').all(ownerId)
  const gifts = db.prepare(`
    SELECT g.* FROM gifts g
    JOIN options o ON o.id = g.option_id
    WHERE o.owner_id = ?
    ORDER BY g.position
  `).all(ownerId)
  const byId = new Map(options.map((option) => [option.id, {
    id: option.id,
    title: option.title,
    note: option.note || '',
    position: option.position,
    gifts: [],
  }]))
  for (const gift of gifts) {
    const option = byId.get(gift.option_id)
    if (!option) continue
    option.gifts.push({
      id: gift.id,
      name: gift.name,
      priceCents: gift.price_cents,
      imageUrl: gift.image_url,
      productUrl: gift.product_url,
      note: gift.note || '',
      limited: Boolean(gift.limited),
      position: gift.position,
    })
  }
  return [...byId.values()]
}

function wishlistPayload(eventId, ownerId) {
  const event = db.prepare('SELECT budget_cents, currency FROM events WHERE id = ?').get(eventId)
  return { budgetCents: event.budget_cents, currency: event.currency, options: optionsFor(ownerId) }
}

function renumberOptions(ownerId) {
  const rows = db.prepare('SELECT id, title FROM options WHERE owner_id = ? ORDER BY position, title').all(ownerId)
  rows.forEach((row, index) => {
    const title = /^Opción \d+$/.test(row.title) ? `Opción ${index + 1}` : row.title
    db.prepare('UPDATE options SET position = ?, title = ? WHERE id = ?').run(index + 1, title, row.id)
  })
}

function eventBudgetFields(body) {
  const currency = String(body.currency || 'PEN').toUpperCase()
  if (!CURRENCIES.includes(currency)) bad(400, 'Elige una moneda de la lista.')
  const budgetCents = parseMoneyToCents(body.budget)
  if (budgetCents == null || budgetCents <= 0) bad(400, 'Escribe un presupuesto mayor que cero.')
  return { currency, budgetCents }
}

function personByToken(token) {
  return db.prepare(`
    SELECT p.*, e.name AS event_name, e.event_date, e.budget_cents, e.currency,
           e.message AS event_message, e.drawn_at
    FROM participants p
    JOIN events e ON e.id = p.event_id
    WHERE p.invite_token = ?
  `).get(token) || null
}

function parsePeople(text) {
  const lines = String(text || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 50)
  return lines.map((line) => {
    const parts = line.split(/[,\t;]/).map((part) => part.trim()).filter(Boolean)
    const emailIndex = parts.findIndex((part) => part.includes('@'))
    if (emailIndex === -1) return { line, error: 'Falta el correo.' }
    const email = normEmail(parts[emailIndex])
    const explicit = parts.filter((_, index) => index !== emailIndex).join(' ')
    const guessed = email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\p{L}/gu, (letter) => letter.toUpperCase())
    return { line, name: cleanName(explicit || guessed), email }
  })
}

function addPerson(eventId, name, email, organizerRow) {
  if (!name) bad(400, 'Escribe el nombre.')
  if (!validEmail(email)) bad(400, 'Escribe un correo válido.')
  const existing = db.prepare('SELECT id FROM participants WHERE event_id = ? AND email = ?').get(eventId, email)
  if (existing) bad(409, 'Esa persona ya está en el grupo.')
  const id = crypto.randomUUID()
  const token = crypto.randomBytes(24).toString('hex')
  db.prepare(`
    INSERT INTO participants (id, event_id, name, email, is_organizer, confirmed_at, invite_token, session_token, created_at)
    VALUES (?, ?, ?, ?, 0, NULL, ?, NULL, ?)
  `).run(id, eventId, name, email, token, new Date().toISOString())
  const row = personByToken(token)
  return { row, organizerName: organizerRow.name }
}

async function handle(req, res) {
  rememberUrl(req)
  purgeExpired()
  const url = new URL(req.url || '/', 'http://127.0.0.1')
  const path = url.pathname
  let match

  if (req.method === 'GET' && path === '/api/health') {
    return json(res, 200, { ok: true })
  }

  if (req.method === 'GET' && path === '/api/me') {
    const account = accountFrom(req)
    const user = userFrom(req)
    return json(res, 200, {
      me: user ? mePayload(user) : null,
      account: account ? accountPayload(account) : null,
    })
  }

  if (req.method === 'POST' && path === '/api/logout') {
    const token = cookies(req).session
    if (token) {
      db.prepare('UPDATE accounts SET session_token = NULL, active_participant_id = NULL WHERE session_token = ?').run(token)
      db.prepare('UPDATE participants SET session_token = NULL WHERE session_token = ?').run(token)
    }
    clearSession(res)
    return json(res, 200, { ok: true })
  }

  if (req.method === 'POST' && path === '/api/events') {
    const account = accountFrom(req)
    const body = await readBody(req)
    const name = cleanName(body.name)
    const organizerName = cleanName(body.organizerName) || account?.name || ''
    const email = account ? account.email : normEmail(body.organizerEmail)
    const message = cleanText(body.message, 280)
    const eventDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body.eventDate || '')) ? String(body.eventDate) : null
    if (!name) bad(400, 'Ponle un nombre al intercambio.')
    if (!organizerName) bad(400, 'Escribe tu nombre.')
    if (!validEmail(email)) bad(400, 'Escribe tu correo.')
    if (!eventDate) bad(400, 'Elige el día del sorteo. Al día siguiente se borra solo.')
    const { currency, budgetCents } = eventBudgetFields(body)
    const eventId = crypto.randomUUID()
    const personId = crypto.randomUUID()
    const invite = crypto.randomBytes(24).toString('hex')
    const session = account ? null : crypto.randomBytes(24).toString('hex')
    const now = new Date().toISOString()
    tx(() => {
      db.prepare(`
        INSERT INTO events (id, name, event_date, budget_cents, currency, message, drawn_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, NULL, ?)
      `).run(eventId, name, eventDate, budgetCents, currency, message, now)
      db.prepare(`
        INSERT INTO participants (id, event_id, name, email, is_organizer, confirmed_at, invite_token, session_token, created_at)
        VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)
      `).run(personId, eventId, organizerName, email, now, invite, session, now)
      if (account) db.prepare('UPDATE accounts SET active_participant_id = ? WHERE id = ?').run(personId, account.id)
    })
    if (!account) setSession(res, session)
    const freshAccount = account ? db.prepare('SELECT * FROM accounts WHERE id = ?').get(account.id) : null
    return json(res, 201, {
      me: mePayload(reload(personId)),
      account: freshAccount ? accountPayload(freshAccount) : null,
    })
  }

  if (req.method === 'PATCH' && path === '/api/event') {
    const user = requireOrganizer(req)
    assertOpen(user)
    const body = await readBody(req)
    const name = cleanName(body.name)
    if (!name) bad(400, 'Ponle un nombre al intercambio.')
    const message = cleanText(body.message, 280)
    const eventDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body.eventDate || '')) ? String(body.eventDate) : null
    if (!eventDate) bad(400, 'Elige el día del sorteo. Al día siguiente se borra solo.')
    const { currency, budgetCents } = eventBudgetFields(body)
    db.prepare('UPDATE events SET name = ?, event_date = ?, budget_cents = ?, currency = ?, message = ? WHERE id = ?')
      .run(name, eventDate, budgetCents, currency, message, user.event_id)
    return json(res, 200, { me: mePayload(reload(user.id)) })
  }

  if (req.method === 'PATCH' && path === '/api/me') {
    const user = requireUser(req)
    const body = await readBody(req)
    const name = cleanName(body.name)
    if (!name) bad(400, 'Escribe tu nombre.')
    db.prepare('UPDATE participants SET name = ? WHERE id = ?').run(name, user.id)
    return json(res, 200, { me: mePayload(reload(user.id)) })
  }

  if (req.method === 'POST' && path === '/api/people') {
    const user = requireOrganizer(req)
    assertOpen(user)
    const body = await readBody(req)
    const { row } = addPerson(user.event_id, cleanName(body.name), normEmail(body.email), user)
    return json(res, 201, {
      person: { id: row.id, name: row.name, email: row.email },
      link: personLink(row.invite_token),
    })
  }

  if (req.method === 'POST' && path === '/api/people/bulk') {
    const user = requireOrganizer(req)
    assertOpen(user)
    const body = await readBody(req)
    const parsed = parsePeople(body.text)
    if (!parsed.length) bad(400, 'Pega al menos una persona.')
    const added = []
    const skipped = []
    for (const item of parsed) {
      if (item.error || !item.name) {
        skipped.push({ line: item.line, reason: item.error || 'Falta el nombre.' })
        continue
      }
      if (!validEmail(item.email)) {
        skipped.push({ line: item.line, reason: 'Correo no válido.' })
        continue
      }
      const existing = db.prepare('SELECT id FROM participants WHERE event_id = ? AND email = ?').get(user.event_id, item.email)
      if (existing) {
        skipped.push({ line: item.line, reason: 'Ya está en el grupo.' })
        continue
      }
      const { row } = addPerson(user.event_id, item.name, item.email, user)
      added.push({ name: row.name, email: row.email, link: personLink(row.invite_token) })
    }
    return json(res, 200, { added, skipped })
  }

  if ((match = path.match(/^\/api\/people\/([^/]+)$/)) && req.method === 'DELETE') {
    const user = requireOrganizer(req)
    assertOpen(user)
    const person = db.prepare('SELECT * FROM participants WHERE id = ? AND event_id = ?').get(match[1], user.event_id)
    if (!person) bad(404, 'No encontré a esa persona.')
    if (person.is_organizer) bad(400, 'No puedes quitarte del grupo.')
    tx(() => {
      const options = db.prepare('SELECT id FROM options WHERE owner_id = ?').all(person.id)
      for (const option of options) db.prepare('DELETE FROM gifts WHERE option_id = ?').run(option.id)
      db.prepare('DELETE FROM options WHERE owner_id = ?').run(person.id)
      db.prepare('DELETE FROM exclusions WHERE event_id = ? AND (a_id = ? OR b_id = ?)').run(user.event_id, person.id, person.id)
      db.prepare('DELETE FROM participants WHERE id = ?').run(person.id)
    })
    return json(res, 200, { ok: true })
  }

  if (req.method === 'POST' && path === '/api/exclusions') {
    const user = requireOrganizer(req)
    assertOpen(user)
    const body = await readBody(req)
    const aId = String(body.aId || '')
    const bId = String(body.bId || '')
    if (!aId || !bId || aId === bId) bad(400, 'Elige dos personas distintas.')
    const count = db.prepare('SELECT COUNT(*) AS n FROM participants WHERE event_id = ? AND id IN (?, ?)').get(user.event_id, aId, bId)
    if (Number(count.n) !== 2) bad(400, 'Esas personas tienen que estar en el grupo.')
    const exists = db.prepare(`
      SELECT id FROM exclusions
      WHERE event_id = ? AND ((a_id = ? AND b_id = ?) OR (a_id = ? AND b_id = ?))
    `).get(user.event_id, aId, bId, bId, aId)
    if (exists) bad(409, 'Esa pareja ya está.')
    db.prepare('INSERT INTO exclusions (id, event_id, a_id, b_id) VALUES (?, ?, ?, ?)').run(crypto.randomUUID(), user.event_id, aId, bId)
    return json(res, 201, { ok: true })
  }

  if ((match = path.match(/^\/api\/exclusions\/([^/]+)$/)) && req.method === 'DELETE') {
    const user = requireOrganizer(req)
    assertOpen(user)
    db.prepare('DELETE FROM exclusions WHERE id = ? AND event_id = ?').run(match[1], user.event_id)
    return json(res, 200, { ok: true })
  }

  if (req.method === 'GET' && path === '/api/dashboard') {
    const user = requireOrganizer(req)
    const people = db.prepare('SELECT * FROM participants WHERE event_id = ? ORDER BY is_organizer DESC, name').all(user.event_id)
    const readyRows = db.prepare(`
      SELECT o.owner_id AS owner_id, COUNT(g.id) AS n
      FROM options o
      JOIN gifts g ON g.option_id = o.id
      WHERE o.event_id = ?
      GROUP BY o.owner_id
    `).all(user.event_id)
    const ready = new Set(readyRows.filter((row) => Number(row.n) > 0).map((row) => row.owner_id))
    const exclusions = db.prepare('SELECT * FROM exclusions WHERE event_id = ?').all(user.event_id)
    const names = new Map(people.map((person) => [person.id, person.name]))
    return json(res, 200, {
      people: people.map((person) => ({
        id: person.id,
        name: person.name,
        email: person.email,
        organizer: Boolean(person.is_organizer),
        confirmed: Boolean(person.confirmed_at),
        ready: ready.has(person.id),
      })),
      exclusions: exclusions.map((item) => ({
        id: item.id,
        aId: item.a_id,
        bId: item.b_id,
        aName: names.get(item.a_id) || 'Alguien',
        bName: names.get(item.b_id) || 'Alguien',
      })),
    })
  }

  if (req.method === 'POST' && path === '/api/event/delete') {
    const user = requireOrganizer(req)
    deleteEvent(user.event_id)
    return json(res, 200, { ok: true })
  }

  if (req.method === 'POST' && path === '/api/draw') {
    const user = requireOrganizer(req)
    assertOpen(user)
    const people = db.prepare('SELECT * FROM participants WHERE event_id = ?').all(user.event_id)
    const pending = people.filter((person) => !person.confirmed_at)
    if (pending.length) {
      bad(409, `Falta que confirmen: ${pending.map((person) => person.name).join(', ')}.`)
    }
    if (people.length < 2) bad(409, 'Se necesitan al menos 2 personas.')
    const blocked = db.prepare('SELECT a_id, b_id FROM exclusions WHERE event_id = ?').all(user.event_id)
      .map((row) => [row.a_id, row.b_id])
    const result = draw(people.map((person) => person.id), blocked)
    if (result.error) bad(409, result.error)
    tx(() => {
      const insert = db.prepare('INSERT INTO assignments (event_id, giver_id, receiver_id) VALUES (?, ?, ?)')
      for (const pair of result.pairs) insert.run(user.event_id, pair.giverId, pair.receiverId)
      db.prepare('UPDATE events SET drawn_at = ? WHERE id = ?').run(new Date().toISOString(), user.event_id)
    })
    return json(res, 200, { drawn: true })
  }

  if ((match = path.match(/^\/api\/join\/([a-f0-9]+)$/i)) && req.method === 'GET') {
    const person = personByToken(match[1])
    if (!person) bad(404, 'Este enlace no funciona. Pide otro a quien organiza.')
    return json(res, 200, {
      name: person.name,
      email: person.email,
      confirmed: Boolean(person.confirmed_at),
      eventName: person.event_name,
      eventDate: person.event_date,
      budgetCents: person.budget_cents,
      currency: person.currency,
      message: person.event_message || '',
      drawn: Boolean(person.drawn_at),
      closed: Boolean(person.drawn_at && !person.confirmed_at),
    })
  }

  if ((match = path.match(/^\/api\/join\/([a-f0-9]+)$/i)) && req.method === 'POST') {
    const person = personByToken(match[1])
    if (!person) bad(404, 'Este enlace no funciona. Pide otro a quien organiza.')
    if (person.drawn_at && !person.confirmed_at) {
      bad(409, 'El sorteo ya se hizo y esta invitación quedó fuera.')
    }
    const body = await readBody(req)
    const name = cleanName(body.name) || person.name
    const now = new Date().toISOString()
    const account = accountFrom(req)
    if (account) {
      if (account.email !== person.email) bad(403, 'Esta invitación es de otro correo. Sal e inicia sesión con el de la invitación.')
      db.prepare('UPDATE participants SET name = ?, confirmed_at = COALESCE(confirmed_at, ?) WHERE id = ?').run(name, now, person.id)
      db.prepare('UPDATE accounts SET active_participant_id = ? WHERE id = ?').run(person.id, account.id)
    } else {
      const session = crypto.randomBytes(24).toString('hex')
      db.prepare('UPDATE participants SET name = ?, session_token = ?, confirmed_at = COALESCE(confirmed_at, ?) WHERE id = ?')
        .run(name, session, now, person.id)
      setSession(res, session)
    }
    const freshAccount = account ? db.prepare('SELECT * FROM accounts WHERE id = ?').get(account.id) : null
    return json(res, 200, {
      me: mePayload(reload(person.id)),
      account: freshAccount ? accountPayload(freshAccount) : null,
    })
  }

  if (req.method === 'POST' && path === '/api/auth/register') {
    const body = await readBody(req)
    const email = normEmail(body.email)
    const name = cleanName(body.name)
    if (!name) bad(400, 'Escribe tu nombre.')
    if (!validEmail(email)) bad(400, 'Escribe un correo válido.')
    if (db.prepare('SELECT id FROM accounts WHERE email = ?').get(email)) {
      bad(409, 'Ese correo ya tiene cuenta. Inicia sesión.')
    }
    const pin = cleanPin(body.pin)
    const id = crypto.randomUUID()
    db.prepare(`
      INSERT INTO accounts (id, email, name, pin_hash, session_token, active_participant_id, created_at)
      VALUES (?, ?, ?, ?, NULL, NULL, ?)
    `).run(id, email, name, hashPin(pin), new Date().toISOString())
    const account = startAccount(res, { id })
    return json(res, 201, { account })
  }

  if (req.method === 'POST' && path === '/api/auth/enter') {
    const body = await readBody(req)
    const email = normEmail(body.email)
    if (!validEmail(email)) bad(400, 'Escribe tu correo.')
    const account = db.prepare('SELECT * FROM accounts WHERE email = ?').get(email)
    if (!account) {
      if (peopleByEmail(email).length) bad(404, 'Ese correo está en un sorteo. Regístrate con él para verlo.')
      bad(404, 'No hay una cuenta con ese correo. Regístrate.')
    }
    assertPinWait(email)
    const pin = cleanPin(body.pin)
    if (!pinMatches(pin, account.pin_hash)) {
      notePinFail(email)
      bad(401, 'Ese PIN no es el tuyo.')
    }
    notePinOk(email)
    return json(res, 200, { account: startAccount(res, account) })
  }

  if (req.method === 'POST' && path === '/api/account/open') {
    const account = accountFrom(req)
    if (!account) bad(401, 'Inicia sesión para continuar.')
    const body = await readBody(req)
    const person = participantById(body.participantId, account.email)
    if (!person) bad(404, 'Ese sorteo no es de tu correo.')
    if (person.drawn_at && !person.confirmed_at) bad(409, 'El sorteo ya pasó y esta invitación se quedó afuera.')
    const now = new Date().toISOString()
    db.prepare('UPDATE participants SET confirmed_at = COALESCE(confirmed_at, ?) WHERE id = ?').run(now, person.id)
    db.prepare('UPDATE accounts SET active_participant_id = ? WHERE id = ?').run(person.id, account.id)
    const fresh = db.prepare('SELECT * FROM accounts WHERE id = ?').get(account.id)
    return json(res, 200, { me: mePayload(reload(person.id)), account: accountPayload(fresh) })
  }

  if (req.method === 'POST' && path === '/api/account/close') {
    const account = accountFrom(req)
    if (!account) bad(401, 'Inicia sesión para continuar.')
    db.prepare('UPDATE accounts SET active_participant_id = NULL WHERE id = ?').run(account.id)
    const fresh = db.prepare('SELECT * FROM accounts WHERE id = ?').get(account.id)
    return json(res, 200, { account: accountPayload(fresh) })
  }

  if (req.method === 'POST' && path === '/api/account/leave') {
    const account = accountFrom(req)
    if (!account) bad(401, 'Inicia sesión para continuar.')
    const body = await readBody(req)
    leaveExchange(account, body.participantId)
    const fresh = db.prepare('SELECT * FROM accounts WHERE id = ?').get(account.id)
    return json(res, 200, { account: accountPayload(fresh) })
  }

  if (req.method === 'GET' && path === '/api/wishlist') {
    const user = requireUser(req)
    return json(res, 200, wishlistPayload(user.event_id, user.id))
  }

  if (req.method === 'POST' && path === '/api/options') {
    const user = requireUser(req)
    const count = Number(db.prepare('SELECT COUNT(*) AS n FROM options WHERE owner_id = ?').get(user.id).n)
    if (count >= 8) bad(400, 'Ocho opciones es el máximo.')
    const position = Number(db.prepare('SELECT COALESCE(MAX(position), 0) AS n FROM options WHERE owner_id = ?').get(user.id).n) + 1
    db.prepare('INSERT INTO options (id, event_id, owner_id, position, title, note) VALUES (?, ?, ?, ?, ?, ?)')
      .run(crypto.randomUUID(), user.event_id, user.id, position, `Opción ${position}`, '')
    return json(res, 201, wishlistPayload(user.event_id, user.id))
  }

  if ((match = path.match(/^\/api\/options\/([^/]+)$/)) && req.method === 'PATCH') {
    const user = requireUser(req)
    const option = db.prepare('SELECT * FROM options WHERE id = ? AND owner_id = ? AND event_id = ?').get(match[1], user.id, user.event_id)
    if (!option) bad(404, 'No encontré esa opción.')
    const body = await readBody(req)
    const title = cleanText(body.title, 60) || option.title
    const note = body.note == null ? option.note : cleanText(body.note, 240)
    db.prepare('UPDATE options SET title = ?, note = ? WHERE id = ?').run(title, note, option.id)
    return json(res, 200, wishlistPayload(user.event_id, user.id))
  }

  if ((match = path.match(/^\/api\/options\/([^/]+)$/)) && req.method === 'DELETE') {
    const user = requireUser(req)
    const option = db.prepare('SELECT * FROM options WHERE id = ? AND owner_id = ?').get(match[1], user.id)
    if (!option) bad(404, 'No encontré esa opción.')
    tx(() => {
      db.prepare('DELETE FROM gifts WHERE option_id = ?').run(option.id)
      db.prepare('DELETE FROM options WHERE id = ?').run(option.id)
      renumberOptions(user.id)
    })
    return json(res, 200, wishlistPayload(user.event_id, user.id))
  }

  if ((match = path.match(/^\/api\/options\/([^/]+)\/gifts$/)) && req.method === 'POST') {
    const user = requireUser(req)
    const option = db.prepare('SELECT * FROM options WHERE id = ? AND owner_id = ? AND event_id = ?').get(match[1], user.id, user.event_id)
    if (!option) bad(404, 'No encontré esa opción.')
    const count = Number(db.prepare('SELECT COUNT(*) AS n FROM gifts WHERE option_id = ?').get(option.id).n)
    if (count >= 15) bad(400, 'Quince regalos por opción es el máximo.')
    const body = await readBody(req)
    const name = cleanText(body.name, 160)
    if (!name) bad(400, 'Escribe el nombre del regalo.')
    const priceCents = parseMoneyToCents(body.price)
    if (priceCents == null) bad(400, 'Escribe el precio para poder sumarlo.')
    const note = cleanText(body.note, 240)
    const imageUrl = cleanHttpUrl(body.imageUrl)
    const productUrl = cleanHttpUrl(body.productUrl)
    const limited = body.limited ? 1 : 0
    const position = Number(db.prepare('SELECT COALESCE(MAX(position), 0) AS n FROM gifts WHERE option_id = ?').get(option.id).n) + 1
    db.prepare(`
      INSERT INTO gifts (id, option_id, position, name, price_cents, image_url, product_url, note, limited)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(crypto.randomUUID(), option.id, position, name, priceCents, imageUrl, productUrl, note, limited)
    return json(res, 201, wishlistPayload(user.event_id, user.id))
  }

  if ((match = path.match(/^\/api\/gifts\/([^/]+)$/)) && req.method === 'PATCH') {
    const user = requireUser(req)
    const gift = db.prepare(`
      SELECT g.* FROM gifts g
      JOIN options o ON o.id = g.option_id
      WHERE g.id = ? AND o.owner_id = ? AND o.event_id = ?
    `).get(match[1], user.id, user.event_id)
    if (!gift) bad(404, 'No encontré ese regalo.')
    const body = await readBody(req)
    const name = cleanText(body.name, 160)
    if (!name) bad(400, 'Escribe el nombre del regalo.')
    const priceCents = parseMoneyToCents(body.price)
    if (priceCents == null) bad(400, 'Escribe el precio para poder sumarlo.')
    const limited = body.limited == null ? gift.limited : body.limited ? 1 : 0
    db.prepare('UPDATE gifts SET name = ?, price_cents = ?, note = ?, image_url = ?, product_url = ?, limited = ? WHERE id = ?')
      .run(name, priceCents, cleanText(body.note, 240), cleanHttpUrl(body.imageUrl), cleanHttpUrl(body.productUrl), limited, gift.id)
    return json(res, 200, wishlistPayload(user.event_id, user.id))
  }

  if ((match = path.match(/^\/api\/gifts\/([^/]+)$/)) && req.method === 'DELETE') {
    const user = requireUser(req)
    const gift = db.prepare(`
      SELECT g.* FROM gifts g
      JOIN options o ON o.id = g.option_id
      WHERE g.id = ? AND o.owner_id = ?
    `).get(match[1], user.id)
    if (!gift) bad(404, 'No encontré ese regalo.')
    db.prepare('DELETE FROM gifts WHERE id = ?').run(gift.id)
    return json(res, 200, wishlistPayload(user.event_id, user.id))
  }

  if (req.method === 'POST' && path === '/api/preview') {
    requireUser(req)
    const body = await readBody(req)
    try {
      const product = await previewUrl(body.url)
      return json(res, 200, product)
    } catch (error) {
      return json(res, error.status || 422, {
        ok: false,
        error: error.status ? error.message : 'No pude leer ese enlace. Escribe el nombre y el precio; el enlace se guarda.',
        productUrl: String(body.url || ''),
      })
    }
  }

  if (req.method === 'GET' && path === '/api/match') {
    const user = requireUser(req)
    const event = db.prepare('SELECT * FROM events WHERE id = ?').get(user.event_id)
    if (!event.drawn_at) {
      return json(res, 200, { drawn: false, budgetCents: event.budget_cents, currency: event.currency })
    }
    const assignment = db.prepare('SELECT receiver_id FROM assignments WHERE event_id = ? AND giver_id = ?').get(user.event_id, user.id)
    if (!assignment) {
      return json(res, 200, { drawn: true, missing: true, budgetCents: event.budget_cents, currency: event.currency })
    }
    const receiver = db.prepare('SELECT name FROM participants WHERE id = ?').get(assignment.receiver_id)
    return json(res, 200, {
      drawn: true,
      missing: false,
      budgetCents: event.budget_cents,
      currency: event.currency,
      receiver: { name: receiver.name },
      options: optionsFor(assignment.receiver_id),
    })
  }

  if (path.startsWith('/api/')) bad(404, 'No encontré eso.')

  serveApp(req, res)
}

const server = http.createServer(async (req, res) => {
  try {
    await handle(req, res)
  } catch (error) {
    if (res.headersSent) return
    const status = error.status || 500
    if (!error.status) console.error(error)
    json(res, status, { error: error.status ? error.message : 'Algo salió mal. Inténtalo de nuevo.' })
  }
})

server.listen(Number(process.env.PORT), '0.0.0.0', () => {
  console.log(`listo en el puerto ${process.env.PORT}`)
})

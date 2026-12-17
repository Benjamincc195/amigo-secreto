import assert from 'node:assert/strict'
import { db } from '../server/db.mjs'

function eraseTests() {
  const events = db.prepare("SELECT id FROM events WHERE name = 'Prueba de privacidad'").all()
  if (!events.length) return
  db.exec('BEGIN')
  try {
    for (const event of events) {
      const options = db.prepare('SELECT id FROM options WHERE event_id = ?').all(event.id)
      for (const option of options) db.prepare('DELETE FROM gifts WHERE option_id = ?').run(option.id)
      db.prepare('DELETE FROM options WHERE event_id = ?').run(event.id)
      db.prepare('DELETE FROM assignments WHERE event_id = ?').run(event.id)
      db.prepare('DELETE FROM exclusions WHERE event_id = ?').run(event.id)
      db.prepare('DELETE FROM messages WHERE event_id = ?').run(event.id)
      db.prepare('DELETE FROM participants WHERE event_id = ?').run(event.id)
      db.prepare('DELETE FROM events WHERE id = ?').run(event.id)
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

eraseTests()

const base = 'http://127.0.0.1:8787'

async function call(path, { method = 'GET', body, token } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { cookie: `session=${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const cookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : []
  const sessionCookie = cookies.find((item) => item.startsWith('session='))
  const data = await response.json().catch(() => ({}))
  return {
    status: response.status,
    data,
    token: sessionCookie ? decodeURIComponent(sessionCookie.split(';')[0].slice('session='.length)) : token,
  }
}

function tokenFromLink(link) {
  const match = String(link || '').match(/join\/([a-f0-9]+)/i)
  assert.ok(match, 'falta el enlace')
  return match[1]
}

const created = await call('/api/events', {
  method: 'POST',
  body: {
    name: 'Prueba de privacidad',
    budget: '250',
    currency: 'USD',
    eventDate: '2099-12-24',
    organizerName: 'Ben',
    organizerEmail: 'ben-prueba@example.com',
  },
})
assert.equal(created.status, 201, JSON.stringify(created.data))
const organizer = created.token
const eventId = created.data.me.event.id

const ana = await call('/api/people', { method: 'POST', token: organizer, body: { name: 'Ana', email: 'ana-prueba@example.com' } })
const luis = await call('/api/people', { method: 'POST', token: organizer, body: { name: 'Luis', email: 'luis-prueba@example.com' } })
assert.equal(ana.status, 201)
assert.equal(luis.status, 201)

const anaSession = await call(`/api/join/${tokenFromLink(ana.data.link)}`, { method: 'POST', body: { name: 'Ana' } })
const luisSession = await call(`/api/join/${tokenFromLink(luis.data.link)}`, { method: 'POST', body: { name: 'Luis' } })
assert.equal(anaSession.data.me.person.name, 'Ana')
assert.equal(luisSession.data.me.person.name, 'Luis')

const anaList = await call('/api/options', { method: 'POST', token: anaSession.token })
const optionId = anaList.data.options[0].id
await call(`/api/options/${optionId}/gifts`, {
  method: 'POST',
  token: anaSession.token,
  body: { name: 'Libro de Ana', price: '40', productUrl: 'https://example.com/libro' },
})
await call(`/api/options/${optionId}/gifts`, {
  method: 'POST',
  token: anaSession.token,
  body: { name: 'Taza de Ana', price: '20' },
})
const second = await call('/api/options', { method: 'POST', token: anaSession.token })
const optionTwo = second.data.options[1].id
const over = await call(`/api/options/${optionTwo}/gifts`, {
  method: 'POST',
  token: anaSession.token,
  body: { name: 'Reloj de Ana', price: '260' },
})
assert.equal(over.status, 201)
const sums = over.data.options.map((option) => option.gifts.reduce((total, gift) => total + gift.priceCents, 0))
assert.deepEqual(sums, [6000, 26000])

const luisList = await call('/api/options', { method: 'POST', token: luisSession.token })
const luisGift = await call(`/api/options/${luisList.data.options[0].id}/gifts`, {
  method: 'POST',
  token: luisSession.token,
  body: { name: 'Secreto de Luis', price: '80' },
})
const luisGiftId = luisGift.data.options[0].gifts[0].id

const dash = await call('/api/dashboard', { token: organizer })
assert.equal(dash.status, 200)
assert.equal(JSON.stringify(dash.data).includes('Secreto de Luis'), false)
assert.equal(JSON.stringify(dash.data).includes('Libro de Ana'), false)
assert.equal(dash.data.people.find((person) => person.name === 'Ben').ready, false)
assert.equal(dash.data.people.filter((person) => person.name !== 'Ben').every((person) => person.ready), true)

const blocked = await call('/api/dashboard', { token: anaSession.token })
assert.equal(blocked.status, 403)

const before = await call('/api/match', { token: anaSession.token })
assert.equal(before.data.drawn, false)

const outsider = await call(`/api/gifts/${luisGiftId}`, { method: 'DELETE', token: anaSession.token })
assert.equal(outsider.status, 404)

const preview = await call('/api/preview', { method: 'POST', body: { url: 'https://example.com' } })
assert.equal(preview.status, 401)

const drawn = await call('/api/draw', { method: 'POST', token: organizer })
assert.equal(drawn.status, 200, JSON.stringify(drawn.data))

const anaMatch = await call('/api/match', { token: anaSession.token })
const luisMatch = await call('/api/match', { token: luisSession.token })
const benMatch = await call('/api/match', { token: organizer })
for (const match of [anaMatch, luisMatch, benMatch]) {
  assert.equal(match.data.drawn, true)
  assert.equal(match.data.missing, false)
  assert.ok(match.data.receiver?.name)
}
const receivers = [anaMatch.data.receiver.name, luisMatch.data.receiver.name, benMatch.data.receiver.name]
assert.equal(new Set(receivers).size, 3)
assert.equal(receivers.includes('Ana') && receivers.includes('Luis') && receivers.includes('Ben'), true)

const anaNames = JSON.stringify(anaMatch.data.options)
const anaOwn = await call('/api/wishlist', { token: anaSession.token })
assert.equal(JSON.stringify(anaOwn.data).includes('Secreto de Luis'), false)
if (anaMatch.data.receiver.name !== 'Luis') assert.equal(anaNames.includes('Secreto de Luis'), false)
if (anaMatch.data.receiver.name === 'Luis') assert.equal(anaNames.includes('Secreto de Luis'), true)
assert.equal(JSON.stringify(benMatch.data).includes('Secreto de Luis') && benMatch.data.receiver.name !== 'Luis', false)

const again = await call('/api/draw', { method: 'POST', token: organizer })
assert.equal(again.status, 409)

eraseTests()
console.log('flow ok')

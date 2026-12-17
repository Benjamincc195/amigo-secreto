import assert from 'node:assert/strict'
import { draw } from '../server/draw.mjs'
import { parseMoneyToCents } from '../server/money.mjs'
import { extractProduct } from '../server/preview.mjs'

assert.equal(parseMoneyToCents('250'), 25000)
assert.equal(parseMoneyToCents('250,50'), 25050)
assert.equal(parseMoneyToCents('250.50'), 25050)
assert.equal(parseMoneyToCents('1,250.00'), 125000)
assert.equal(parseMoneyToCents('1.250,00'), 125000)
assert.equal(parseMoneyToCents('19.99'), 1999)
assert.equal(parseMoneyToCents('$1,299.00'), 129900)
assert.equal(parseMoneyToCents('250.000'), 25000000)
assert.equal(parseMoneyToCents(''), null)

const ids = ['a', 'b', 'c', 'd']
for (let i = 0; i < 30; i++) {
  const result = draw(ids, [['a', 'b']])
  assert.equal(result.error, undefined)
  const map = new Map(result.pairs.map((pair) => [pair.giverId, pair.receiverId]))
  assert.equal(map.size, 4)
  assert.equal(new Set(map.values()).size, 4)
  for (const id of ids) assert.notEqual(map.get(id), id)
  assert.notEqual(map.get('a'), 'b')
  assert.notEqual(map.get('b'), 'a')
}
assert.ok(draw(['a', 'b'], [['a', 'b']]).error)
const swapped = draw(['a', 'b'], [])
assert.deepEqual(
  swapped.pairs.map((pair) => pair.receiverId).sort(),
  ['a', 'b'],
)

const html = `<!doctype html><title>Ignored</title>
<meta property="og:title" content="Aud&iacute;fonos Nube">
<meta property="og:image" content="/foto.jpg">
<script type="application/ld+json">
{"@context":"https://schema.org","@type":"Product","name":"Audífonos Nube","image":["https://tienda.example/a.jpg"],"offers":{"@type":"Offer","price":"189.00","priceCurrency":"USD"}}
</script>`
const product = extractProduct(html, 'https://tienda.example/p/1')
assert.equal(product.name, 'Audífonos Nube')
assert.equal(product.priceCents, 18900)
assert.equal(product.imageUrl, 'https://tienda.example/a.jpg')
assert.equal(product.ok, true)

const onlyMeta = extractProduct('<meta property="og:title" content="Libro"><meta property="product:price:amount" content="32,50">', 'https://libros.example/x')
assert.equal(onlyMeta.name, 'Libro')
assert.equal(onlyMeta.priceCents, 3250)
assert.equal(onlyMeta.warning?.includes('precio') ? 'missing' : 'has-price', 'has-price')

console.log('check ok')

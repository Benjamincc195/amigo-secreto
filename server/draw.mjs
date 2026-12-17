import crypto from 'node:crypto'

function shuffle(list) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function pairKey(a, b) {
  return a < b ? `${a}|${b}` : `${b}|${a}`
}

export function draw(ids, blockedPairs) {
  if (!Array.isArray(ids) || ids.length < 2) {
    return { error: 'Se necesitan al menos 2 personas confirmadas para sortear.' }
  }
  const forbidden = new Set((blockedPairs || []).map(([a, b]) => pairKey(a, b)))
  const blocks = (a, b) => a === b || forbidden.has(pairKey(a, b))

  for (const id of ids) {
    if (!ids.some((other) => !blocks(id, other))) {
      return { error: 'No se puede sortear: alguien quedó sin a quién regalarle por las restricciones.' }
    }
  }

  const order = shuffle(ids)
  const left = new Set(ids)
  const result = new Map()

  function search(index) {
    if (index === order.length) return true
    const giver = order[index]
    for (const receiver of shuffle([...left].filter((candidate) => !blocks(giver, candidate)))) {
      left.delete(receiver)
      result.set(giver, receiver)
      if (search(index + 1)) return true
      result.delete(giver)
      left.add(receiver)
    }
    return false
  }

  if (!search(0)) {
    return { error: 'No hay forma de sortear con esas parejas. Quita alguna restricción e inténtalo de nuevo.' }
  }

  return {
    pairs: [...result.entries()].map(([giverId, receiverId]) => ({ giverId, receiverId })),
  }
}

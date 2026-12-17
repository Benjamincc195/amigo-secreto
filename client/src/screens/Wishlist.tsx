import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api } from '../api'
import { centsToInput, money, parseMoneyToCents, sumGifts } from '../format'
import { useSession } from '../session'
import type { Gift, GiftOption, Preview, Wishlist as WishlistData } from '../types'
import { BudgetMeter, Button, CoverNote, Field, GiftGo, GiftPhoto, Notice, useTitle } from '../ui'

type Draft = {
  name: string
  price: string
  note: string
  imageUrl: string
  productUrl: string
  limited: boolean
}

const emptyDraft = (url = ''): Draft => ({ name: '', price: '', note: '', imageUrl: '', productUrl: url, limited: false })

export function Wishlist() {
  useTitle('Mis regalos · Amigo Secreto')
  const { me, refresh } = useSession()
  const [data, setData] = useState<WishlistData | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [composer, setComposer] = useState<{ optionId: string; mode: 'link' | 'manual'; url: string; draft: Draft; note: string } | null>(null)
  const [reading, setReading] = useState(false)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [edit, setEdit] = useState<{ gift: Gift; name: string; price: string; note: string; limited: boolean } | null>(null)
  const [titles, setTitles] = useState<Record<string, { title: string; note: string }>>({})
  const [myName, setMyName] = useState(me.person.name)
  const [renaming, setRenaming] = useState(false)

  const load = useCallback(async () => {
    setData(await api<WishlistData>('/api/wishlist'))
  }, [])

  useEffect(() => {
    load().catch((err: unknown) => setError(err instanceof Error ? err.message : 'No pude cargar tus regalos.'))
  }, [load])

  async function run(work: () => Promise<void>) {
    setSaving(true)
    setError('')
    try { await work() } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar.')
    } finally {
      setSaving(false)
    }
  }

  async function addOption() {
    await run(async () => {
      const next = await api<WishlistData>('/api/options', { method: 'POST' })
      setData(next)
      const last = next.options[next.options.length - 1]
      if (last) {
        window.setTimeout(() => document.getElementById(`opcion-${last.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
      }
    })
  }

  async function saveOption(option: GiftOption) {
    const local = titles[option.id]
    const title = (local?.title ?? option.title).trim() || option.title
    const note = local?.note ?? option.note
    await run(async () => {
      setData(await api<WishlistData>(`/api/options/${option.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ title, note }),
      }))
      setTitles((current) => {
        const copy = { ...current }
        delete copy[option.id]
        return copy
      })
    })
  }

  async function removeOption(option: GiftOption) {
    await run(async () => {
      setData(await api<WishlistData>(`/api/options/${option.id}`, { method: 'DELETE' }))
      setConfirmId(null)
      if (composer?.optionId === option.id) setComposer(null)
    })
  }

  async function readLink(event: FormEvent) {
    event.preventDefault()
    if (!composer) return
    setReading(true)
    setError('')
    try {
      const result = await api<Preview>('/api/preview', {
        method: 'POST',
        body: JSON.stringify({ url: composer.url }),
      })
      setComposer({
        ...composer,
        draft: {
          name: result.name || '',
          price: result.priceCents != null ? centsToInput(result.priceCents) : '',
          note: '',
          imageUrl: result.imageUrl || '',
          productUrl: result.productUrl || composer.url,
          limited: false,
        },
        note: result.warning || result.error || (result.source ? `Lo leímos de ${result.source}. Míralo antes de sumarlo.` : ''),
      })
    } catch (err) {
      setComposer({
        ...composer,
        draft: emptyDraft(composer.url),
        note: err instanceof Error ? err.message : 'No pude leer ese enlace.',
      })
    } finally {
      setReading(false)
    }
  }

  async function addGift(event: FormEvent) {
    event.preventDefault()
    if (!composer) return
    const draft = composer.draft
    await run(async () => {
      const next = await api<WishlistData>(`/api/options/${composer.optionId}/gifts`, {
        method: 'POST',
        body: JSON.stringify({
          name: draft.name,
          price: draft.price,
          note: draft.note,
          imageUrl: draft.imageUrl,
          productUrl: draft.productUrl || composer.url,
          limited: draft.limited,
        }),
      })
      setData(next)
      setComposer({
        ...composer,
        url: '',
        draft: emptyDraft(),
        note: composer.mode === 'link'
          ? 'Ya quedó en esta opción. Puedes pegar otro enlace.'
          : 'Ya quedó. Escribe otro regalo o cierra.',
      })
    })
  }

  async function saveGift(event: FormEvent) {
    event.preventDefault()
    if (!edit) return
    await run(async () => {
      setData(await api<WishlistData>(`/api/gifts/${edit.gift.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: edit.name,
          price: edit.price,
          note: edit.note,
          imageUrl: edit.gift.imageUrl,
          productUrl: edit.gift.productUrl,
          limited: edit.limited,
        }),
      }))
      setEdit(null)
    })
  }

  async function removeGift(id: string) {
    await run(async () => {
      setData(await api<WishlistData>(`/api/gifts/${id}`, { method: 'DELETE' }))
      if (edit?.gift.id === id) setEdit(null)
    })
  }

  async function saveName(event: FormEvent) {
    event.preventDefault()
    await run(async () => {
      await api('/api/me', { method: 'PATCH', body: JSON.stringify({ name: myName }) })
      await refresh()
      setRenaming(false)
    })
  }

  if (!data) {
    return error ? <Notice tone="bad">{error}</Notice> : <p>Abriendo tus regalos…</p>
  }

  return (
    <div className="stack loose">
      <header className="stack">
        <p className="eyebrow">Solo lo ve quien te tocó</p>
        <h1 className="page">Mis regalos</h1>
        <p className="lede">
          Deja una o varias ideas. Cada una puede ser un regalo, o varios que se van sumando.
          El presupuesto de esta Navidad es {money(data.budgetCents, data.currency)} por persona.
        </p>
        {me.event.drawn ? (
          <Notice>El sorteo ya se hizo. Si cambias algo, quien te tocó lo ve cuando vuelva a entrar.</Notice>
        ) : null}
        {error ? <Notice tone="bad">{error}</Notice> : null}
      </header>

      {data.options.length > 1 ? (
        <div className="pills">
          {data.options.map((option) => {
            const sum = sumGifts(option.gifts)
            const state = sum === 0 ? 'wait' : sum > data.budgetCents ? 'bad' : 'ok'
            const label = sum === 0 ? 'sin regalos' : sum > data.budgetCents ? `se pasa por ${money(sum - data.budgetCents, data.currency)}` : money(sum, data.currency)
            return (
              <button
                key={option.id}
                type="button"
                className={`pill ${state}`}
                onClick={() => document.getElementById(`opcion-${option.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              >
                {option.title} · {label}
              </button>
            )
          })}
        </div>
      ) : null}

      {data.options.length === 0 ? (
        <section className="card empty-card">
          <h2>Todavía no dejas ideas</h2>
          <p>La primera es la que más ilusión te haría. Si son varias cosas, se suman y ves si caben.</p>
          <Button type="button" onClick={addOption} disabled={saving}>Empezar con la opción 1</Button>
        </section>
      ) : null}

      {data.options.map((option) => {
        const sum = sumGifts(option.gifts)
        const local = titles[option.id]
        const open = composer?.optionId === option.id ? composer : null
        const pending = open ? parseMoneyToCents(open.draft.price) : null
        return (
          <article key={option.id} id={`opcion-${option.id}`} className={`option ${sum > data.budgetCents ? 'over' : ''}`}>
            <div className="option-head">
              <span className="option-no">{option.position}</span>
              <div className="option-titles">
                <input
                  className="title-input"
                  aria-label={`Nombre de la opción ${option.position}`}
                  value={local?.title ?? option.title}
                  maxLength={60}
                  onChange={(event) => setTitles((current) => ({
                    ...current,
                    [option.id]: { title: event.target.value, note: current[option.id]?.note ?? option.note },
                  }))}
                  onBlur={() => saveOption(option)}
                />
                <input
                  className="note-input"
                  aria-label={`Nota de la opción ${option.position}`}
                  placeholder="Un recado para quien te toque. Por ejemplo: esta es la que más quiero."
                  value={local?.note ?? option.note}
                  maxLength={240}
                  onChange={(event) => setTitles((current) => ({
                    ...current,
                    [option.id]: { title: current[option.id]?.title ?? option.title, note: event.target.value },
                  }))}
                  onBlur={() => saveOption(option)}
                />
              </div>
              {confirmId === option.id ? (
                <div className="confirm-row">
                  <span>¿Quitamos esta opción y sus regalos?</span>
                  <Button type="button" kind="danger" small onClick={() => removeOption(option)} disabled={saving}>Sí, quitar</Button>
                  <Button type="button" kind="quiet" small onClick={() => setConfirmId(null)}>No</Button>
                </div>
              ) : (
                <Button
                  type="button"
                  kind="quiet"
                  small
                  onClick={() => (option.gifts.length ? setConfirmId(option.id) : removeOption(option))}
                >
                  Quitar
                </Button>
              )}
            </div>

            {option.gifts.map((gift) => (
              <div key={gift.id} className="gift">
                <GiftPhoto url={gift.imageUrl} limited={gift.limited} />
                <div className="gift-body">
                  {edit?.gift.id === gift.id ? (
                    <form className="stack" onSubmit={saveGift}>
                      <input aria-label="Nombre" value={edit.name} onChange={(event) => setEdit({ ...edit, name: event.target.value })} />
                      <input aria-label="Precio" inputMode="decimal" value={edit.price} onChange={(event) => setEdit({ ...edit, price: event.target.value })} />
                      <input aria-label="Detalle" placeholder="Talla, color u otro detalle" value={edit.note} onChange={(event) => setEdit({ ...edit, note: event.target.value })} />
                      <label className="check">
                        <input type="checkbox" checked={edit.limited} onChange={(event) => setEdit({ ...edit, limited: event.target.checked })} />
                        <span>Avisar en la foto: oferta por tiempo limitado. No sé si seguirá a ese precio.</span>
                      </label>
                      <div className="actions">
                        <Button type="submit" small disabled={saving}>Guardar</Button>
                        <Button type="button" kind="quiet" small onClick={() => setEdit(null)}>Cancelar</Button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div className="gift-name">{gift.name}</div>
                      {gift.note ? <div className="gift-note">{gift.note}</div> : null}
                      <GiftGo url={gift.productUrl} />
                    </>
                  )}
                </div>
                {edit?.gift.id === gift.id ? null : (
                  <div className="gift-side">
                    <div className="gift-price">{money(gift.priceCents, data.currency)}</div>
                    <Button type="button" kind="quiet" small onClick={() => setEdit({ gift, name: gift.name, price: centsToInput(gift.priceCents), note: gift.note, limited: gift.limited })}>Corregir</Button>
                    <Button type="button" kind="danger" small onClick={() => removeGift(gift.id)} disabled={saving}>Quitar</Button>
                  </div>
                )}
              </div>
            ))}

            <BudgetMeter
              sumCents={sum}
              budgetCents={data.budgetCents}
              currency={data.currency}
              pendingCents={open && pending != null ? pending : 0}
            />
            {sum > data.budgetCents ? (
              <CoverNote gapCents={sum - data.budgetCents} currency={data.currency} audience="self" />
            ) : null}

            {open ? (
              <form className="composer stack" onSubmit={open.mode === 'link' && !open.draft.name && !open.draft.productUrl ? readLink : addGift}>
                {open.mode === 'link' && !open.draft.name && !open.draft.productUrl ? (
                  <Field label="Enlace de la tienda" hint="Traemos el nombre, la foto y el precio. Tú los puedes ajustar.">
                    <input
                      type="url"
                      inputMode="url"
                      placeholder="https://"
                      value={open.url}
                      onChange={(event) => setComposer({ ...open, url: event.target.value })}
                      autoFocus
                    />
                  </Field>
                ) : (
                  <>
                    {open.draft.imageUrl || open.draft.limited ? <GiftPhoto url={open.draft.imageUrl || null} limited={open.draft.limited} /> : null}
                    <Field label="Nombre del regalo">
                      <input value={open.draft.name} onChange={(event) => setComposer({ ...open, draft: { ...open.draft, name: event.target.value } })} autoFocus />
                    </Field>
                    <Field label="Precio" hint="Sin el precio no se puede sumar.">
                      <input inputMode="decimal" value={open.draft.price} onChange={(event) => setComposer({ ...open, draft: { ...open.draft, price: event.target.value } })} />
                    </Field>
                    <Field label="Detalle" hint="Opcional. Talla, color, modelo.">
                      <input value={open.draft.note} maxLength={240} onChange={(event) => setComposer({ ...open, draft: { ...open.draft, note: event.target.value } })} />
                    </Field>
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={open.draft.limited}
                        onChange={(event) => setComposer({ ...open, draft: { ...open.draft, limited: event.target.checked } })}
                      />
                      <span>Avisar en la foto: oferta por tiempo limitado. No sé si seguirá a ese precio.</span>
                    </label>
                  </>
                )}
                {open.note ? <p className="field-hint">{open.note}</p> : null}
                <div className="actions">
                  {open.mode === 'link' && !open.draft.name && !open.draft.productUrl ? (
                    <Button type="submit" disabled={reading || !open.url.trim()}>{reading ? 'Mirando la tienda…' : 'Traer el regalo'}</Button>
                  ) : (
                    <Button type="submit" disabled={saving || !open.draft.name.trim() || parseMoneyToCents(open.draft.price) == null}>
                      {saving ? 'Sumando…' : 'Sumar a esta opción'}
                    </Button>
                  )}
                  <Button type="button" kind="quiet" onClick={() => setComposer(null)}>Cerrar</Button>
                </div>
              </form>
            ) : (
              <div className="actions">
                <Button type="button" kind="secondary" small onClick={() => setComposer({ optionId: option.id, mode: 'link', url: '', draft: emptyDraft(), note: '' })}>
                  Pegar enlace
                </Button>
                <Button type="button" kind="secondary" small onClick={() => setComposer({ optionId: option.id, mode: 'manual', url: '', draft: emptyDraft(), note: '' })}>
                  Escribirlo yo
                </Button>
              </div>
            )}
          </article>
        )
      })}

      {data.options.length > 0 && data.options.length < 8 ? (
        <div className="stack">
          <Button type="button" kind="secondary" onClick={addOption} disabled={saving}>Dejar otra opción</Button>
          <p className="field-hint">Otra idea, por si la primera no se consigue.</p>
        </div>
      ) : null}

      <form className="quiet-card" onSubmit={saveName}>
        {renaming ? (
          <div className="actions">
            <input aria-label="Tu nombre" value={myName} onChange={(event) => setMyName(event.target.value)} maxLength={80} />
            <Button type="submit" small disabled={saving || !myName.trim()}>Guardar</Button>
            <Button type="button" kind="quiet" small onClick={() => { setMyName(me.person.name); setRenaming(false) }}>Cancelar</Button>
          </div>
        ) : (
          <p>En el grupo apareces como <strong>{me.person.name}</strong>. <button type="button" className="text-button" onClick={() => setRenaming(true)}>Corregir nombre</button></p>
        )}
      </form>
    </div>
  )
}

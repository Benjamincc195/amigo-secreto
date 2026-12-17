import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { listaNombres, money, sumGifts } from '../format'
import { useSession } from '../session'
import type { Match as MatchData } from '../types'
import { BudgetMeter, Button, CoverNote, GiftPhoto, Notice, useTitle } from '../ui'

export function Match() {
  useTitle('A quién me tocó · Amigo Secreto')
  const { me } = useSession()
  const [data, setData] = useState<MatchData | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setData(await api<MatchData>('/api/match'))
  }, [])

  useEffect(() => {
    load().catch((err: unknown) => setError(err instanceof Error ? err.message : 'No pude cargar el sorteo.'))
  }, [load])

  const names = listaNombres(me.group.map((person) => person.name))

  return (
    <div className="stack loose">
      <header className="stack">
        <p className="eyebrow">Esto queda entre tú y esa persona</p>
        <h1 className="page">A quién me tocó</h1>
      </header>
      {error ? <Notice tone="bad">{error}</Notice> : null}
      {!data && !error ? <p>Cargando…</p> : null}
      {data && !data.drawn ? (
        <section className="card empty-card">
          <h2>Todavía no hay sorteo</h2>
          <p>Cuando se haga, aquí aparece tu persona y lo que le haría ilusión. Nadie más ve lo que tú pediste.</p>
          {names ? <p className="field-hint">En este intercambio: {names}.</p> : null}
        </section>
      ) : null}
      {data?.drawn && data.missing ? (
        <Notice tone="warn">El sorteo se hizo antes de que confirmaras, así que esta vez te quedaste fuera.</Notice>
      ) : null}
      {data?.drawn && data.receiver ? (
        <>
          <section className="reveal">
            <p className="meter-kicker">Te tocó regalarle a</p>
            <h2 className="name-reveal">{data.receiver.name}</h2>
            <p className="lede">Elige una sola idea. Las demás son alternativas. El presupuesto es {money(data.budgetCents, data.currency)}.</p>
          </section>
          {(data.options || []).filter((option) => option.gifts.length > 0).length === 0 ? (
            <section className="card empty-card">
              <h2>Todavía no deja sus regalos</h2>
              <p>Cuando vuelvas a entrar, si ya escribió algo, aparece aquí.</p>
              <Button type="button" kind="secondary" onClick={() => load()}>Volver a mirar</Button>
              <p className="field-hint">Si le preguntas qué quiere, no le cuentes que te tocó.</p>
            </section>
          ) : (
            (data.options || []).filter((option) => option.gifts.length > 0).map((option) => {
              const sum = sumGifts(option.gifts)
              return (
                <article key={option.id} className={`option ${sum > data.budgetCents ? 'over' : ''}`}>
                  <div className="option-head">
                    <span className="option-no">{option.position}</span>
                    <div>
                      <h3>{option.title}</h3>
                      {option.note ? <p className="gift-note">{option.note}</p> : null}
                    </div>
                  </div>
                  {option.gifts.map((gift) => (
                    <div key={gift.id} className="gift">
                      <GiftPhoto url={gift.imageUrl} />
                      <div className="gift-body">
                        <div className="gift-name">{gift.name}</div>
                        {gift.note ? <div className="gift-note">{gift.note}</div> : null}
                        {gift.productUrl ? <a className="store" href={gift.productUrl} target="_blank" rel="noreferrer">Ver en la tienda</a> : null}
                      </div>
                      <div className="gift-price">{money(gift.priceCents, data.currency)}</div>
                    </div>
                  ))}
                  <BudgetMeter sumCents={sum} budgetCents={data.budgetCents} currency={data.currency} audience="santa" />
                  {sum > data.budgetCents ? (
                    <CoverNote gapCents={sum - data.budgetCents} currency={data.currency} audience="santa" />
                  ) : null}
                </article>
              )
            })
          )}
        </>
      ) : null}
    </div>
  )
}

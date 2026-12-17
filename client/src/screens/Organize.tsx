import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api } from '../api'
import { CURRENCIES, centsToInput, fecha, listaNombres, money } from '../format'
import { useSession } from '../session'
import type { Dashboard } from '../types'
import { Button, Field, Notice, useTitle } from '../ui'

export function Organize() {
  useTitle('Organizar · Amigo Secreto')
  const { me, refresh } = useSession()
  const [data, setData] = useState<Dashboard | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [bulk, setBulk] = useState('')
  const [pairA, setPairA] = useState('')
  const [pairB, setPairB] = useState('')
  const [confirmDraw, setConfirmDraw] = useState(false)
  const [editing, setEditing] = useState(false)
  const [eventName, setEventName] = useState(me.event.name)
  const [eventDate, setEventDate] = useState(me.event.eventDate || '')
  const [budget, setBudget] = useState(centsToInput(me.event.budgetCents))
  const [currency, setCurrency] = useState(me.event.currency)
  const [message, setMessage] = useState(me.event.message)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const load = useCallback(async () => {
    setData(await api<Dashboard>('/api/dashboard'))
  }, [])

  useEffect(() => {
    load().catch((err: unknown) => setError(err instanceof Error ? err.message : 'No pude cargar el grupo.'))
  }, [load])

  async function run(work: () => Promise<void>) {
    setBusy(true)
    setError('')
    try { await work() } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar.')
    } finally {
      setBusy(false)
    }
  }

  async function invite(event: FormEvent) {
    event.preventDefault()
    await run(async () => {
      await api('/api/people', {
        method: 'POST',
        body: JSON.stringify({ name, email }),
      })
      setName('')
      setEmail('')
      setNotice('Ya está en el grupo. Cuando inicie sesión con ese correo, lo ve aquí.')
      await load()
    })
  }

  async function inviteBulk(event: FormEvent) {
    event.preventDefault()
    await run(async () => {
      const result = await api<{ added: unknown[]; skipped: { line: string; reason: string }[] }>('/api/people/bulk', {
        method: 'POST',
        body: JSON.stringify({ text: bulk }),
      })
      setBulk('')
      const skipped = result.skipped.length ? ` ${result.skipped.length} no se agregaron.` : ''
      setNotice(`Se agregaron ${result.added.length}.${skipped}`)
      await load()
    })
  }

  async function saveEvent(event: FormEvent) {
    event.preventDefault()
    await run(async () => {
      await api('/api/event', {
        method: 'PATCH',
        body: JSON.stringify({ name: eventName, eventDate, budget, currency, message }),
      })
      await refresh()
      setEditing(false)
      setNotice('Listo. El presupuesto nuevo ya se ve en cada lista.')
    })
  }

  if (!data) return error ? <Notice tone="bad">{error}</Notice> : <p>Cargando el grupo…</p>

  const pending = data.people.filter((person) => !person.confirmed)
  const notReady = data.people.filter((person) => person.confirmed && !person.ready)
  const canDraw = !me.event.drawn && pending.length === 0 && data.people.length >= 2
  const steps = [
    { n: '1', title: 'Sumar gente', text: 'Suma a cada persona con su correo.', done: data.people.length > 1 },
    { n: '2', title: 'Entrar', text: 'Inician sesión y dejan sus ideas aquí.', done: pending.length === 0 && data.people.length > 1 },
    { n: '3', title: 'Sortear', text: 'Después, cada quien ve solo a su amigo secreto.', done: me.event.drawn },
  ]

  return (
    <div className="stack loose">
      <header className="stack">
        <p className="eyebrow">Tú armas esta Navidad</p>
        <h1 className="page">{me.event.name}</h1>
        <p className="lede">
          Presupuesto {money(me.event.budgetCents, me.event.currency)} por persona
          {me.event.eventDate ? ` · el ${fecha(me.event.eventDate)}` : ''}.
          Al día siguiente de esa fecha, este sorteo se borra solo.
          Tú también participas: deja tus regalos en Mis regalos.
        </p>
        {!me.event.drawn ? (
          <Button type="button" kind="quiet" onClick={() => setEditing((value) => !value)}>
            {editing ? 'Cerrar datos' : 'Editar presupuesto y fecha'}
          </Button>
        ) : null}
      </header>

      {error ? <Notice tone="bad">{error}</Notice> : null}
      {notice ? <Notice tone="ok">{notice}</Notice> : null}

      {editing && !me.event.drawn ? (
        <form className="card stack" onSubmit={saveEvent}>
          <Field label="Nombre">
            <input value={eventName} onChange={(event) => setEventName(event.target.value)} maxLength={80} />
          </Field>
          <div className="row-2">
            <Field label="Presupuesto por persona">
              <input inputMode="decimal" value={budget} onChange={(event) => setBudget(event.target.value)} />
            </Field>
            <Field label="Moneda">
              <select value={currency} onChange={(event) => setCurrency(event.target.value)}>
                {CURRENCIES.map((item) => <option key={item.code} value={item.code}>{item.code} · {item.label}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Día del sorteo" hint="Al día siguiente se borra solo.">
            <input type="date" value={eventDate} onChange={(event) => setEventDate(event.target.value)} required />
          </Field>
          <Field label="Nota para el grupo">
            <textarea value={message} maxLength={280} onChange={(event) => setMessage(event.target.value)} />
          </Field>
          <Button type="submit" disabled={busy}>Guardar datos</Button>
        </form>
      ) : null}

      <section className="steps">
        {steps.map((step) => (
          <article key={step.n} className={step.done ? 'step done' : 'step'}>
            <span className="option-no">{step.done ? '✓' : step.n}</span>
            <strong>{step.title}</strong>
            <p>{step.text}</p>
          </article>
        ))}
      </section>

      {!me.event.drawn ? (
        <section className="card stack">
          <h2>Sumar a alguien</h2>
          <form className="stack" onSubmit={invite}>
            <div className="row-2">
              <Field label="Nombre">
                <input value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" />
              </Field>
              <Field label="Correo">
                <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="off" />
              </Field>
            </div>
            <Button type="submit" disabled={busy || !name.trim() || !email.trim()}>Sumar</Button>
          </form>
          <details>
            <summary>Sumar a varias personas a la vez</summary>
            <form className="stack" onSubmit={inviteBulk}>
              <Field label="Una persona por línea" hint="Nombre, correo. Si solo pegas el correo, el nombre se arma a partir de él.">
                <textarea value={bulk} onChange={(event) => setBulk(event.target.value)} placeholder={'Ana Pérez, ana@correo.com\nLuis, luis@correo.com'} />
              </Field>
              <Button type="submit" kind="secondary" disabled={busy || !bulk.trim()}>Agregar la lista</Button>
            </form>
          </details>
        </section>
      ) : null}

      <section className="stack">
        <h2>El grupo</h2>
        {data.people.map((person) => (
          <article key={person.id} className="person">
            <div className="person-top">
              <div>
                <strong>{person.name}{person.organizer ? ' · tú organizas' : ''}</strong>
                <div className="gift-note">{person.email}</div>
              </div>
              <p>{person.organizer && person.confirmed ? 'Ya entraste.' : statusText(person)}</p>
            </div>
            <div className="person-actions">
              {!person.organizer && !me.event.drawn ? (
                <Button type="button" kind="danger" small disabled={busy} onClick={() => run(async () => {
                  await api(`/api/people/${person.id}`, { method: 'DELETE' })
                  setNotice(`${person.name} ya no está en el grupo.`)
                  await load()
                })}>Quitar</Button>
              ) : null}
            </div>
          </article>
        ))}
      </section>

      {!me.event.drawn && data.people.length >= 2 ? (
        <details className="card">
          <summary>Personas que no deben regalarse</summary>
          <p className="lede">Por ejemplo, quienes viven juntas. Ninguno de los dos le toca al otro.</p>
          <form className="stack" onSubmit={(event) => {
            event.preventDefault()
            run(async () => {
              await api('/api/exclusions', { method: 'POST', body: JSON.stringify({ aId: pairA, bId: pairB }) })
              setPairA('')
              setPairB('')
              await load()
            })
          }}>
            <div className="row-2">
              <Field label="Esta persona">
                <select value={pairA} onChange={(event) => setPairA(event.target.value)}>
                  <option value="">Elegir</option>
                  {data.people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                </select>
              </Field>
              <Field label="y esta otra">
                <select value={pairB} onChange={(event) => setPairB(event.target.value)}>
                  <option value="">Elegir</option>
                  {data.people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                </select>
              </Field>
            </div>
            <Button type="submit" kind="secondary" disabled={busy || !pairA || !pairB || pairA === pairB}>Agregar pareja</Button>
          </form>
          {data.exclusions.map((item) => (
            <p key={item.id} className="pair">
              {item.aName} y {item.bName} no se regalan entre sí.
              <Button type="button" kind="quiet" small disabled={busy} onClick={() => run(async () => {
                await api(`/api/exclusions/${item.id}`, { method: 'DELETE' })
                await load()
              })}>Quitar</Button>
            </p>
          ))}
        </details>
      ) : null}

      <section className="draw-panel stack">
        <h2>Sorteo</h2>
        {me.event.drawn ? (
          <>
            <Notice tone="ok">Ya hay sorteo. Cada quien ve solo a su persona. Tú no ves quién le tocó a quién.</Notice>
            <a className="btn primary" href="#/app/persona">Ver a quién me tocó</a>
          </>
        ) : (
          <>
            <p>Cada persona verá solo a su amigo secreto y lo que pidió. Tú no ves quién le tocó a quién. Cuando lo hagas, no se puede deshacer.</p>
            {data.people.length < 2 ? <Notice>Suma al menos a una persona más.</Notice> : null}
            {pending.length > 0 ? (
              <Notice tone="warn">
                Falta que confirmen: {listaNombres(pending.map((person) => person.name))}.
                Si alguien no va a jugar, quítalo de la lista.
              </Notice>
            ) : null}
            {canDraw && notReady.length > 0 ? (
              <Notice>Puedes sortear igual. Aún no dejan su lista: {listaNombres(notReady.map((person) => person.name))}.</Notice>
            ) : null}
            {confirmDraw ? (
              <div className="stack">
                <p>¿Lo hacemos? Cada quien lo ve al entrar. Tú no ves los nombres.</p>
                <div className="actions">
                  <Button type="button" disabled={busy} onClick={() => run(async () => {
                    await api('/api/draw', { method: 'POST' })
                    setConfirmDraw(false)
                    await refresh()
                    await load()
                    setNotice('Listo, ya hay sorteo. Cada quien lo ve al entrar.')
                  })}>Sí, sortear ahora</Button>
                  <Button type="button" kind="secondary" onClick={() => setConfirmDraw(false)}>Cancelar</Button>
                </div>
              </div>
            ) : (
              <Button type="button" kind="secondary" disabled={!canDraw} onClick={() => setConfirmDraw(true)}>
                Hacer el sorteo
              </Button>
            )}
          </>
        )}
      </section>

      <section className="card stack">
        <h2>Eliminar el sorteo</h2>
        <p className="lede">Se borra para todos: las listas, el sorteo y el grupo. Si no lo borras tú, desaparece solo al día siguiente de la fecha.</p>
        {confirmDelete ? (
          <div className="actions">
            <Button type="button" kind="danger" disabled={busy} onClick={() => run(async () => {
              await api('/api/event/delete', { method: 'POST' })
              await refresh()
              window.location.hash = '#/cuenta'
            })}>Sí, eliminar</Button>
            <Button type="button" kind="quiet" onClick={() => setConfirmDelete(false)}>No</Button>
          </div>
        ) : (
          <Button type="button" kind="danger" onClick={() => setConfirmDelete(true)}>Eliminar el sorteo</Button>
        )}
      </section>
    </div>
  )
}

function statusText(person: { confirmed: boolean; ready: boolean }) {
  if (!person.confirmed) return 'Todavía no entra.'
  if (!person.ready) return 'Ya entró. Aún no deja sus regalos.'
  return 'Ya entró y dejó sus regalos.'
}

import { useState } from 'react'
import type { FormEvent } from 'react'
import { api } from '../api'
import { CURRENCIES, money, parseMoneyToCents } from '../format'
import type { Account } from '../types'
import { Brand, Button, Field, Notice, useTitle } from '../ui'

export function Create({ account, onIn }: { account: Account; onIn: () => Promise<void> }) {
  useTitle('Nuevo intercambio · Amigo Secreto')
  const [name, setName] = useState('')
  const [date, setDate] = useState('')
  const [budget, setBudget] = useState('250')
  const [currency, setCurrency] = useState('PEN')
  const [organizerName, setOrganizerName] = useState(account.name)
  const [email] = useState(account.email)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const cents = parseMoneyToCents(budget)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    if (!name.trim() || !organizerName.trim() || !email.trim() || !date) {
      setError('Falta el nombre, tu nombre o el día del sorteo.')
      return
    }
    if (cents == null || cents <= 0) {
      setError('Escribe un presupuesto mayor que cero. Por ejemplo, 250.')
      return
    }
    setBusy(true)
    try {
      await api('/api/events', {
        method: 'POST',
        body: JSON.stringify({
          name,
          eventDate: date,
          budget,
          currency,
          organizerName,
          organizerEmail: email,
          message,
        }),
      })
      await onIn()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear.')
      setBusy(false)
    }
  }

  return (
    <div className="narrow">
      <header className="top">
        <Brand />
        <a className="btn quiet small" href="#/cuenta">Volver</a>
      </header>
      <main className="card form-card">
        <p className="eyebrow">Paso 1</p>
        <h1 className="page">Nuevo intercambio</h1>
        <p className="lede">Después invitas a tu gente. Tú también entras al sorteo y dejas tus regalos.</p>
        <form className="stack" onSubmit={submit} noValidate>
          {error ? <Notice tone="bad">{error}</Notice> : null}
          <Field label="Nombre del intercambio" hint="Por ejemplo: Navidad en casa.">
            <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} autoComplete="off" />
          </Field>
          <div className="row-2">
            <Field label="Presupuesto por persona" hint={cents && cents > 0 ? `Cada persona puede pedir hasta ${money(cents, currency)}.` : 'Ejemplo: 250'}>
              <input inputMode="decimal" value={budget} onChange={(event) => setBudget(event.target.value)} />
            </Field>
            <Field label="Moneda">
              <select value={currency} onChange={(event) => setCurrency(event.target.value)}>
                {CURRENCIES.map((item) => (
                  <option key={item.code} value={item.code}>{item.code} · {item.label}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Día del sorteo" hint="Al día siguiente, este sorteo se borra solo.">
            <input type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
          </Field>
          <div className="row-2">
            <Field label="Tu nombre">
              <input value={organizerName} onChange={(event) => setOrganizerName(event.target.value)} autoComplete="name" maxLength={80} />
            </Field>
            <Field label="Tu correo" hint="El de tu cuenta. Así el sorteo queda a tu nombre.">
              <input type="email" value={email} readOnly />
            </Field>
          </div>
          <Field label="Nota para el grupo" hint="Opcional. Un saludo que verán al aceptar.">
            <textarea value={message} onChange={(event) => setMessage(event.target.value)} maxLength={280} />
          </Field>
          <Button type="submit" disabled={busy}>{busy ? 'Creando…' : 'Empezar el intercambio'}</Button>
        </form>
      </main>
    </div>
  )
}

import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api } from '../api'
import { fecha, money } from '../format'
import type { Account, Invite } from '../types'
import { Brand, Button, Field, Notice, useTitle } from '../ui'

export function Join({ token, account, onIn }: { token: string; account: Account | null; onIn: () => Promise<void> }) {
  const [invite, setInvite] = useState<Invite | null>(null)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useTitle(invite ? `${invite.eventName} · Amigo Secreto` : 'Invitación · Amigo Secreto')

  useEffect(() => {
    api<Invite>(`/api/join/${token}`)
      .then((data) => {
        setInvite(data)
        setName(data.name)
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Este enlace no funciona.'))
  }, [token])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api(`/api/join/${token}`, { method: 'POST', body: JSON.stringify({ name }) })
      await onIn()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo confirmar.')
      setBusy(false)
    }
  }

  return (
    <div className="narrow">
      <header className="top">
        <Brand />
      </header>
      <main className="card form-card">
        {!invite && !error ? <p>Buscando tu invitación…</p> : null}
        {error && !invite ? <Notice tone="bad">{error}</Notice> : null}
        {invite ? (
          <>
            <p className="eyebrow">Invitación para {invite.email}</p>
            <h1 className="page">{invite.eventName}</h1>
            <p className="budget-hero">{money(invite.budgetCents, invite.currency)}</p>
            <p className="lede">{invite.eventDate ? `Por persona · nos vemos el ${fecha(invite.eventDate)}` : 'Por persona'}</p>
            {invite.message ? <blockquote className="quote">{invite.message}</blockquote> : null}
            {invite.closed ? (
              <Notice tone="warn">El sorteo ya pasó y esta invitación se quedó afuera. Pídele a quien organiza que te cuente.</Notice>
            ) : account && account.email !== invite.email ? (
              <Notice tone="warn">Esta invitación es para {invite.email}. Estás en la cuenta {account.email}. Sal e inicia sesión con el correo de la invitación.</Notice>
            ) : !account ? (
              <div className="stack">
                <p className="lede">Para entrar, regístrate o inicia sesión con {invite.email}. Así vemos que esta invitación es tuya.</p>
                <div className="actions">
                  <a className="btn primary" href={`#/registro?correo=${encodeURIComponent(invite.email)}`}>Regístrate</a>
                  <a className="btn secondary" href={`#/entrar?correo=${encodeURIComponent(invite.email)}`}>Inicia sesión</a>
                </div>
              </div>
            ) : (
              <form className="stack" onSubmit={submit} noValidate>
                {error ? <Notice tone="bad">{error}</Notice> : null}
                <Field label="Tu nombre" hint="Así te ve la persona que te va a regalar.">
                  <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} autoComplete="name" />
                </Field>
                <Button type="submit" disabled={busy || !name.trim()}>
                  {busy ? 'Entrando…' : invite.confirmed ? 'Entrar a mis regalos' : 'Sí, quiero participar'}
                </Button>
                <p className="field-hint">Después dejas tus ideas. Solo quien te toque en el sorteo las va a ver.</p>
              </form>
            )}
          </>
        ) : null}
      </main>
    </div>
  )
}

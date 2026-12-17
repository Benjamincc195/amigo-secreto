import { useState } from 'react'
import { api } from '../api'
import { fecha } from '../format'
import type { Account } from '../types'
import { Brand, Button, Notice, useTitle } from '../ui'

export function Hub({ account, onOpen, onOut }: { account: Account; onOpen: () => Promise<void>; onOut: () => Promise<void> }) {
  useTitle('Tus sorteos · Amigo Secreto')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')

  async function open(participantId: string) {
    setBusy(participantId)
    setError('')
    try {
      await api('/api/account/open', { method: 'POST', body: JSON.stringify({ participantId }) })
      await onOpen()
      window.location.hash = '#/app/regalos'
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo abrir.')
      setBusy('')
    }
  }

  return (
    <div className="narrow">
      <header className="top">
        <Brand href="#/cuenta" />
        <div className="who">
          <a className="btn quiet small" href="#/cuenta/ajustes">Configuración</a>
          <Button type="button" kind="quiet" small onClick={() => onOut()}>Salir</Button>
        </div>
      </header>
      <main className="hub">
        <section className="card">
          <p className="eyebrow">Hola, {account.name}</p>
          <h1 className="page">Tus sorteos</h1>
          <p className="lede">Buscamos por {account.email}. Si ya participas, está aquí. Si no, arma uno nuevo.</p>
          {error ? <Notice tone="bad">{error}</Notice> : null}
          {account.events.length ? (
            <div className="stack">
              {account.events.map((event) => (
                <article key={event.participantId} className="event-card">
                  <div>
                    <strong>{event.eventName}</strong>
                    <p className="field-hint">
                      {event.organizer ? 'Organizas' : 'Participas'}
                      {event.eventDate ? ` · ${fecha(event.eventDate)}` : ''}
                      {event.drawn ? ' · Sorteo hecho' : ''}
                    </p>
                  </div>
                  <Button type="button" small disabled={busy === event.participantId} onClick={() => open(event.participantId)}>
                    {busy === event.participantId ? 'Abriendo…' : 'Entrar'}
                  </Button>
                </article>
              ))}
            </div>
          ) : (
            <p>Todavía no estás en ningún sorteo.</p>
          )}
          <div className="actions">
            <a className="btn primary" href="#/nuevo">Crear un sorteo</a>
          </div>
        </section>
      </main>
    </div>
  )
}

export function Settings({ account, onChanged, onOut }: { account: Account; onChanged: () => Promise<void>; onOut: () => Promise<void> }) {
  useTitle('Configuración · Amigo Secreto')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [confirmId, setConfirmId] = useState<string | null>(null)

  async function leave(participantId: string) {
    setBusy(participantId)
    setError('')
    try {
      await api('/api/account/leave', { method: 'POST', body: JSON.stringify({ participantId }) })
      setConfirmId(null)
      await onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo retirar.')
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="narrow">
      <header className="top">
        <Brand href="#/cuenta" />
        <a className="btn quiet small" href="#/cuenta">Volver</a>
      </header>
      <main className="hub">
        <section className="card">
          <p className="eyebrow">{account.email}</p>
          <h1 className="page">Tu configuración</h1>
          <p className="lede">Aquí puedes retirarte de un sorteo, antes de que se haga. Tus regalos de ese grupo se borran.</p>
          {error ? <Notice tone="bad">{error}</Notice> : null}
          {account.events.length ? (
            <div className="stack">
              {account.events.map((event) => (
                <article key={event.participantId} className="event-card">
                  <div>
                    <strong>{event.eventName}</strong>
                    <p className="field-hint">
                      {event.organizer ? 'Organizas' : 'Participas'}
                      {event.drawn ? ' · El sorteo ya se hizo' : ''}
                    </p>
                  </div>
                  {event.drawn ? null : confirmId === event.participantId ? (
                    <div className="actions">
                      <Button type="button" kind="danger" small disabled={busy === event.participantId} onClick={() => leave(event.participantId)}>
                        {busy === event.participantId ? 'Saliendo…' : 'Sí, retirarme'}
                      </Button>
                      <Button type="button" kind="quiet" small onClick={() => setConfirmId(null)}>No</Button>
                    </div>
                  ) : (
                    <Button type="button" kind="danger" small onClick={() => setConfirmId(event.participantId)}>Retirarme</Button>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <p>No estás en ningún sorteo.</p>
          )}
          <Button type="button" kind="quiet" onClick={() => onOut()}>Salir de la cuenta</Button>
        </section>
      </main>
    </div>
  )
}

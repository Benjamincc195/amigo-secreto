import { useState } from 'react'
import type { FormEvent } from 'react'
import { api } from '../api'
import { Brand, Button, Field, Notice, useTitle } from '../ui'

function digits(value: string) {
  return value.replace(/\D/g, '').slice(0, 4)
}

function correoFromHash() {
  const query = (window.location.hash.split('?')[1] || '')
  return new URLSearchParams(query).get('correo') || ''
}

export function Enter({ onIn }: { onIn: () => Promise<void> }) {
  useTitle('Inicia sesión · Amigo Secreto')
  const [email, setEmail] = useState(correoFromHash)
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api('/api/auth/enter', { method: 'POST', body: JSON.stringify({ email, pin }) })
      await onIn()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo entrar.')
      setBusy(false)
    }
  }

  const registro = `#/registro${email.includes('@') ? `?correo=${encodeURIComponent(email)}` : ''}`

  return (
    <div className="narrow">
      <header className="top">
        <Brand />
        <a className="btn quiet small" href="#/">Volver</a>
      </header>
      <main className="card form-card">
        <h1 className="page">Inicia sesión</h1>
        <p className="lede">Tu correo y tu PIN. Con el correo vemos si ya estás en un sorteo, si organizas, o si toca crear uno.</p>
        {error ? <Notice tone="bad">{error}</Notice> : null}
        <form className="stack" onSubmit={submit} noValidate>
          <Field label="Tu correo">
            <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required />
          </Field>
          <Field label="PIN">
            <input value={pin} onChange={(event) => setPin(digits(event.target.value))} inputMode="numeric" autoComplete="off" maxLength={4} placeholder="••••" />
          </Field>
          <Button type="submit" disabled={busy || !email.includes('@') || pin.length !== 4}>
            {busy ? 'Entrando…' : 'Inicia sesión'}
          </Button>
        </form>
        <p className="field-hint">¿Primera vez? <a href={registro}>Regístrate</a></p>
      </main>
    </div>
  )
}

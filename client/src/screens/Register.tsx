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

export function Register({ onIn }: { onIn: () => Promise<void> }) {
  useTitle('Regístrate · Amigo Secreto')
  const [name, setName] = useState('')
  const [email, setEmail] = useState(correoFromHash)
  const [pin, setPin] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pin !== again) {
      setError('Los dos PIN no coinciden.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ name, email, pin }) })
      await onIn()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear la cuenta.')
      setBusy(false)
    }
  }

  const entrar = `#/entrar${email.includes('@') ? `?correo=${encodeURIComponent(email)}` : ''}`

  return (
    <div className="narrow">
      <header className="top">
        <Brand />
        <a className="btn quiet small" href="#/">Volver</a>
      </header>
      <main className="card form-card">
        <h1 className="page">Regístrate</h1>
        <p className="lede">El correo es el que usamos para encontrarte. Si ya te invitaron, regístrate con ese mismo. El PIN son 4 números para volver a entrar.</p>
        {error ? <Notice tone="bad">{error}</Notice> : null}
        <form className="stack" onSubmit={submit} noValidate>
          <Field label="Tu nombre">
            <input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" maxLength={80} required />
          </Field>
          <Field label="Tu correo">
            <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required />
          </Field>
          <Field label="Tu PIN">
            <input value={pin} onChange={(event) => setPin(digits(event.target.value))} inputMode="numeric" autoComplete="off" maxLength={4} placeholder="••••" />
          </Field>
          <Field label="Otra vez">
            <input value={again} onChange={(event) => setAgain(digits(event.target.value))} inputMode="numeric" autoComplete="off" maxLength={4} placeholder="••••" />
          </Field>
          <Button type="submit" disabled={busy || !name.trim() || !email.includes('@') || pin.length !== 4 || again.length !== 4}>
            {busy ? 'Creando…' : 'Regístrate'}
          </Button>
        </form>
        <p className="field-hint">¿Ya tienes cuenta? <a href={entrar}>Inicia sesión</a></p>
      </main>
    </div>
  )
}

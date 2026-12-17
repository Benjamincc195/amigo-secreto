import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api } from '../api'
import { Brand, Button, Field, Notice, useTitle } from '../ui'

export function Enter() {
  useTitle('Entrar · Amigo Secreto')
  const [mail, setMail] = useState<boolean | null>(null)
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api<{ mail: boolean }>('/api/health').then((data) => setMail(data.mail)).catch(() => setMail(false))
  }, [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api('/api/login', { method: 'POST', body: JSON.stringify({ email }) })
      setSent(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="narrow">
      <header className="top">
        <Brand />
        <a className="btn quiet small" href="#/">Volver</a>
      </header>
      <main className="card form-card">
        <h1 className="page">Ya tengo invitación</h1>
        {mail === null ? <p>Un momento…</p> : null}
        {mail === false ? (
          <p className="lede">
            Pídele el enlace a quien organiza y ábrelo. Con eso confirmas y entras a dejar tus regalos.
            El correo automático todavía no está conectado.
          </p>
        ) : null}
        {mail && !sent ? (
          <form className="stack" onSubmit={submit} noValidate>
            <p className="lede">Escribe el correo con el que te invitaron. Si estás en el grupo, te llega un enlace nuevo.</p>
            {error ? <Notice tone="bad">{error}</Notice> : null}
            <Field label="Tu correo">
              <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" />
            </Field>
            <Button type="submit" disabled={busy}>{busy ? 'Enviando…' : 'Enviarme el enlace'}</Button>
          </form>
        ) : null}
        {sent ? (
          <Notice tone="ok">Si ese correo está en algún intercambio, le llega un enlace. Mira también el spam. El correo no dice a quién te tocó.</Notice>
        ) : null}
      </main>
    </div>
  )
}

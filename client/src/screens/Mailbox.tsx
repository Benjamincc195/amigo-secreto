import { useEffect, useState } from 'react'
import { api } from '../api'
import { fechaHora } from '../format'
import type { MailRow } from '../types'
import { CopyButton, Notice, useTitle } from '../ui'

const STATUS = {
  sent: ['ok', 'Enviado'],
  link: ['wait', 'Listo para copiar'],
  failed: ['bad', 'Falló'],
} as const

export function Mailbox() {
  useTitle('Correos · Amigo Secreto')
  const [mail, setMail] = useState(true)
  const [emails, setEmails] = useState<MailRow[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api<{ mail: boolean; emails: MailRow[] }>('/api/emails')
      .then((data) => {
        setMail(data.mail)
        setEmails(data.emails)
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'No pude cargar los correos.'))
  }, [])

  return (
    <div className="stack loose">
      <header className="stack">
        <p className="eyebrow">Los avisos</p>
        <h1 className="page">Correos</h1>
        <p className="lede">Aquí queda cada correo. El del sorteo no revela a quién le tocó a cada quien.</p>
        <p><a href="#/app/organizar">Volver al grupo</a></p>
      </header>
      {error ? <Notice tone="bad">{error}</Notice> : null}
      {!mail ? (
        <Notice>
          Los correos todavía no salen solos. En Organizar puedes conectar un GMX, Outlook, Hotmail, Yahoo o Gmail.
        </Notice>
      ) : null}
      {emails && emails.length === 0 ? <p>Todavía no hay correos. Cuando invites a alguien, el aviso queda aquí.</p> : null}
      {emails?.map((email) => {
        const [tone, label] = STATUS[email.status]
        return (
          <details key={email.id} className="card mail">
            <summary>
              <span className={`pill ${tone}`}>{label}</span>
              <strong>{email.subject}</strong>
              <span className="gift-note">{email.to} · {fechaHora(email.createdAt)}</span>
            </summary>
            <pre className="mail-body">{email.body}</pre>
            {email.link ? <CopyButton value={email.link} /> : null}
          </details>
        )
      })}
    </div>
  )
}

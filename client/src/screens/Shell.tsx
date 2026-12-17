import type { ReactNode } from 'react'
import { api } from '../api'
import { useSession } from '../session'
import { Button } from '../ui'

const LINKS = [
  { id: 'regalos', href: '#/app/regalos', label: 'Mis regalos', short: 'Regalos' },
  { id: 'persona', href: '#/app/persona', label: 'A quién me tocó', short: 'Mi persona' },
] as const

export function Shell({ page, children }: { page: 'regalos' | 'persona' | 'organizar'; children: ReactNode }) {
  const { me, account, refresh, logout } = useSession()
  const links = me.person.organizer
    ? [...LINKS, { id: 'organizar' as const, href: '#/app/organizar', label: 'Organizar', short: 'Organizar' }]
    : [...LINKS]

  return (
    <div className="app">
      <header className="top">
        <a className="brand" href="#/app/regalos">
          <span className="mark" aria-hidden="true">AS</span>
          <span className="brand-text">
            <strong>Amigo Secreto</strong>
            <em>{me.event.name}</em>
          </span>
        </a>
        <nav className="top-nav" aria-label="Secciones">
          {links.map((link) => (
            <a key={link.id} href={link.href} aria-current={page === link.id ? 'page' : undefined}>
              {link.label}
            </a>
          ))}
        </nav>
        <div className="who">
          <span>{me.person.name}</span>
          {account ? (
            <button
              type="button"
              className="btn quiet small"
              onClick={async () => {
                await api('/api/account/close', { method: 'POST' })
                await refresh()
                window.location.hash = '#/cuenta'
              }}
            >
              Mis sorteos
            </button>
          ) : null}
          {account ? <a className="btn quiet small" href="#/cuenta/ajustes">Configuración</a> : null}
          <Button type="button" kind="quiet" small onClick={() => logout()}>Salir</Button>
        </div>
      </header>
      <main className={page === 'organizar' ? 'main wide' : 'main'}>{children}</main>
      <nav className="bottom-nav" aria-label="Secciones">
        {links.map((link) => (
          <a key={link.id} href={link.href} aria-current={page === link.id ? 'page' : undefined}>
            {link.short}
          </a>
        ))}
      </nav>
    </div>
  )
}

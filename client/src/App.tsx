import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'
import { SessionContext } from './session'
import type { Me } from './types'
import { Create } from './screens/Create'
import { Enter } from './screens/Enter'
import { Home } from './screens/Home'
import { Join } from './screens/Join'
import { Mailbox } from './screens/Mailbox'
import { Match } from './screens/Match'
import { Organize } from './screens/Organize'
import { Shell } from './screens/Shell'
import { Wishlist } from './screens/Wishlist'

function useHash() {
  const [hash, setHash] = useState(() => window.location.hash || '#/')
  useEffect(() => {
    const onChange = () => setHash(window.location.hash || '#/')
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return hash
}

export function App() {
  const hash = useHash()
  const [me, setMe] = useState<Me | null | undefined>(undefined)
  const nextHash = useRef<string | null>(null)

  const refresh = useCallback(async () => {
    const data = await api<{ me: Me | null }>('/api/me')
    setMe(data.me)
  }, [])

  useEffect(() => {
    refresh().catch(() => setMe(null))
  }, [refresh])

  useEffect(() => {
    if (!me) return
    const onVis = () => {
      if (document.visibilityState === 'visible') refresh().catch(() => undefined)
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [me, refresh])

  useEffect(() => {
    if (!me) return
    if (nextHash.current) {
      const target = nextHash.current
      if (hash === target) nextHash.current = null
      else window.location.hash = target
      return
    }
    if (hash.startsWith('#/join/')) return
    const organize = hash.startsWith('#/app/organizar') || hash.startsWith('#/app/correos')
    if (!hash.startsWith('#/app/')) window.location.hash = '#/app/regalos'
    else if (organize && !me.person.organizer) window.location.hash = '#/app/regalos'
  }, [me, hash])

  if (me === undefined) return <div className="boot">Cargando…</div>

  const join = hash.match(/^#\/join\/([a-f0-9]+)$/i)
  if (join) {
    return (
      <Join
        token={join[1]}
        onIn={async () => {
          await refresh()
          window.location.hash = '#/app/regalos'
        }}
      />
    )
  }

  if (!me) {
    if (hash.startsWith('#/nuevo')) {
      return (
        <Create
          onIn={async () => {
            nextHash.current = '#/app/organizar'
            await refresh()
            window.location.hash = '#/app/organizar'
          }}
        />
      )
    }
    if (hash.startsWith('#/entrar')) return <Enter />
    return <Home />
  }

  if (!hash.startsWith('#/app/')) return <div className="boot">Cargando…</div>

  const correos = hash.startsWith('#/app/correos')
  const page = hash.startsWith('#/app/persona') ? 'persona' : hash.startsWith('#/app/organizar') || correos ? 'organizar' : 'regalos'
  if (page === 'organizar' && !me.person.organizer) return <div className="boot">Cargando…</div>

  async function logout() {
    await api('/api/logout', { method: 'POST' })
    setMe(null)
    window.location.hash = '#/'
  }

  return (
    <SessionContext.Provider value={{ me, refresh, logout }}>
      <Shell page={page}>
        {page === 'regalos' ? <Wishlist /> : null}
        {page === 'persona' ? <Match /> : null}
        {page === 'organizar' && !correos ? <Organize /> : null}
        {correos ? <Mailbox /> : null}
      </Shell>
    </SessionContext.Provider>
  )
}

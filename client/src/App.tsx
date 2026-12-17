import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { api } from './api'
import { SessionContext } from './session'
import type { Account, Me } from './types'
import { Hub, Settings } from './screens/Account'
import { Create } from './screens/Create'
import { Enter } from './screens/Enter'
import { Home } from './screens/Home'
import { Join } from './screens/Join'
import { Match } from './screens/Match'
import { Organize } from './screens/Organize'
import { Register } from './screens/Register'
import { Shell } from './screens/Shell'
import { Wishlist } from './screens/Wishlist'

type Gate = { account: Account | null; me: Me | null }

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
  const [gate, setGate] = useState<Gate | undefined>(undefined)
  const nextHash = useRef<string | null>(null)

  const refresh = useCallback(async () => {
    const data = await api<{ me: Me | null; account: Account | null }>('/api/me')
    setGate({ me: data.me, account: data.account })
  }, [])

  useEffect(() => {
    refresh().catch(() => setGate({ me: null, account: null }))
  }, [refresh])

  const me = gate?.me
  const account = gate?.account ?? null

  useEffect(() => {
    if (!me && !account) return
    const onVis = () => {
      if (document.visibilityState === 'visible') refresh().catch(() => undefined)
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [me, account, refresh])

  useEffect(() => {
    if (!me && !account) return
    if (nextHash.current) {
      const target = nextHash.current
      if (hash === target) nextHash.current = null
      else window.location.hash = target
      return
    }
    if (hash.startsWith('#/join/')) return
    if (hash.startsWith('#/cuenta') || hash.startsWith('#/nuevo')) {
      if (!account) window.location.hash = '#/app/regalos'
      return
    }
    if (!me) {
      window.location.hash = '#/cuenta'
      return
    }
    const organize = hash.startsWith('#/app/organizar')
    if (!hash.startsWith('#/app/')) window.location.hash = '#/app/regalos'
    else if (organize && !me.person.organizer) window.location.hash = '#/app/regalos'
  }, [me, account, hash])

  const route = (hash.split('?')[0] || '#/')
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [route])

  async function logout() {
    await api('/api/logout', { method: 'POST' })
    setGate({ me: null, account: null })
    window.location.hash = '#/'
  }

  const join = hash.match(/^#\/join\/([a-f0-9]+)/i)
  let screen: ReactNode
  if (gate === undefined) screen = <div className="boot"><span>Cargando…</span></div>
  else if (join) {
    screen = (
      <Join
        token={join[1]}
        account={account}
        onIn={async () => {
          await refresh()
          window.location.hash = '#/app/regalos'
        }}
      />
    )
  } else if (!account && !me) {
    if (hash.startsWith('#/registro')) screen = <Register onIn={refresh} />
    else if (hash.startsWith('#/entrar')) screen = <Enter onIn={refresh} />
    else if (hash.startsWith('#/nuevo')) screen = <Register onIn={refresh} />
    else screen = <Home />
  } else if (account && hash.startsWith('#/nuevo')) {
    screen = (
      <Create
        account={account}
        onIn={async () => {
          nextHash.current = '#/app/organizar'
          await refresh()
          window.location.hash = '#/app/organizar'
        }}
      />
    )
  } else if (account && hash.startsWith('#/cuenta/ajustes')) {
    screen = <Settings account={account} onChanged={refresh} onOut={logout} />
  } else if (account && (hash.startsWith('#/cuenta') || !me)) {
    screen = <Hub account={account} onOpen={refresh} onOut={logout} />
  } else if (!me || !hash.startsWith('#/app/')) {
    screen = <div className="boot"><span>Cargando…</span></div>
  } else {
    const page = hash.startsWith('#/app/persona') ? 'persona' : hash.startsWith('#/app/organizar') ? 'organizar' : 'regalos'
    screen = page === 'organizar' && !me.person.organizer
      ? <div className="boot"><span>Cargando…</span></div>
      : (
        <SessionContext.Provider value={{ me, account, refresh, logout }}>
          <Shell page={page}>
            {page === 'regalos' ? <Wishlist /> : null}
            {page === 'persona' ? <Match /> : null}
            {page === 'organizar' ? <Organize /> : null}
          </Shell>
        </SessionContext.Provider>
      )
  }

  return (
    <div className="stage">
      <div key={route} className="view">{screen}</div>
    </div>
  )
}

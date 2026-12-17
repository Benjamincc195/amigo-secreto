import { createContext, useContext } from 'react'
import type { Me } from './types'

export type SessionValue = {
  me: Me
  refresh: () => Promise<void>
  logout: () => Promise<void>
}

export const SessionContext = createContext<SessionValue | null>(null)

export function useSession() {
  const value = useContext(SessionContext)
  if (!value) throw new Error('No hay sesión')
  return value
}

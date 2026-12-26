import { createContext } from 'react'
import type { ConnectionState, LiveMatch } from './types'

export interface LiveMatchContextValue {
  match: LiveMatch | null
  connection: ConnectionState
  error: string | null
}

export const LiveMatchContext = createContext<LiveMatchContextValue | null>(null)

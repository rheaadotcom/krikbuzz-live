import { createContext } from 'react'
import type { RealtimeEvent } from './contract'
import type { ConnectionState, LiveMatch } from './types'

export interface LiveMatchContextValue {
  match: LiveMatch | null
  connection: ConnectionState
  error: string | null
  events?: RealtimeEvent[]
}

export const LiveMatchContext = createContext<LiveMatchContextValue | null>(null)

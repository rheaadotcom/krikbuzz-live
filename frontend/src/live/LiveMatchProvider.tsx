import { useEffect, useState, type ReactNode } from 'react'
import { createMatchClient } from './contract'
import { createOfflineDemo } from './fallback'
import { LiveMatchContext } from './LiveMatchContext'
import type {
  ApiResponse,
  ConnectionState,
  LiveMatch,
} from './types'

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '')
const socketUrl = import.meta.env.VITE_SOCKET_URL || apiBaseUrl || undefined

function isNewer(candidate: LiveMatch, current: LiveMatch): boolean {
  return candidate.runId > current.runId
    || (candidate.runId === current.runId && candidate.revision >= current.revision)
}

export function LiveMatchProvider({ children, matchId = 'demo' }: {
  children: ReactNode
  matchId?: string
}) {
  const [match, setMatch] = useState<LiveMatch>(() => createOfflineDemo())
  const [connection, setConnection] = useState<ConnectionState>('connecting')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    let socket: WebSocket | undefined
    let retry: number | undefined
    let since = 0
    let delay = 1000
    const acceptSnapshot = (snapshot: LiveMatch) => {
      since = Math.max(since, snapshot.revision)
      setMatch(current => isNewer(snapshot, current) ? snapshot : current)
    }
    void fetch(`${apiBaseUrl}/api/matches/${encodeURIComponent(matchId)}`, {
      signal: controller.signal,
    }).then(async response => {
      if (!response.ok) throw new Error(`Match API returned ${response.status}`)
      return await response.json() as ApiResponse<LiveMatch>
    }).then(({ data }) => acceptSnapshot(data)).catch(reason => {
      if (controller.signal.aborted) return
      const message = reason instanceof Error ? reason.message : 'Match API request failed'
      console.warn('Using the offline demo match because the live API is unavailable.', message)
      setError(message)
      setConnection(current => current === 'connected' ? current : 'offline')
    })

    function connect() {
      const stream = createMatchClient(socketUrl || window.location.origin).match(matchId).connect(since)
      socket = stream
      stream.onmessage = event => {
        if (controller.signal.aborted) return
        try {
          const { type, data } = JSON.parse(event.data)
          if (['match:snapshot', 'score:update', 'innings:complete', 'match:complete'].includes(type)) {
            acceptSnapshot(data)
            setConnection('connected')
            setError(null)
            delay = 1000
          }
        } catch {
          stream.close()
        }
      }
      stream.onclose = () => {
        if (controller.signal.aborted) return
        setConnection(delay >= 4000 ? 'offline' : 'reconnecting')
        setError('Match connection interrupted')
        retry = window.setTimeout(connect, delay)
        delay = Math.min(delay * 2, 15000)
      }
    }
    const start = window.setTimeout(connect, 0)
    return () => {
      controller.abort()
      window.clearTimeout(start)
      window.clearTimeout(retry)
      socket?.close()
    }
  }, [matchId])

  return <LiveMatchContext.Provider value={{ match, connection, error }}>
    {children}
  </LiveMatchContext.Provider>
}

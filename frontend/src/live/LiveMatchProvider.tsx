import { useEffect, useState, type ReactNode } from 'react'
import { io } from 'socket.io-client'
import { createOfflineDemo } from './fallback'
import { LiveMatchContext } from './LiveMatchContext'
import type {
  ApiResponse,
  BallDelivery,
  CommentaryEntry,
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
    const socket = io(socketUrl, { autoConnect: false })
    let offlineTimer: number | undefined

    const setOfflineAfterDelay = () => {
      if (offlineTimer !== undefined) window.clearTimeout(offlineTimer)
      offlineTimer = window.setTimeout(() => {
        if (!socket.connected) setConnection('offline')
      }, 5_000)
    }
    const acceptSnapshot = (snapshot: LiveMatch) => {
      setMatch(current => isNewer(snapshot, current) ? snapshot : current)
    }
    const acceptBall = (delivery: BallDelivery) => {
      setMatch(current => {
        if (current.deliveries.some(ball => ball.id === delivery.id)) return current
        return { ...current, deliveries: [...current.deliveries, delivery].slice(-120) }
      })
    }
    const acceptCommentary = (entry: CommentaryEntry) => {
      setMatch(current => {
        if (current.commentary.some(comment => comment.id === entry.id)) return current
        return { ...current, commentary: [...current.commentary, entry].slice(-120) }
      })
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

    socket.on('connect', () => {
      if (offlineTimer !== undefined) window.clearTimeout(offlineTimer)
      setError(null)
      setConnection('connected')
      socket.emit('match:join', { matchId })
    })
    socket.on('disconnect', reason => {
      setConnection('reconnecting')
      setError(reason)
      setOfflineAfterDelay()
      if (reason === 'io server disconnect') socket.connect()
    })
    socket.on('connect_error', connectError => {
      setError(connectError.message)
      setConnection('reconnecting')
      setOfflineAfterDelay()
    })
    socket.on('match:snapshot', acceptSnapshot)
    socket.on('score:update', acceptSnapshot)
    socket.on('ball:update', acceptBall)
    socket.on('commentary:update', acceptCommentary)
    socket.on('innings:complete', acceptSnapshot)
    socket.on('match:complete', acceptSnapshot)
    socket.on('match:error', (matchError: { message?: string }) => {
      setError(matchError.message ?? 'The match subscription failed')
    })
    socket.connect()

    return () => {
      controller.abort()
      if (offlineTimer !== undefined) window.clearTimeout(offlineTimer)
      socket.emit('match:leave', { matchId })
      socket.removeAllListeners()
      socket.disconnect()
    }
  }, [matchId])

  return <LiveMatchContext.Provider value={{ match, connection, error }}>
    {children}
  </LiveMatchContext.Provider>
}

import { useEffect, useState, type ReactNode } from 'react'
import { createMatchClient } from './contract'
import type { RealtimeEvent } from './contract'
import { LiveMatchContext } from './LiveMatchContext'
import { latestSnapshot } from './match'
import type { ConnectionState, LiveMatch } from './types'

const apiOrigin = import.meta.env.VITE_API_BASE_URL || window.location.origin
const socketOrigin = import.meta.env.VITE_SOCKET_URL || apiOrigin

export function LiveMatchProvider({ children, matchId = 'demo' }: {
  children: ReactNode
  matchId?: string
}) {
  const [match, setMatch] = useState<LiveMatch | null>(null)
  const [connection, setConnection] = useState<ConnectionState>('connecting')
  const [error, setError] = useState<string | null>(null)
  const [events, setEvents] = useState<RealtimeEvent[]>([])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let current: LiveMatch | null = null
    let socket: WebSocket | undefined
    let retry: number | undefined
    let watchdog: number | undefined
    let delay = 1000

    function accept(snapshot: LiveMatch) {
      current = latestSnapshot(current, snapshot, matchId)
      setMatch(current)
    }

    void createMatchClient(apiOrigin).match(matchId).snapshot(signal)
      .then(({ data }) => { if (!signal.aborted) accept(data) })
      .catch(() => {
        if (signal.aborted || current) return
        setError('Waiting for the simulator')
        setConnection('offline')
      })

    function reconnect() {
      window.clearTimeout(watchdog)
      window.clearTimeout(retry)
      setConnection(!navigator.onLine || delay >= 4000 ? 'offline' : 'reconnecting')
      setError('Match connection interrupted')
      if (!navigator.onLine) return
      retry = window.setTimeout(connect, delay)
      delay = Math.min(delay * 2, 15000)
    }

    function connect() {
      if (signal.aborted) return
      window.clearTimeout(retry)
      if (!navigator.onLine) return reconnect()
      let stream: WebSocket
      try {
        stream = createMatchClient(socketOrigin).match(matchId).connect(current?.revision ?? 0)
      } catch {
        reconnect()
        return
      }
      socket = stream
      // A broken connection may stop delivering updates without dispatching close.
      function armWatchdog() {
        window.clearTimeout(watchdog)
        watchdog = window.setTimeout(() => stream.close(), 30000)
      }
      armWatchdog()
      stream.onmessage = event => {
        if (signal.aborted || stream !== socket) return
        try {
          const { type, data } = JSON.parse(event.data) as { type: string; data: unknown }
          if (['match:snapshot', 'score:update', 'innings:complete', 'match:complete'].includes(type)) {
            // The server sends an authoritative current-run snapshot on every commit.
            // Replayed ball:update messages are already included in that snapshot.
            accept(data as LiveMatch)
            setConnection('connected')
            setError(null)
            delay = 1000
            armWatchdog()
          } else if (type === 'commentary:updated' && current) {
            const commentary = data as { delivery?: LiveMatch['deliveries'][number] }
            const delivery = commentary.delivery
            if (!delivery?.sequence) return
            const updated: LiveMatch = {
              ...current,
              deliveries: current.deliveries.map(ball => ball.sequence === delivery.sequence ? delivery : ball),
              commentary: current.commentary.map(entry => entry.sequence === delivery.sequence
                ? { ...entry, text: delivery.commentary } : entry),
            }
            current = updated
            setMatch(updated)
            setConnection('connected')
            setError(null)
            armWatchdog()
          } else if ([
            'prediction:window', 'prediction:settled', 'leaderboard:updated', 'chat:message', 'chat:moderation',
          ].includes(type)) {
            const id = Date.now() + Math.random()
            const realtime = { id, type, data } as RealtimeEvent
            setEvents(previous => [...previous.slice(-99), realtime])
            setConnection('connected')
            setError(null)
            armWatchdog()
          }
        } catch {
          stream.close()
        }
      }
      stream.onclose = () => {
        if (!signal.aborted && stream === socket) reconnect()
      }
    }
    function offline() {
      socket?.close()
      socket = undefined
      reconnect()
    }
    function online() {
      setConnection('reconnecting')
      socket?.close()
      connect()
    }
    window.addEventListener('online', online)
    window.addEventListener('offline', offline)
    retry = window.setTimeout(connect, 0)
    return () => {
      controller.abort()
      window.clearTimeout(retry)
      window.clearTimeout(watchdog)
      window.removeEventListener('online', online)
      window.removeEventListener('offline', offline)
      socket?.close()
    }
  }, [matchId])

  return <LiveMatchContext.Provider value={{ match, connection, error, events }}>
    {children}
  </LiveMatchContext.Provider>
}

import type { Server } from 'node:http'
import type { Logger } from 'pino'
import { WebSocket, WebSocketServer } from 'ws'
import type { MatchService } from '../services/matchService.js'

export function createSocketServer(server: Server, matches: MatchService, logger: Logger, origin: string) {
  const sockets = new WebSocketServer({ server, path: '/ws', maxPayload: 1024,
    verifyClient: (info: { origin: string }) => !info.origin || info.origin === origin })
  sockets.on('connection', (socket, request) => {
    const params = new URL(request.url!, 'http://localhost').searchParams
    const id = params.get('matchId') ?? ''
    const since = params.get('since') ?? '0'
    const match = matches.getMatch(id)
    socket.on('error', () => logger.warn('WebSocket connection error'))
    if (!match || !/^\d+$/.test(since) || !Number.isSafeInteger(Number(since))) {
      socket.close(1008, 'Invalid match or cursor')
      return
    }
    const send = (type: string, data: unknown) => {
      if (socket.readyState !== WebSocket.OPEN) return
      if (socket.bufferedAmount > 1000000) return socket.terminate()
      socket.send(JSON.stringify({ type, data }))
    }
    send('match:snapshot', match)
    for (const ball of match.deliveries) {
      if (ball.sequence > Number(since)) send('ball:update', ball)
    }
    const unsubscribe = matches.subscribe(update => {
      if (update.match.id !== id) return
      if (update.type === 'delivery') {
        send('ball:update', update.delivery)
        send('commentary:update', update.match.commentary.at(-1))
        send('score:update', update.match)
      } else if (update.type === 'commentary-updated') {
        send('commentary:updated', {
          runId: update.delivery.runId,
          revision: update.delivery.sequence,
          sequence: update.delivery.sequence,
          commentary: update.delivery.commentary,
          delivery: update.delivery,
        })
      } else if (update.type === 'prediction-window' || update.type === 'prediction-settled' ||
        update.type === 'leaderboard-updated' || update.type === 'chat-message' ||
        update.type === 'chat-moderation') {
        const eventNames = {
          'prediction-window': 'prediction:window',
          'prediction-settled': 'prediction:settled',
          'leaderboard-updated': 'leaderboard:updated',
          'chat-message': 'chat:message',
          'chat-moderation': 'chat:moderation',
        } as const
        send(eventNames[update.type], update.data)
      } else {
        send(update.type === 'reset' ? 'match:snapshot' :
          update.type === 'innings-complete' ? 'innings:complete' : 'match:complete', update.match)
      }
    })
    socket.once('close', unsubscribe)
  })
  return sockets
}

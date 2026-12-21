import type { Server as HttpServer } from 'node:http'
import { Server } from 'socket.io'
import { z } from 'zod'
import type { Logger } from 'pino'
import type { MatchService, MatchUpdate } from '../services/matchService.js'

const joinPayload = z.object({ matchId: z.string().min(1).max(64) })

function roomName(matchId: string): string {
  return `match:${matchId}`
}

export function createSocketServer(
  httpServer: HttpServer,
  matches: MatchService,
  logger: Logger,
  clientOrigins: string,
): Server {
  const io = new Server(httpServer, {
    cors: {
      origin: clientOrigins.split(',').map(origin => origin.trim()).filter(Boolean),
      methods: ['GET', 'POST'],
    },
  })

  io.on('connection', socket => {
    logger.info({ socketId: socket.id }, 'socket_connected')

    socket.on('match:join', (payload: unknown) => {
      const parsed = joinPayload.safeParse(payload)
      if (!parsed.success) {
        socket.emit('match:error', { code: 'INVALID_MATCH_ID', message: 'A valid match ID is required.' })
        return
      }
      const match = matches.getMatch(parsed.data.matchId)
      if (!match) {
        socket.emit('match:error', { code: 'MATCH_NOT_FOUND', message: 'No match exists with that ID.' })
        return
      }
      socket.join(roomName(match.id))
      socket.emit('match:snapshot', match)
    })

    socket.on('match:leave', (payload: unknown) => {
      const parsed = joinPayload.safeParse(payload)
      if (parsed.success) void socket.leave(roomName(parsed.data.matchId))
    })

    socket.on('disconnect', reason => {
      logger.info({ socketId: socket.id, reason }, 'socket_disconnected')
    })
  })

  const unsubscribe = matches.subscribe(update => publishUpdate(io, update))
  io.once('close', unsubscribe)
  return io
}

function publishUpdate(io: Server, update: MatchUpdate): void {
  const room = roomName(update.match.id)
  if (update.type === 'reset') {
    io.to(room).emit('match:snapshot', update.match)
    return
  }
  if (update.type === 'delivery') {
    io.to(room).emit('ball:update', update.delivery)
    io.to(room).emit('score:update', update.match)
    io.to(room).emit('commentary:update', update.match.commentary.at(-1))
    return
  }
  if (update.type === 'innings-complete') {
    io.to(room).emit('innings:complete', update.match)
    return
  }
  io.to(room).emit('match:complete', update.match)
}

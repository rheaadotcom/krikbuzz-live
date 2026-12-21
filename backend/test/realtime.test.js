import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { io as createClient } from 'socket.io-client'
import { createApp } from '../dist/app.js'
import { createSocketServer } from '../dist/realtime/socketServer.js'
import { MatchService } from '../dist/services/matchService.js'
import { MemoryEventStore } from '../dist/services/memoryEventStore.js'
import { createLogger } from '../dist/utils/logger.js'

test('match rooms receive snapshots, updates, and one delivery after a reconnect', async t => {
  const logger = createLogger('silent')
  const matches = new MatchService(new MemoryEventStore(), logger)
  await matches.initialize()
  const server = createServer(createApp(matches, logger, 'http://localhost:5173'))
  const io = createSocketServer(server, matches, logger, 'http://localhost:5173')
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const client = createClient(`http://127.0.0.1:${address.port}`, {
    autoConnect: false,
    reconnection: false,
    transports: ['websocket'],
  })

  t.after(async () => {
    client.disconnect()
    matches.stop()
    await new Promise(resolve => io.close(resolve))
  })

  const connected = once(client, 'connect')
  client.connect()
  await connected
  const initialSnapshot = once(client, 'match:snapshot')
  client.emit('match:join', { matchId: 'demo' })
  const [snapshot] = await initialSnapshot
  assert.equal(snapshot.id, 'demo')
  assert.equal(snapshot.revision, 0)

  const firstBall = once(client, 'ball:update')
  const firstScore = once(client, 'score:update')
  matches.advance('four')
  const [delivery] = await firstBall
  const [score] = await firstScore
  assert.equal(delivery.kind, 'four')
  assert.equal(score.innings[0].runs, 4)

  client.disconnect()
  const reconnected = once(client, 'connect')
  client.connect()
  await reconnected
  const refreshedSnapshot = once(client, 'match:snapshot')
  client.emit('match:join', { matchId: 'demo' })
  await refreshedSnapshot

  const secondSnapshot = once(client, 'match:snapshot')
  client.emit('match:join', { matchId: 'demo' })
  await secondSnapshot
  let receivedBalls = 0
  client.on('ball:update', () => receivedBalls++)
  const secondScore = once(client, 'score:update')
  matches.advance('single')
  await secondScore
  await new Promise(resolve => setTimeout(resolve, 25))
  assert.equal(receivedBalls, 1)
})

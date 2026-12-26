import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { createSocketServer } from '../dist/realtime/socketServer.js'
import { MatchService } from '../dist/services/matchService.js'
import { MemoryEventStore } from '../dist/services/memoryEventStore.js'
import { createLogger } from '../dist/utils/logger.js'

test('native WebSocket sends snapshots, live updates and exclusive cursor replay', { timeout: 10000 }, async t => {
  const logger = createLogger('silent')
  const matches = new MatchService(new MemoryEventStore(), logger)
  const server = createServer()
  const sockets = createSocketServer(server, matches, logger, 'http://localhost:5173')
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    for (const client of sockets.clients) client.terminate()
    sockets.close()
    server.close()
  })
  const connect = since => new WebSocket(`ws://127.0.0.1:${server.address().port}/ws?matchId=demo&since=${since}`)
  const wait = (client, type) => new Promise(resolve => {
    client.addEventListener('message', ({data}) => {
      const event = JSON.parse(data)
      if (event.type === type) resolve(event.data)
    })
  })
  const first = connect(0)
  assert.equal((await wait(first, 'match:snapshot')).revision, 0)
  const score = wait(first, 'score:update')
  const predictionWindow = wait(first, 'prediction:window')
  await matches.advance('four')
  assert.equal((await score).innings[0].runs, 4)
  assert.equal((await predictionWindow).eligibleOver, 2)
  first.close()
  await matches.advance('dot')
  const next = connect(1)
  assert.equal((await wait(next, 'ball:update')).sequence, 2)
  const chat = wait(next, 'chat:message')
  matches.publish('chat-message', { id: 'moderated-message' })
  assert.deepEqual(await chat, { id: 'moderated-message' })
  next.close()
})

import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { createApp } from '../dist/app.js'
import { MatchService } from '../dist/services/matchService.js'
import { MemoryEventStore } from '../dist/services/memoryEventStore.js'
import { createSocketServer } from '../dist/realtime/socketServer.js'
import { createLogger } from '../dist/utils/logger.js'

test('REST endpoints return the consistent data envelope and 404 for unknown matches', async t => {
  const logger = createLogger('silent')
  const matches = new MatchService(new MemoryEventStore(), logger)
  await matches.initialize()
  const server = createServer(createApp(matches, logger, 'http://localhost:5173'))
  const io = createSocketServer(server, matches, logger, 'http://localhost:5173')
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const origin = `http://127.0.0.1:${address.port}`

  t.after(async () => {
    matches.stop()
    io.close()
    await new Promise(resolve => server.close(resolve))
  })

  const endpoints = [
    ['/api/health', data => assert.equal(data.status, 'ok')],
    ['/api/matches', data => assert.equal(data[0].id, 'demo')],
    ['/api/matches/demo', data => assert.equal(data.id, 'demo')],
    ['/api/matches/demo/scorecard', data => assert.equal(data.innings.length, 1)],
    ['/api/matches/demo/balls', data => assert.ok(Array.isArray(data))],
    ['/api/matches/demo/commentary', data => assert.ok(Array.isArray(data))],
  ]
  for (const [path, assertData] of endpoints) {
    const response = await fetch(origin + path)
    assert.equal(response.status, 200, path)
    const body = await response.json()
    assert.ok(body.data, path)
    assertData(body.data)
  }

  const missing = await fetch(origin + '/api/matches/unknown')
  assert.equal(missing.status, 404)
  assert.deepEqual(await missing.json(), {
    error: { code: 'MATCH_NOT_FOUND', message: 'No match exists with that ID.' },
  })
  const invalid = await fetch(origin + '/api/matches/Demo')
  assert.equal(invalid.status, 400)
  assert.equal((await invalid.json()).error.code, 'INVALID_MATCH_ID')
})

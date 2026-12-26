import assert from 'node:assert/strict'
import test from 'node:test'
import { MatchService } from '../dist/services/matchService.js'
import { MemoryEventStore } from '../dist/services/memoryEventStore.js'
import { createLogger } from '../dist/utils/logger.js'

const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))

test('simulation emits at its configured interval and creates unique deliveries', async t => {
  const service = new MatchService(new MemoryEventStore(), createLogger('silent'), 20)
  t.after(() => service.stop())
  service.start()
  await delay(220)
  service.stop()

  const balls = service.getBalls('demo')
  assert.ok(balls.length >= 3)
  assert.equal(new Set(balls.map(ball => ball.id)).size, balls.length)
})

test('completed demo automatically restarts with a new run ID', async t => {
  const service = new MatchService(new MemoryEventStore(), createLogger('silent'), 10_000, 20)
  t.after(() => service.stop())
  const firstRunId = service.getMatch('demo').runId
  service.start()
  for (let ball = 0; ball < 120; ball++) await service.advance('dot')
  await service.advance('single')
  assert.equal(service.getMatch('demo').status, 'complete')

  await delay(50)
  assert.equal(service.getMatch('demo').status, 'live')
  assert.ok(service.getMatch('demo').runId > firstRunId)
  service.stop()
})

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

test('shutdown waits for an in-flight simulation write and schedules no more deliveries', async t => {
  let entered, finish
  const started = new Promise(resolve => { entered = resolve })
  const commit = new Promise(resolve => { finish = resolve })
  const store = { persistDelivery: async () => { entered(); await commit } }
  const service = new MatchService(store, createLogger('silent'), 5)
  t.after(() => { finish(); return service.stop() })
  service.start()
  await started
  let stopped = false
  const shutdown = service.stop().then(() => { stopped = true })
  await delay(20)
  assert.equal(stopped, false)
  assert.equal(service.isRunning, false)
  finish()
  await shutdown
  assert.equal(service.getBalls('demo').length, 1)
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

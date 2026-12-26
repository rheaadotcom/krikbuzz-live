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

test('a manual advance cannot overlap a tick, and a failed tick retries without skipping a sequence', { timeout: 5000 }, async t => {
  const store = new MemoryEventStore()
  const persist = store.persistDelivery.bind(store)
  let attempts = 0
  let entered, release
  const writing = new Promise(resolve => { entered = resolve })
  const resume = new Promise(resolve => { release = resolve })
  store.persistDelivery = async (match, ball) => {
    attempts++
    if (attempts === 1) throw Object.assign(new Error('interrupted'), { code: 'P1017' })
    entered()
    await resume
    await persist(match, ball)
  }
  const game = new MatchService(store, createLogger('silent'), 5, 50, () => 0)
  await game.initialize()
  t.after(() => { release(); return game.stop() })
  const events = []
  const published = new Promise(resolve => game.subscribe(event => { events.push(event); resolve() }))
  game.start()
  game.start()
  await writing
  await delay(25)
  assert.equal(attempts, 2)
  assert.equal(await game.advance('six'), null)
  assert.equal(events.length, 0)
  release()
  await published
  await game.stop()
  assert.deepEqual(events.filter(event => event.type === 'delivery').map(event => event.delivery.sequence), [1])
  assert.equal(store.deliveries[0].kind, 'dot')
})

test('lost acknowledgement recovers the committed score before accepting another delivery', async () => {
  const store = new MemoryEventStore()
  const persist = store.persistDelivery.bind(store)
  const service = new MatchService(store, createLogger('silent'))
  await service.initialize()
  store.persistDelivery = async (match, ball) => {
    await persist(match, ball)
    throw Object.assign(new Error('lost response'), { code: 'P1017' })
  }
  await assert.rejects(service.advance('four'), /lost response/)
  assert.equal(service.getMatch('demo').revision, 0)
  store.persistDelivery = persist
  assert.equal(await service.advance('six'), null)
  assert.equal(service.getMatch('demo').innings[0].runs, 4)
  assert.equal((await service.advance('dot')).sequence, 2)
  assert.deepEqual(store.deliveries.map(d => d.kind), ['four', 'dot'])
})

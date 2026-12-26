import assert from 'node:assert/strict'
import test from 'node:test'
import { PrismaEventStore } from '../dist/services/prismaEventStore.js'
import { MatchService } from '../dist/services/matchService.js'
import { createDemoMatch, applyDelivery } from '../dist/services/matchEngine.js'
import { createLogger } from '../dist/utils/logger.js'

test('repeated initialization preserves play and an over settles once including extras', async () => {
  let saved
  const results = []
  const balls = []
  const tx = {
    match: {
      findUnique: () => saved,
      create: ({ data }) => {
        assert.equal(saved, undefined, 'existing matches must never be recreated')
        assert.equal(data.id, 'demo')
        const players = data.players.createMany.data
        assert.equal(new Set(players.map(p => p.id)).size, 22)
        assert.equal(players.length, 22)
        assert.equal(data.innings.create.number, 1)
        assert.equal(data.innings.create.runId, data.runId)
        saved = data
      },
      update: ({ where, data }) => {
        assert.equal(where.revision, saved.revision)
        saved = data
      },
    },
    innings: { upsert() {} },
    ball: { create: ({ data }) => balls.push(data) },
    prediction: { findMany: () => [{ id: 'p1', bucket: 'MID' }] },
    predictionResult: { createMany: ({ data }) => results.push(...data) },
  }
  let transactions = 0
  const store = new PrismaEventStore({
    match: tx.match,
    $transaction: fn => { transactions++; return fn(tx) },
  })
  const game = await store.initialize(createDemoMatch())
  for (const kind of ['four', 'single', 'wide', 'dot', 'dot', 'dot', 'dot']) {
    await store.persistDelivery(game, applyDelivery(game, kind).delivery)
  }
  assert.equal(balls.length, 7)
  assert.equal(balls[6].commentary.create.text, game.commentary[6].text)
  assert.deepEqual(results, [{ predictionId: 'p1', correct: true, actualRuns: 6, points: 10 }])
  assert.deepEqual(await store.initialize(createDemoMatch()), game)
  assert.equal(transactions, balls.length, 'only deliveries need interactive transactions')
})

test('a concurrent initializer reuses the committed snapshot and propagates unrelated failures', async () => {
  const winner = createDemoMatch(1)
  let saved = null
  const conflict = Object.assign(new Error(), { code: 'P2002' })
  const match = {
    findUnique: () => saved,
    create: () => { saved = { snapshot: winner }; throw conflict },
  }
  const store = new PrismaEventStore({ match })
  assert.deepEqual(await store.initialize(createDemoMatch(2)), winner)
  saved = null
  match.create = () => { throw conflict }
  await assert.rejects(store.initialize(createDemoMatch()), conflict)
  match.create = () => { throw new Error('failed write') }
  await assert.rejects(store.initialize(createDemoMatch()), /failed write/)
})

test('failed writes do not update scores, consume sequence numbers or publish', async () => {
  const service = new MatchService({ persistDelivery: async () => { throw new Error('transaction failed') } },
    createLogger('silent'))
  const events = []
  service.subscribe(event => events.push(event))
  await assert.rejects(service.advance('four'), /transaction failed/)
  assert.equal(service.getMatch('demo').revision, 0)
  assert.equal(events.length, 0)
})

test('sequence is match-wide across innings and includes illegal deliveries', () => {
  const match = createDemoMatch()
  applyDelivery(match, 'wide')
  for (let i = 0; i < 120; i++) applyDelivery(match, 'dot')
  assert.equal(applyDelivery(match, 'single').delivery.sequence, 122)
})

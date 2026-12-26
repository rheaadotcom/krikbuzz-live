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
      create: ({ data }) => { saved = data },
      update: ({ where, data }) => {
        assert.equal(where.revision, saved.revision)
        saved = data
      },
    },
    innings: { upsert() {} },
    player: { createMany: ({ data }) => assert.equal(data.length, 22) },
    ball: { create: ({ data }) => balls.push(data) },
    prediction: { findMany: () => [{ id: 'p1', bucket: 'MID' }] },
    predictionResult: { createMany: ({ data }) => results.push(...data) },
  }
  const store = new PrismaEventStore({ $transaction: fn => fn(tx) })
  const game = await store.initialize(createDemoMatch())
  for (const kind of ['four', 'single', 'wide', 'dot', 'dot', 'dot', 'dot']) {
    await store.persistDelivery(game, applyDelivery(game, kind).delivery)
  }
  assert.equal(balls.length, 7)
  assert.equal(balls[6].commentary.create.text, game.commentary[6].text)
  assert.deepEqual(results, [{ predictionId: 'p1', correct: true, actualRuns: 6, points: 10 }])
  assert.deepEqual(await store.initialize(createDemoMatch()), game)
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

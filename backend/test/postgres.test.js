import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { once } from 'node:events'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { createApp } from '../dist/app.js'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../dist/generated/prisma/client.js'
import { prepareDatabase } from '../dist/services/database.js'
import { replayDeliveries } from '../dist/services/matchEngine.js'
import { MatchService } from '../dist/services/matchService.js'
import { PrismaEventStore } from '../dist/services/prismaEventStore.js'
import { createLogger } from '../dist/utils/logger.js'

const logger = createLogger('silent')
const migration = name => readFile(new URL('../prisma/migrations/' + name + '/migration.sql', import.meta.url), 'utf8')

test('isolated PostgreSQL migrates old scores, rolls back, restores and serves ordered cross-cycle history', { timeout: 60000 }, async t => {
  // Never read a database URL from the environment for this test.
  const engine = await PGlite.create()
  const sockets = new PGLiteSocketServer({ db: engine, host: '127.0.0.1', port: 0 })
  await sockets.start()
  // PGlite has one physical Postgres session. Queue competing writes at the pool.
  const adapter = new PrismaPg({ connectionString: 'postgresql://postgres@' + sockets.getServerConn() + '/postgres', max: 1 })
  const db = new PrismaClient({ adapter, transactionOptions: { maxWait: 30000, timeout: 60000 } })
  t.after(async () => {
    await db.$disconnect()
    await sockets.stop()
    await engine.close()
  })
  await engine.exec(await migration('20261226000000_neon_init'))
  await engine.exec(`
    INSERT INTO "Match" (id, format, status, "runId", snapshot, "updatedAt")
      VALUES ('legacy','T20','live',1,'{}',now());
    INSERT INTO "Player" (id, "matchId", name, team, "updatedAt")
      VALUES ('a','legacy','A','IND',now()), ('b','legacy','B','AUS',now());
    INSERT INTO "Innings" ("matchId","runId",number,"battingTeam","bowlingTeam","updatedAt")
      VALUES ('legacy',1,1,'IND','AUS',now());
    INSERT INTO "Ball" VALUES
      ('old1','legacy',1,1,1,1,1,'wide','a','b',0,1,1,false,0,now(),now(),now()),
      ('old2','legacy',1,1,2,1,1,'wicket','a','b',0,0,0,true,1,now(),now(),now());
  `)
  await engine.exec(await migration('20261226010000_delivery_score'))
  await engine.exec(await migration('20261226190000_phase5_ai'))
  await engine.exec(await migration('20261226190000_phase6_fan'))
  await engine.exec(await migration('20261227000000_security_hardening'))
  await prepareDatabase(db, logger)
  const old = await db.ball.findUniqueOrThrow({ where: { id: 'old2' } })
  assert.deepEqual(old.scoreAfter, { runs: 1, legalBalls: 1, wickets: 1 })

  const store = new PrismaEventStore(db)
  const first = new MatchService(store, logger, 60000, 10)
  const other = new MatchService(new PrismaEventStore(db), logger)
  await first.initialize()
  await other.initialize()
  const events = []
  first.subscribe(event => events.push(event.type))
  const contenders = await Promise.all([first.advance('wide'), other.advance('wide')])
  assert.equal(contenders.filter(Boolean).length, 1)
  assert.deepEqual(first.getMatch('demo'), other.getMatch('demo'))
  assert.equal(await db.ball.count({ where: { matchId: 'demo' } }), 1)
  assert.equal(await db.player.count({ where: { matchId: 'demo' } }), 22)
  for (let i = 0; i < 10; i++) await first.advance('wicket')
  // Fail the final insert on a first-ball finish and check every write rolls back.
  await engine.exec('ALTER TABLE "Commentary" ADD CONSTRAINT fail_write CHECK (false) NOT VALID')
  const published = events.length
  await assert.rejects(first.advance('six'))
  assert.equal(events.length, published)
  assert.equal((await db.match.findUniqueOrThrow({ where: { id: 'demo' } })).revision, 11)
  assert.equal(await db.ball.count({ where: { matchId: 'demo' } }), 11)
  assert.equal((await db.innings.findFirstOrThrow({ where: { matchId: 'demo', number: 2 } })).runs, 0)
  await engine.exec('ALTER TABLE "Commentary" DROP CONSTRAINT fail_write')
  await first.advance('double')
  const final = first.getMatch('demo')
  assert.equal(final.status, 'complete')
  assert.equal(final.revision, 12)
  assert.deepEqual(replayDeliveries(final.runId, await store.history('demo', 0)), final)

  // A fresh service and repository must hydrate entirely from the persisted snapshot.
  const resumed = new MatchService(new PrismaEventStore(db), logger, 60000, 10)
  await resumed.initialize()
  assert.deepEqual(resumed.getMatch('demo'), final)
  const fan = await db.user.create({ data: {
    name: 'Test', email: 'pick@example.invalid', passwordHash: 'x'.repeat(60),
  } })
  const stalePick = await db.prediction.create({ data: {
    userId: fan.id,
    matchId: 'demo', runId: BigInt(final.runId), innings: 1, over: 20, bucket: 'LOW',
  } })
  const reset = new Promise(resolve => resumed.subscribe(update => {
    if (update.type === 'reset') resolve()
  }))
  t.after(() => resumed.stop())
  resumed.start()
  await reset
  await resumed.stop()
  assert.equal((await db.prediction.findUniqueOrThrow({ where: { id: stalePick.id } })).status, 'cancelled')
  const next = await resumed.advance('six')
  assert.equal(next.sequence, 13)
  assert.equal(next.runId, final.runId + 1)
  assert.deepEqual(next.scoreAfter, { runs: 6, wickets: 0, legalBalls: 1 })
  const server = createApp(resumed, logger, 'http://localhost:5173').listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port + '/api/matches/demo/balls?since='
  const response = await fetch(url + 10)
  assert.equal(response.status, 200)
  const { data } = await response.json()
  assert.deepEqual(data.map(b => [b.sequence, b.seq]), [[11, 11], [12, 12], [13, 13]])
  assert.deepEqual(data.at(-1), next)
  assert.equal((await (await fetch(url + 0)).json()).data.length, 13)
  assert.deepEqual((await (await fetch(url + 13)).json()).data, [])

  const pick = await db.prediction.create({ data: {
    userId: fan.id, matchId: 'demo', runId: BigInt(next.runId), innings: 1, over: 1, bucket: 'MID',
  } })
  for (const kind of ['wide', 'single', 'dot', 'dot', 'dot', 'dot']) await resumed.advance(kind)
  const [result] = await db.predictionResult.findMany({ where: { predictionId: pick.id } })
  assert.equal(result.actualRuns, 8)
  assert.equal(result.correct, true)
  assert.equal(result.points, 10)
  assert.equal((await db.prediction.findUniqueOrThrow({ where: { id: pick.id } })).status, 'settled')
  assert.equal(await db.predictionResult.count(), 1)
  assert.deepEqual(await store.initialize(final), resumed.getMatch('demo'))
  const later = await store.history('demo', final.revision)
  assert.deepEqual(replayDeliveries(next.runId, later, final.revision), resumed.getMatch('demo'))
})

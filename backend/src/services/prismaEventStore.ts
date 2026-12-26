import { Prisma, type PrismaClient } from '../generated/prisma/client.js'
import type { BallDelivery, InningsState, MatchState } from '../types/match.js'
import type { EventStore } from './eventStore.js'
import { replayDeliveries } from './matchEngine.js'

function matchData(match: MatchState) {
  return {
    format: match.format, status: match.status, revision: match.revision,
    runId: BigInt(match.runId), snapshot: JSON.parse(JSON.stringify(match)) as Prisma.InputJsonValue,
  }
}

function inningsData(innings: InningsState) {
  const { battingTeam, bowlingTeam, runs, wickets, legalBalls, completed, target } = innings
  return { battingTeam, bowlingTeam, runs, wickets, legalBalls, completed, target, extras: innings.extras.total }
}

function settleOver(match: MatchState, ball: BallDelivery) {
  const runs = match.deliveries.reduce((sum, d) =>
    d.innings === ball.innings && d.overNumber === ball.overNumber ? sum + d.totalRuns : sum, 0)
  const bucket = runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+'
  return Prisma.sql`
    WITH eligible AS (
      SELECT id, bucket FROM "Prediction"
      WHERE "matchId" = ${match.id} AND "runId" = ${BigInt(match.runId)}
        AND innings = ${ball.innings} AND "over" = ${ball.overNumber} AND status = 'pending'
      FOR UPDATE
    ), results AS (
      INSERT INTO "PredictionResult" ("predictionId", "actualRuns", correct, points, "updatedAt")
      SELECT id, ${runs}, bucket::text = ${bucket},
        CASE WHEN bucket::text = ${bucket} THEN 10 ELSE 0 END, now()
      FROM eligible
      ON CONFLICT ("predictionId") DO NOTHING
      RETURNING "predictionId"
    ), settled AS (
      UPDATE "Prediction" SET status = 'settled', "updatedAt" = now()
      WHERE id IN (SELECT id FROM eligible) AND status = 'pending'
      RETURNING id
    )
    SELECT count(*) FROM settled
  `
}

async function recordInnings(tx: Prisma.TransactionClient, match: MatchState, innings: InningsState) {
  const key = { matchId: match.id, runId: BigInt(match.runId), number: innings.number }
  const data = inningsData(innings)
  await tx.innings.upsert({
    where: { matchId_runId_number: key }, create: { ...key, ...data }, update: data, select: { number: true },
  })
}

export class PrismaEventStore implements EventStore {
  readonly mode = 'neon'
  private upgradeSnapshot = false
  constructor(private readonly db: PrismaClient) {}

  private restore(snapshot: Prisma.JsonValue): MatchState {
    const match = snapshot as unknown as MatchState
    // Upgrade pre-Phase 4 snapshots on their next successful write.
    this.upgradeSnapshot = match.remainingBalls === undefined
    return this.upgradeSnapshot
      ? replayDeliveries(match.runId, match.deliveries, match.revision - match.deliveries.length)
      : match
  }

  async initialize(match: MatchState) {
    const read = () => this.db.match.findUnique({
      where: { id: match.id }, select: { snapshot: true },
    })
    const existing = await read()
    if (existing) return this.restore(existing.snapshot)

    const first = match.innings[0]
    const players = (team: string, roster: { playerId: string; playerName: string }[]) =>
      roster.map(({ playerId, playerName }) => ({ id: playerId, name: playerName, team }))
    try {
      // One atomic nested write. No interactive transaction or separate roster commits.
      await this.db.match.create({
        data: {
          id: match.id, ...matchData(match),
          players: { createMany: { data: [
            ...players(first.battingTeam, first.batting), ...players(first.bowlingTeam, first.bowling),
          ] } },
          innings: { create: { runId: BigInt(match.runId), number: first.number, ...inningsData(first) } },
        },
        select: { id: true },
      })
      return match
    } catch (error) {
      // A concurrent seed/server may have committed the same match after our read.
      if (error instanceof Error && 'code' in error && error.code === 'P2002') {
        const winner = await read()
        if (winner) return this.restore(winner.snapshot)
      }
      throw error
    }
  }

  async history(matchId: string, since: number): Promise<BallDelivery[]> {
    // The (matchId, sequence) unique index spans cycles. Join names and commentary in one read.
    type Row = Omit<BallDelivery, 'runId' | 'occurredAt'> & { runId: bigint; occurredAt: Date }
    const rows = await this.db.$queryRaw<Row[]>`
      SELECT b.id, b."matchId", b."runId", b.innings, b.sequence, b.sequence AS seq,
             b."overNumber", b."ballNumber", b."batterId", bat.name AS "batterName",
             b."bowlerId", bowl.name AS "bowlerName", b.kind, b."batterRuns", b.extras,
             b."totalRuns", b.legal, b.wickets, b."scoreAfter", b."occurredAt", c.text AS commentary
      FROM "Ball" b
      JOIN "Player" bat ON bat."matchId" = b."matchId" AND bat.id = b."batterId"
      JOIN "Player" bowl ON bowl."matchId" = b."matchId" AND bowl.id = b."bowlerId"
      JOIN "Commentary" c ON c."ballId" = b.id
      WHERE b."matchId" = ${matchId} AND b.sequence > ${since}
      ORDER BY b.sequence ASC
    `
    return rows.map(row => ({ ...row, runId: Number(row.runId), occurredAt: row.occurredAt.toISOString() }))
  }

  async reset(match: MatchState, previousRun: number) {
    await this.db.$transaction(async tx => {
      await tx.prediction.updateMany({
        where: { matchId: match.id, runId: BigInt(previousRun), status: 'pending' },
        data: { status: 'cancelled' },
      })
      await tx.match.update({
        where: { id: match.id, runId: BigInt(previousRun), status: 'complete' }, data: matchData(match),
        select: { id: true },
      })
      await recordInnings(tx, match, match.innings[0])
    })
  }

  async persistDelivery(match: MatchState, ball: BallDelivery) {
    const runId = BigInt(match.runId)
    const innings = match.innings[ball.innings - 1]
    const frames = match.innings.slice(ball.innings - 1).map(frame => ({ number: frame.number, ...inningsData(frame) }))
    const closing = innings.completed || (ball.legal && ball.ballNumber === 6)
    const settlement = closing ? settleOver(match, ball) : null
    // The revision predicate guarantees that the stored arrays are the exact
    // prefix of this cycle. Append in PostgreSQL instead of uploading them again.
    const score = { ...match, deliveries: undefined, commentary: undefined }
    const snapshot = this.upgradeSnapshot
      ? Prisma.sql`${JSON.stringify(match)}::jsonb`
      : Prisma.sql`${JSON.stringify(score)}::jsonb || jsonb_build_object(
          'deliveries', (snapshot->'deliveries') || ${JSON.stringify([ball])}::jsonb,
          'commentary', (snapshot->'commentary') || ${JSON.stringify(match.commentary.slice(-1))}::jsonb
        )`
    // PostgreSQL executes this whole statement atomically. Every insert depends on
    // the winning revision update. Ordinary deliveries cost a single round trip.
    const append = Prisma.sql`
      WITH advanced AS (
        UPDATE "Match" SET revision = ${ball.sequence}, status = ${match.status},
          snapshot = ${snapshot}, "updatedAt" = now()
        WHERE id = ${match.id} AND "runId" = ${runId}
          AND revision = ${ball.sequence - 1} AND status = 'live'
        RETURNING id, "runId"
      ), frames AS (
        INSERT INTO "Innings" ("matchId", "runId", number, "battingTeam", "bowlingTeam",
          runs, wickets, "legalBalls", extras, completed, target, "updatedAt")
        SELECT a.id, a."runId", f.*, now() FROM advanced a
        CROSS JOIN jsonb_to_recordset(${JSON.stringify(frames)}::jsonb) AS f(
          number int, "battingTeam" text, "bowlingTeam" text, runs int, wickets int,
          "legalBalls" int, extras int, completed boolean, target int)
        ON CONFLICT ("matchId", "runId", number) DO UPDATE SET
          runs = excluded.runs, wickets = excluded.wickets, "legalBalls" = excluded."legalBalls",
          extras = excluded.extras, completed = excluded.completed, "updatedAt" = now()
      ), delivery AS (
        INSERT INTO "Ball" (id, "matchId", "runId", innings, sequence, "overNumber", "ballNumber",
          kind, "batterId", "bowlerId", "batterRuns", extras, "totalRuns", legal, wickets,
          "scoreAfter", "occurredAt", "updatedAt")
        SELECT ${ball.id}, a.id, a."runId", ${ball.innings}, ${ball.sequence}, ${ball.overNumber},
          ${ball.ballNumber}, ${ball.kind}, ${ball.batterId}, ${ball.bowlerId}, ${ball.batterRuns},
          ${ball.extras}, ${ball.totalRuns}, ${ball.legal}, ${ball.wickets},
          ${JSON.stringify(ball.scoreAfter)}::jsonb, ${new Date(ball.occurredAt)}, now()
        FROM advanced a RETURNING id
      )
      INSERT INTO "Commentary" (id, "ballId", text, "updatedAt")
      SELECT id, id, ${ball.commentary}, now() FROM delivery
    `
    const write = async (tx: Prisma.TransactionClient) => {
      if (await tx.$executeRaw(append) !== 1) {
        throw Object.assign(new Error('Stale match revision'), { code: 'P2025' })
      }
    }
    if (settlement || match.status === 'complete') {
      // The prediction route serializes against the Match update. A fresh statement
      // snapshot inside this transaction sees any pick committed before the ball.
      await this.db.$transaction(async tx => {
        await write(tx)
        if (settlement) await tx.$executeRaw(settlement)
        if (match.status === 'complete') {
          await tx.prediction.updateMany({
            where: { matchId: match.id, runId, status: 'pending' },
            data: { status: 'cancelled' },
          })
        }
      })
    } else {
      await write(this.db)
    }
    this.upgradeSnapshot = false
  }

  async updateCommentary(matchId: string, runId: number, sequence: number, text: string,
    provider: string, model: string): Promise<boolean> {
    const result = await this.db.commentary.updateMany({
      where: {
        ball: { matchId, runId: BigInt(runId), sequence },
        aiEnhanced: false,
      },
      data: { text, aiEnhanced: true, aiProvider: provider, aiModel: model },
    })
    return result.count === 1
  }
}

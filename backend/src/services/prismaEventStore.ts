import type { Prisma, PrismaClient } from '../generated/prisma/client.js'
import type { BallDelivery, InningsState, MatchState } from '../types/match.js'
import type { EventStore } from './eventStore.js'
import { replayDeliveries } from './matchEngine.js'

function restore(snapshot: Prisma.JsonValue): MatchState {
  const match = snapshot as unknown as MatchState
  // Upgrade pre-Phase 4 snapshots without creating a new run or changing stored cursors.
  if (match.remainingBalls === undefined) {
    return replayDeliveries(match.runId, match.deliveries, match.revision - match.deliveries.length)
  }
  return match
}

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

async function recordInnings(tx: Prisma.TransactionClient, match: MatchState, innings: InningsState) {
  const key = { matchId: match.id, runId: BigInt(match.runId), number: innings.number }
  const data = inningsData(innings)
  await tx.innings.upsert({
    where: { matchId_runId_number: key }, create: { ...key, ...data }, update: data, select: { number: true },
  })
}

export class PrismaEventStore implements EventStore {
  readonly mode = 'neon'
  constructor(private readonly db: PrismaClient) {}

  async initialize(match: MatchState) {
    const read = () => this.db.match.findUnique({
      where: { id: match.id }, select: { snapshot: true },
    })
    const existing = await read()
    if (existing) return restore(existing.snapshot)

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
        if (winner) return restore(winner.snapshot)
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
      await tx.match.update({
        where: { id: match.id, runId: BigInt(previousRun), status: 'complete' }, data: matchData(match),
        select: { id: true },
      })
      await recordInnings(tx, match, match.innings[0])
    })
  }

  async persistDelivery(match: MatchState, ball: BallDelivery) {
    const data = matchData(match)
    await this.db.$transaction(async tx => {
      const runId = BigInt(match.runId)
      // Compare-and-set prevents a stale simulator from overwriting committed play.
      await tx.match.update({
        where: { id: match.id, runId, revision: ball.sequence - 1, status: 'live' }, data,
        select: { id: true },
      })
      const innings = match.innings[ball.innings - 1]
      await recordInnings(tx, match, innings)
      if (match.inningsNumber !== innings.number) await recordInnings(tx, match, match.innings.at(-1)!)
      const { id, matchId, sequence, overNumber, ballNumber, kind, batterId, bowlerId,
        batterRuns, extras, totalRuns, legal, wickets, occurredAt } = ball
      await tx.ball.create({ select: { id: true }, data: {
        id, matchId, runId, innings: ball.innings, sequence, overNumber, ballNumber,
        kind, batterId, bowlerId, batterRuns, extras, totalRuns, legal, wickets,
        scoreAfter: ball.scoreAfter, occurredAt: new Date(occurredAt), commentary: { create: { id, text: ball.commentary } },
      } })
      if (innings.completed || (legal && ballNumber === 6)) {
        const picks = await tx.prediction.findMany({
          where: { matchId, runId, innings: ball.innings, over: overNumber },
          select: { id: true, bucket: true },
        })
        const actualRuns = match.deliveries.reduce((sum, d) =>
          d.innings === ball.innings && d.overNumber === overNumber ? sum + d.totalRuns : sum, 0)
        const bucket = actualRuns <= 5 ? 'LOW' : actualRuns <= 10 ? 'MID' : 'HIGH'
        if (picks.length) await tx.predictionResult.createMany({
          data: picks.map(pick => ({ predictionId: pick.id, actualRuns,
            correct: pick.bucket === bucket, points: pick.bucket === bucket ? 10 : 0 })),
        })
      }
    })
  }
}

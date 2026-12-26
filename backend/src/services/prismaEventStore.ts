import type { Prisma, PrismaClient } from '../generated/prisma/client.js'
import type { BallDelivery, InningsState, MatchState } from '../types/match.js'
import type { EventStore } from './eventStore.js'

function matchData(match: MatchState) {
  return {
    format: match.format, status: match.status, revision: match.revision,
    runId: BigInt(match.runId), snapshot: JSON.parse(JSON.stringify(match)) as Prisma.InputJsonValue,
  }
}

async function recordInnings(tx: Prisma.TransactionClient, match: MatchState, innings: InningsState) {
  const key = { matchId: match.id, runId: BigInt(match.runId), number: innings.number }
  const { battingTeam, bowlingTeam, runs, wickets, legalBalls, completed, target } = innings
  const data = { battingTeam, bowlingTeam, runs, wickets, legalBalls, completed, target, extras: innings.extras.total }
  await tx.innings.upsert({
    where: { matchId_runId_number: key }, create: { ...key, ...data }, update: data,
  })
}

export class PrismaEventStore implements EventStore {
  readonly mode = 'neon'
  constructor(private readonly db: PrismaClient) {}

  initialize(match: MatchState) {
    return this.db.$transaction(async tx => {
      const existing = await tx.match.findUnique({ where: { id: match.id } })
      if (existing) return existing.snapshot as unknown as MatchState
      await tx.match.create({ data: { id: match.id, ...matchData(match) } })
      const first = match.innings[0]
      const players = (team: string, roster: {playerId: string, playerName: string}[]) =>
        roster.map(({playerId, playerName}) => ({id: playerId, matchId: match.id, name: playerName, team}))
      await tx.player.createMany({ data: [
        ...players(first.battingTeam, first.batting), ...players(first.bowlingTeam, first.bowling),
      ] })
      await recordInnings(tx, match, first)
      return match
    })
  }

  async reset(match: MatchState, previousRun: number) {
    await this.db.$transaction(async tx => {
      await tx.match.update({
        where: { id: match.id, runId: BigInt(previousRun), status: 'complete' }, data: matchData(match),
      })
      await recordInnings(tx, match, match.innings[0])
    })
  }

  async persistDelivery(match: MatchState, ball: BallDelivery) {
    await this.db.$transaction(async tx => {
      const runId = BigInt(match.runId)
      // Compare-and-set prevents a stale simulator from overwriting committed play.
      await tx.match.update({
        where: { id: match.id, runId, revision: ball.sequence - 1 }, data: matchData(match),
      })
      const innings = match.innings[ball.innings - 1]
      await recordInnings(tx, match, innings)
      if (match.inningsNumber !== innings.number) await recordInnings(tx, match, match.innings.at(-1)!)
      const { id, matchId, sequence, overNumber, ballNumber, kind, batterId, bowlerId,
        batterRuns, extras, totalRuns, legal, wickets, occurredAt } = ball
      await tx.ball.create({ data: {
        id, matchId, runId, innings: ball.innings, sequence, overNumber, ballNumber,
        kind, batterId, bowlerId, batterRuns, extras, totalRuns, legal, wickets,
        occurredAt: new Date(occurredAt), commentary: { create: { id, text: ball.commentary } },
      } })
      if (innings.completed || (legal && ballNumber === 6)) {
        const picks = await tx.prediction.findMany({
          where: { matchId, runId, innings: ball.innings, over: overNumber },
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

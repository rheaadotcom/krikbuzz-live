import type { BallDelivery, ConnectionState, LiveMatch } from './types'

export const connectionLabel: Record<ConnectionState, string> = {
  connecting: 'Connecting…', connected: 'Connected', reconnecting: 'Reconnecting…', offline: 'Offline',
}

export function overs(legalBalls: number) {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`
}

export function deliveryLabel(delivery: BallDelivery) {
  if (delivery.kind === 'wicket') return 'W'
  if (delivery.kind === 'wide') return 'WD'
  if (delivery.kind === 'no-ball') return 'NB'
  return String(delivery.totalRuns)
}

export function currentBalls(match: LiveMatch) {
  return match.deliveries.filter(ball => ball.innings === match.inningsNumber)
}

// REST and socket messages can arrive out of order. A reset changes runId before
// the first new delivery increments the match-wide revision.
export function latestSnapshot(current: LiveMatch | null, next: LiveMatch, matchId: string) {
  if (next?.id !== matchId || !Number.isSafeInteger(next.runId) || !Number.isSafeInteger(next.revision)
    || !Array.isArray(next.innings) || !next.innings[next.inningsNumber - 1]
    || !Array.isArray(next.deliveries)) throw new Error('Invalid simulator snapshot')
  if (current && (next.runId < current.runId || next.revision < current.revision
    || (next.runId === current.runId && next.revision === current.revision))) return current
  return next
}

// Group by over number, since wides and no-balls repeat the ball number.
export function summarizeOvers(balls: BallDelivery[]) {
  const rows: { bowlerId: string; runs: number; legal: number; total: number; rate?: number }[] = []
  for (const ball of balls) {
    const i = ball.overNumber - 1
    const row = rows[i] ??= { bowlerId: ball.bowlerId, runs: 0, legal: 0, total: 0 }
    row.runs += ball.totalRuns
    if (ball.legal) row.legal++
    const { runs, legalBalls } = ball.scoreAfter
    row.total = runs
    row.rate = legalBalls ? Number((runs * 6 / legalBalls).toFixed(2)) : undefined
  }
  return rows
}

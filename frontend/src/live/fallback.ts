import { demo } from '../demo'
import type * as Live from './types'
import type { CommentaryEntry, TeamCode } from './types'

// Historical Phase 2 fixture only. The connected UI never substitutes a scripted score.
type BallDelivery = Omit<Live.BallDelivery, 'seq' | 'scoreAfter'>
type InningsState = Omit<Live.InningsState, 'fallOfWickets' | 'freeHit'>
type LiveMatch = Omit<Live.LiveMatch, 'innings' | 'deliveries' | 'remainingRuns' | 'remainingBalls'>
  & { innings: InningsState[]; deliveries: BallDelivery[] }

const teams: LiveMatch['teams'] = [
  { code: 'IND', name: 'India' },
  { code: 'AUS', name: 'Australia' },
]

function playerId(team: TeamCode, name: string): string {
  return `${team}-${name.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')}`
}

function fallbackInnings(
  number: number,
  battingTeam: TeamCode,
  bowlingTeam: TeamCode,
  runs: number,
  wickets: number,
  legalBalls: number,
  target: number | null,
  batters: Array<[string, number, number, boolean]>,
  bowler: [string, number, number, number],
): InningsState {
  const batting = batters.map(([playerName, batterRuns, ballsFaced, isOut]) => ({
    playerId: playerId(battingTeam, playerName),
    playerName,
    runs: batterRuns,
    ballsFaced,
    fours: 0,
    sixes: 0,
    strikeRate: ballsFaced === 0 ? 0 : (batterRuns * 100) / ballsFaced,
    isOut,
    dismissal: isOut ? 'caught' : null,
  }))
  const bowlingName = bowler[0]
  const bowling = [{
    playerId: playerId(bowlingTeam, bowlingName),
    playerName: bowlingName,
    legalBalls: bowler[1],
    runsConceded: bowler[2],
    economy: bowler[1] === 0 ? 0 : (bowler[2] * 6) / bowler[1],
    wickets: bowler[3],
    wides: 0,
    noBalls: 0,
  }]
  return {
    number,
    battingTeam,
    bowlingTeam,
    runs,
    wickets,
    legalBalls,
    target,
    completed: number === 1,
    extras: { total: 0, wides: 0, noBalls: 0 },
    strikerId: batting.find(batter => !batter.isOut)?.playerId ?? null,
    nonStrikerId: batting.find((batter, index) => !batter.isOut && index > 0)?.playerId ?? null,
    currentBowlerId: bowling[0].playerId,
    batting,
    bowling,
  }
}

export function createOfflineDemo(): LiveMatch {
  const india = fallbackInnings(2, 'IND', 'AUS', 156, 3, 98, 185,
    [['Rohit Sharma', 70, 38, false], ['Virat Kohli', 51, 34, false], ['Suryakumar Yadav', 24, 17, true],
      ['Hardik Pandya', 11, 9, true], ['Rishabh Pant', 0, 0, true]],
    ['Mitchell Starc', 18, 30, 2])
  const australia = fallbackInnings(1, 'AUS', 'IND', 184, 6, 120, null,
    [['David Warner', 71, 40, true], ['Travis Head', 54, 29, true], ['Glenn Maxwell', 37, 22, true],
      ['Steve Smith', 22, 16, true], ['Marcus Stoinis', 0, 0, true], ['Mitchell Marsh', 0, 0, true]],
    ['Jasprit Bumrah', 24, 31, 2])
  const deliveries = demo.deliveries.map((outcome, index): BallDelivery => {
    const batterRuns = outcome === 'W' ? 0 : Number(outcome)
    const sequence = 93 + index
    const legalBallBefore = 98 - 6 + index
    const overNumber = Math.floor(legalBallBefore / 6) + 1
    const ballNumber = (legalBallBefore % 6) + 1
    return {
      id: `offline-demo-${sequence}`,
      matchId: 'demo',
      runId: 1,
      innings: 2,
      sequence,
      overNumber,
      ballNumber,
      batterId: india.strikerId ?? '',
      batterName: 'Rohit Sharma',
      bowlerId: australia.bowling[0].playerId,
      bowlerName: australia.bowling[0].playerName,
      kind: outcome === 'W' ? 'wicket' : batterRuns === 0 ? 'dot' : batterRuns === 4 ? 'four' : batterRuns === 6 ? 'six' : 'single',
      batterRuns,
      extras: 0,
      totalRuns: batterRuns,
      legal: true,
      wickets: outcome === 'W' ? 1 : 0,
      commentary: `Demo fallback: ${outcome === 'W' ? 'wicket' : batterRuns === 0 ? 'dot ball' : `${batterRuns} run${batterRuns === 1 ? '' : 's'}`}.`,
      occurredAt: new Date().toISOString(),
    }
  })
  const commentary: CommentaryEntry[] = deliveries.map(delivery => ({
    id: delivery.id,
    matchId: delivery.matchId,
    runId: delivery.runId,
    innings: delivery.innings,
    sequence: delivery.sequence,
    kind: delivery.kind,
    text: delivery.commentary,
    occurredAt: delivery.occurredAt,
  }))
  return {
    id: 'demo',
    runId: 1,
    format: 'T20',
    status: 'live',
    inningsNumber: 2,
    teams,
    innings: [australia, india],
    deliveries,
    commentary,
    revision: 0,
    result: null,
    summary: demo.summary,
    currentRunRate: demo.runRate,
    requiredRunRate: '7.91',
    target: 185,
  }
}

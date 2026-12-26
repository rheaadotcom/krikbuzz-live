import type {
  BallDelivery,
  BatterScore,
  CommentaryEntry,
  DeliveryKind,
  InningsState,
  MatchState,
  TeamCode,
} from '../types/match.js'
import type { CommentaryProvider } from './ai/interfaces.js'
import { RuleBasedCommentary } from './ai/ruleBasedCommentary.js'

const lineups: Record<TeamCode, string[]> = {
  IND: [
    'Rohit Sharma', 'Shubman Gill', 'Virat Kohli', 'Suryakumar Yadav', 'Hardik Pandya',
    'Ravindra Jadeja', 'Rishabh Pant', 'Jasprit Bumrah', 'Kuldeep Yadav', 'Mohammed Siraj',
    'Mohammed Shami',
  ],
  AUS: [
    'David Warner', 'Travis Head', 'Mitchell Marsh', 'Steve Smith', 'Glenn Maxwell',
    'Marcus Stoinis', 'Alex Carey', 'Pat Cummins', 'Mitchell Starc', 'Adam Zampa',
    'Josh Hazlewood',
  ],
}

const bowlingOrder: Record<TeamCode, string[]> = {
  IND: [
    'Jasprit Bumrah', 'Mohammed Siraj', 'Mohammed Shami', 'Ravindra Jadeja',
    'Kuldeep Yadav', 'Hardik Pandya', 'Rishabh Pant', 'Rohit Sharma',
    'Virat Kohli', 'Shubman Gill', 'Suryakumar Yadav',
  ],
  AUS: [
    'Mitchell Starc', 'Pat Cummins', 'Josh Hazlewood', 'Adam Zampa',
    'Marcus Stoinis', 'Mitchell Marsh', 'Glenn Maxwell', 'Steve Smith',
    'Travis Head', 'Alex Carey', 'David Warner',
  ],
}

const outcomes: Array<[DeliveryKind, number]> = [
  ['dot', 27],
  ['single', 32],
  ['double', 8],
  ['triple', 1],
  ['four', 16],
  ['six', 8],
  ['wicket', 5],
  ['wide', 2],
  ['no-ball', 1],
]

const defaultCommentary = new RuleBasedCommentary()

function playerId(team: TeamCode, name: string): string {
  return `${team}-${name.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')}`
}

function createInnings(
  number: number,
  battingTeam: TeamCode,
  bowlingTeam: TeamCode,
  target: number | null,
): InningsState {
  const batting = lineups[battingTeam].map((playerName): BatterScore => ({
    playerId: playerId(battingTeam, playerName),
    playerName,
    runs: 0,
    ballsFaced: 0,
    fours: 0,
    sixes: 0,
    strikeRate: 0,
    isOut: false,
    dismissal: null,
  }))
  const bowling = bowlingOrder[bowlingTeam].map(playerName => ({
    playerId: playerId(bowlingTeam, playerName),
    playerName,
    legalBalls: 0,
    runsConceded: 0,
    economy: 0,
    wickets: 0,
    wides: 0,
    noBalls: 0,
  }))

  return {
    number,
    battingTeam,
    bowlingTeam,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    target,
    completed: false,
    extras: { total: 0, wides: 0, noBalls: 0 },
    strikerId: batting[0].playerId,
    nonStrikerId: batting[1].playerId,
    currentBowlerId: bowling[0].playerId,
    batting,
    bowling,
  }
}

export function createDemoMatch(runId = Date.now()): MatchState {
  const teams: MatchState['teams'] = [
    { code: 'IND', name: 'India' },
    { code: 'AUS', name: 'Australia' },
  ]
  const state: MatchState = {
    id: 'demo',
    runId,
    format: 'T20',
    status: 'live',
    inningsNumber: 1,
    teams,
    innings: [createInnings(1, 'IND', 'AUS', null)],
    deliveries: [],
    commentary: [],
    revision: 0,
    result: null,
    summary: '',
    currentRunRate: '0.00',
    requiredRunRate: null,
    target: null,
  }
  refreshSummary(state)
  return state
}

export function chooseOutcome(random = Math.random): DeliveryKind {
  let value = random() * 100
  for (const [kind, weight] of outcomes) {
    value -= weight
    if (value < 0) return kind
  }
  return 'dot'
}

function rotateStrike(innings: InningsState): void {
  const striker = innings.strikerId
  innings.strikerId = innings.nonStrikerId
  innings.nonStrikerId = striker
}

function findCurrentBatter(innings: InningsState): BatterScore {
  const batter = innings.batting.find(({ playerId: id }) => id === innings.strikerId)
  if (!batter || batter.isOut) throw new Error('The active striker is not available')
  return batter
}

function inningsSummary(state: MatchState, innings: InningsState): string {
  const overs = `${Math.floor(innings.legalBalls / 6)}.${innings.legalBalls % 6}`
  if (state.status === 'complete') return state.result ?? 'Match complete.'
  if (innings.target !== null) {
    const needed = Math.max(innings.target - innings.runs, 0)
    const remaining = Math.max(120 - innings.legalBalls, 0)
    return `${state.teams.find(team => team.code === innings.battingTeam)?.name} need ${needed} runs from ${remaining} balls.`
  }
  return `${state.teams.find(team => team.code === innings.battingTeam)?.name} ${innings.runs}/${innings.wickets} after ${overs} overs.`
}

function refreshSummary(state: MatchState): void {
  const innings = state.innings.at(-1)!
  state.target = innings.target
  state.currentRunRate = innings.legalBalls === 0
    ? '0.00'
    : ((innings.runs * 6) / innings.legalBalls).toFixed(2)
  if (innings.target === null) {
    state.requiredRunRate = null
  } else {
    const required = Math.max(innings.target - innings.runs, 0)
    const remaining = 120 - innings.legalBalls
    state.requiredRunRate = remaining > 0
      ? ((required * 6) / remaining).toFixed(2)
      : required === 0 ? '0.00' : null
  }
  state.summary = inningsSummary(state, innings)
}

function finishMatch(state: MatchState, innings: InningsState): void {
  innings.completed = true
  state.status = 'complete'
  if (innings.number === 1) {
    state.result = `${state.teams[0].name} win by ${innings.runs} runs`
    return
  }
  const firstInnings = state.innings[0]
  if (innings.runs >= (innings.target ?? Infinity)) {
    const wicketsRemaining = 10 - innings.wickets
    state.result = `${state.teams.find(team => team.code === innings.battingTeam)?.name} win by ${wicketsRemaining} wickets`
  } else if (innings.runs === firstInnings.runs) {
    state.result = 'Match tied'
  } else {
    state.result = `${state.teams.find(team => team.code === firstInnings.battingTeam)?.name} win by ${firstInnings.runs - innings.runs} runs`
  }
}

export interface DeliveryResult {
  delivery: BallDelivery
  commentary: CommentaryEntry
  inningsCompleted: boolean
  matchCompleted: boolean
}

export function applyDelivery(
  state: MatchState,
  kind: DeliveryKind,
  occurredAt = new Date(),
  commentaryProvider: CommentaryProvider = defaultCommentary,
): DeliveryResult {
  if (state.status !== 'live') throw new Error('Cannot add a delivery to a completed match')
  const innings = state.innings.at(-1)!
  if (innings.completed || innings.legalBalls >= 120 || innings.wickets >= 10) {
    throw new Error('Cannot add a delivery to a completed innings')
  }

  const batter = findCurrentBatter(innings)
  const bowler = innings.bowling.find(({ playerId: id }) => id === innings.currentBowlerId)
  if (!bowler) throw new Error('The active bowler is not available')

  const overNumber = Math.floor(innings.legalBalls / 6) + 1
  const ballNumber = innings.legalBalls % 6 + 1
  const legal = kind !== 'wide' && kind !== 'no-ball'
  const batterRuns = ({
    dot: 0,
    single: 1,
    double: 2,
    triple: 3,
    four: 4,
    six: 6,
    wicket: 0,
    wide: 0,
    'no-ball': 0,
  } satisfies Record<DeliveryKind, number>)[kind]
  const extras = kind === 'wide' || kind === 'no-ball' ? 1 : 0
  const wickets = kind === 'wicket' ? 1 : 0
  const totalRuns = batterRuns + extras
  const sequence = state.revision + 1

  batter.runs += batterRuns
  if (kind !== 'wide') batter.ballsFaced++
  if (kind === 'four') batter.fours++
  if (kind === 'six') batter.sixes++
  innings.runs += totalRuns
  innings.extras.total += extras
  if (kind === 'wide') innings.extras.wides++
  if (kind === 'no-ball') innings.extras.noBalls++

  bowler.runsConceded += totalRuns
  if (kind === 'wide') bowler.wides++
  if (kind === 'no-ball') bowler.noBalls++
  if (legal) {
    innings.legalBalls++
    bowler.legalBalls++
  }
  batter.strikeRate = batter.ballsFaced === 0 ? 0 : (batter.runs * 100) / batter.ballsFaced
  bowler.economy = bowler.legalBalls === 0 ? 0 : (bowler.runsConceded * 6) / bowler.legalBalls

  if (wickets > 0) {
    batter.isOut = true
    batter.dismissal = `b ${bowler.playerName}`
    innings.wickets++
    bowler.wickets++
    innings.strikerId = innings.batting.find(({ isOut, playerId: id }) =>
      !isOut && id !== innings.nonStrikerId)?.playerId ?? null
  } else if (batterRuns % 2 === 1) {
    rotateStrike(innings)
  }

  if (legal && innings.legalBalls % 6 === 0) {
    if (wickets === 0 && innings.strikerId && innings.nonStrikerId) rotateStrike(innings)
    const nextBowler = innings.bowling[innings.legalBalls / 6 % innings.bowling.length]
    innings.currentBowlerId = nextBowler.playerId
  }

  const delivery: BallDelivery = {
    id: `${state.id}-${state.runId}-${innings.number}-${sequence}`,
    matchId: state.id,
    runId: state.runId,
    innings: innings.number,
    sequence,
    overNumber,
    ballNumber,
    batterId: batter.playerId,
    batterName: batter.playerName,
    bowlerId: bowler.playerId,
    bowlerName: bowler.playerName,
    kind,
    batterRuns,
    extras,
    totalRuns,
    legal,
    wickets,
    commentary: '',
    occurredAt: occurredAt.toISOString(),
  }
  delivery.commentary = commentaryProvider.generate({
    batterName: batter.playerName,
    bowlerName: bowler.playerName,
    kind,
    batterRuns,
    totalRuns,
    wickets: innings.wickets,
    overNumber,
    ballNumber,
  })

  const commentary: CommentaryEntry = {
    id: delivery.id,
    matchId: state.id,
    runId: state.runId,
    innings: innings.number,
    sequence,
    kind,
    text: delivery.commentary,
    occurredAt: delivery.occurredAt,
  }
  state.deliveries.push(delivery)
  state.commentary.push(commentary)
  state.revision++

  let matchCompleted = false
  if (innings.target !== null && innings.runs >= innings.target) {
    finishMatch(state, innings)
    matchCompleted = true
  } else if (innings.wickets >= 10 || innings.legalBalls >= 120) {
    innings.completed = true
    if (innings.number === 1) {
      const target = innings.runs + 1
      const next = createInnings(2, 'AUS', 'IND', target)
      state.innings.push(next)
      state.inningsNumber = 2
    } else {
      finishMatch(state, innings)
      matchCompleted = true
    }
  }

  refreshSummary(state)
  return {
    delivery,
    commentary,
    inningsCompleted: innings.completed,
    matchCompleted,
  }
}

export function createNextOutcome(state: MatchState, random = Math.random): DeliveryKind {
  if (state.status !== 'live') return 'dot'
  return chooseOutcome(random)
}

export function scorecardOvers(legalBalls: number): string {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`
}

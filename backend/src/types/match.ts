export type TeamCode = 'IND' | 'AUS'

export type DeliveryKind =
  | 'dot'
  | 'single'
  | 'double'
  | 'triple'
  | 'four'
  | 'six'
  | 'wicket'
  | 'wide'
  | 'no-ball'

export interface Team {
  code: TeamCode
  name: string
}

export interface BatterScore {
  playerId: string
  playerName: string
  runs: number
  ballsFaced: number
  fours: number
  sixes: number
  strikeRate: number
  isOut: boolean
  dismissal: string | null
}

export interface BowlerScore {
  playerId: string
  playerName: string
  legalBalls: number
  runsConceded: number
  economy: number
  wickets: number
  wides: number
  noBalls: number
}

export interface InningsState {
  number: number
  battingTeam: TeamCode
  bowlingTeam: TeamCode
  runs: number
  wickets: number
  legalBalls: number
  target: number | null
  completed: boolean
  freeHit: boolean
  fallOfWickets: Array<{
    sequence: number
    batterId: string
    batterName: string
    wicket: number
    runs: number
    legalBalls: number
  }>
  extras: {
    total: number
    wides: number
    noBalls: number
  }
  strikerId: string | null
  nonStrikerId: string | null
  currentBowlerId: string
  batting: BatterScore[]
  bowling: BowlerScore[]
}

export interface BallDelivery {
  id: string
  matchId: string
  runId: number
  innings: number
  sequence: number
  seq: number
  scoreAfter: { runs: number; wickets: number; legalBalls: number }
  overNumber: number
  ballNumber: number
  batterId: string
  batterName: string
  bowlerId: string
  bowlerName: string
  kind: DeliveryKind
  batterRuns: number
  extras: number
  totalRuns: number
  legal: boolean
  wickets: number
  commentary: string
  occurredAt: string
  aiEnhanced?: boolean
}

export interface CommentaryEntry {
  id: string
  matchId: string
  runId: number
  innings: number
  sequence: number
  kind: DeliveryKind
  text: string
  occurredAt: string
}

export interface MatchState {
  id: string
  runId: number
  format: 'T20'
  status: 'live' | 'complete'
  inningsNumber: number
  teams: [Team, Team]
  innings: InningsState[]
  deliveries: BallDelivery[]
  commentary: CommentaryEntry[]
  revision: number
  result: string | null
  summary: string
  currentRunRate: string
  requiredRunRate: string | null
  remainingRuns: number | null
  remainingBalls: number
  target: number | null
}

export interface MatchSummary {
  id: string
  teams: [Team, Team]
  format: 'T20'
  status: MatchState['status']
  inningsNumber: number
  runs: number
  wickets: number
  overs: string
  summary: string
  updatedAt: string
}

export interface ApiSuccess<T> {
  data: T
}

export interface ApiFailure {
  error: {
    code: string
    message: string
  }
}

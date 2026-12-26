import type { BallDelivery, MatchState } from '../types/match.js'

export interface EventStore {
  readonly mode: 'memory' | 'neon'
  initialize(match: MatchState): Promise<MatchState>
  history(matchId: string, since: number): Promise<BallDelivery[]>
  reset(match: MatchState, previousRun: number): Promise<void>
  persistDelivery(match: MatchState, delivery: BallDelivery): Promise<void>
  updateCommentary?(matchId: string, runId: number, sequence: number, text: string, provider: string, model: string): Promise<boolean>
}

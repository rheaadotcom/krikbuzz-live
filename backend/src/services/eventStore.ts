import type { BallDelivery, MatchState } from '../types/match.js'

export interface EventStore {
  readonly mode: 'memory' | 'neon'
  initialize(match: MatchState): Promise<void | MatchState>
  reset?(match: MatchState, previousRun: number): Promise<void>
  persistDelivery(match: MatchState, delivery: BallDelivery): Promise<void>
}

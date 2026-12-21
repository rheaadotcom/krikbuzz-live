import type { BallDelivery, MatchState } from '../types/match.js'

export interface EventStore {
  readonly mode: 'memory' | 'supabase'
  initialize(match: MatchState): Promise<void>
  persistDelivery(match: MatchState, delivery: BallDelivery): Promise<void>
}

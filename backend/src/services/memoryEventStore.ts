import type { BallDelivery, MatchState } from '../types/match.js'
import type { EventStore } from './eventStore.js'

export class MemoryEventStore implements EventStore {
  readonly mode = 'memory' as const
  readonly deliveries: BallDelivery[] = []
  lastInitializedRunId: number | undefined
  private saved?: MatchState

  async initialize(match: MatchState) {
    this.saved ??= structuredClone(match)
    this.lastInitializedRunId = this.saved.runId
    return structuredClone(this.saved)
  }

  async reset(match: MatchState, previousRun: number) {
    if (this.saved?.runId !== previousRun || this.saved.status !== 'complete') {
      throw Object.assign(new Error('Stale demo reset'), { code: 'P2025' })
    }
    this.lastInitializedRunId = match.runId
    this.saved = structuredClone(match)
  }

  async history(matchId: string, since: number) {
    return structuredClone(this.deliveries.filter(ball => ball.matchId === matchId && ball.sequence > since))
  }

  async persistDelivery(match: MatchState, delivery: BallDelivery): Promise<void> {
    if (this.saved && (this.saved.runId !== delivery.runId || this.saved.revision + 1 !== delivery.sequence)) {
      throw Object.assign(new Error('Stale demo delivery'), { code: 'P2025' })
    }
    this.deliveries.push(structuredClone(delivery))
    this.saved = structuredClone(match)
  }
}

import type { BallDelivery, MatchState } from '../types/match.js'
import type { EventStore } from './eventStore.js'

export class MemoryEventStore implements EventStore {
  readonly mode = 'memory' as const
  readonly deliveries: BallDelivery[] = []

  async initialize(_match: MatchState): Promise<void> {}

  async persistDelivery(_match: MatchState, delivery: BallDelivery): Promise<void> {
    if (!this.deliveries.some(event => event.id === delivery.id)) {
      this.deliveries.push(structuredClone(delivery))
    }
  }
}

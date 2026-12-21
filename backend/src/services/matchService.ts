import type { Logger } from 'pino'
import type {
  BallDelivery,
  CommentaryEntry,
  DeliveryKind,
  InningsState,
  MatchState,
  MatchSummary,
} from '../types/match.js'
import type { EventStore } from './eventStore.js'
import { applyDelivery, createDemoMatch, createNextOutcome, scorecardOvers } from './matchEngine.js'

export type MatchUpdate =
  | { type: 'delivery'; match: MatchState; delivery: BallDelivery }
  | { type: 'innings-complete'; match: MatchState }
  | { type: 'match-complete'; match: MatchState }
  | { type: 'reset'; match: MatchState }

type Listener = (update: MatchUpdate) => void

export class MatchService {
  private state = createDemoMatch()
  private readonly listeners = new Set<Listener>()
  private interval: NodeJS.Timeout | undefined
  private restartTimer: NodeJS.Timeout | undefined
  private persistenceQueue: Promise<void> = Promise.resolve()
  private running = false
  private advancing = false

  constructor(
    private readonly eventStore: EventStore,
    private readonly logger: Logger,
    private readonly intervalMs = 3_000,
    private readonly restartDelayMs = 15_000,
    private readonly random: () => number = Math.random,
  ) {}

  get persistenceMode(): EventStore['mode'] {
    return this.eventStore.mode
  }

  get isRunning(): boolean {
    return this.running
  }

  async initialize(): Promise<void> {
    this.persistenceQueue = this.persistenceQueue.then(() =>
      this.eventStore.initialize(structuredClone(this.state)))
    await this.persistenceQueue
  }

  start(): void {
    if (this.running) return
    this.running = true
    this.scheduleNextBall()
  }

  stop(): void {
    this.running = false
    if (this.interval) clearInterval(this.interval)
    if (this.restartTimer) clearTimeout(this.restartTimer)
    this.interval = undefined
    this.restartTimer = undefined
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getMatch(id: string): MatchState | null {
    return id === this.state.id ? structuredClone(this.state) : null
  }

  listMatches(): MatchSummary[] {
    const innings = this.state.innings.at(-1)!
    return [{
      id: this.state.id,
      teams: structuredClone(this.state.teams),
      format: this.state.format,
      status: this.state.status,
      inningsNumber: this.state.inningsNumber,
      runs: innings.runs,
      wickets: innings.wickets,
      overs: scorecardOvers(innings.legalBalls),
      summary: this.state.summary,
      updatedAt: this.state.deliveries.at(-1)?.occurredAt ?? new Date().toISOString(),
    }]
  }

  getScorecard(id: string): { matchId: string; innings: InningsState[] } | null {
    if (id !== this.state.id) return null
    return { matchId: id, innings: structuredClone(this.state.innings) }
  }

  getBalls(id: string): BallDelivery[] | null {
    if (id !== this.state.id) return null
    return structuredClone(this.state.deliveries)
  }

  getCommentary(id: string): CommentaryEntry[] | null {
    if (id !== this.state.id) return null
    return structuredClone(this.state.commentary)
  }

  advance(kind?: DeliveryKind): BallDelivery | null {
    if (this.advancing || this.state.status !== 'live') return null
    this.advancing = true
    try {
      const deliveryResult = applyDelivery(
        this.state,
        kind ?? createNextOutcome(this.state, this.random),
      )
      const match = structuredClone(this.state)
      this.publish({ type: 'delivery', match, delivery: deliveryResult.delivery })
      if (deliveryResult.inningsCompleted) this.publish({ type: 'innings-complete', match })
      if (deliveryResult.matchCompleted) {
        this.publish({ type: 'match-complete', match })
        this.scheduleRestart()
      }
      this.persistenceQueue = this.persistenceQueue.then(() =>
        this.eventStore.persistDelivery(match, deliveryResult.delivery)).catch(error => {
        this.logger.error({ err: error, deliveryId: deliveryResult.delivery.id }, 'Failed to persist match delivery')
      })
      return deliveryResult.delivery
    } finally {
      this.advancing = false
    }
  }

  private scheduleNextBall(): void {
    if (!this.running || this.interval) return
    this.interval = setInterval(() => {
      this.interval = undefined
      if (!this.running) return
      this.advance()
      if (this.state.status === 'live') this.scheduleNextBall()
    }, this.intervalMs)
  }

  private scheduleRestart(): void {
    if (this.interval) clearInterval(this.interval)
    this.interval = undefined
    if (!this.running || this.restartTimer) return
    this.restartTimer = setTimeout(() => {
      this.restartTimer = undefined
      void this.restartDemo()
    }, this.restartDelayMs)
  }

  private async restartDemo(): Promise<void> {
    if (!this.running) return
    this.state = createDemoMatch(this.state.runId + 1)
    const match = structuredClone(this.state)
    this.persistenceQueue = this.persistenceQueue.then(() => this.eventStore.initialize(match)).catch(error => {
      this.logger.error({ err: error, matchId: match.id }, 'Failed to initialize the next demo run')
    })
    await this.persistenceQueue
    this.publish({ type: 'reset', match: structuredClone(this.state) })
    this.scheduleNextBall()
  }

  private publish(update: MatchUpdate): void {
    for (const listener of this.listeners) {
      try {
        listener(update)
      } catch (error) {
        this.logger.error({ err: error, updateType: update.type }, 'Match update subscriber failed')
      }
    }
  }
}

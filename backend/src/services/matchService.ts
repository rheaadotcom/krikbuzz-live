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
    const saved = await this.eventStore.initialize(structuredClone(this.state))
    if (saved) this.state = saved
  }

  start(): void {
    if (this.running) return
    this.running = true
    if (this.state.status === 'complete') return this.scheduleRestart()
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

  async advance(kind?: DeliveryKind): Promise<BallDelivery | null> {
    if (this.advancing || this.state.status !== 'live') return null
    this.advancing = true
    try {
      const next = structuredClone(this.state)
      const deliveryResult = applyDelivery(
        next,
        kind ?? createNextOutcome(this.state, this.random),
      )
      await this.eventStore.persistDelivery(next, deliveryResult.delivery)
      this.state = next
      const match = structuredClone(next)
      this.publish({ type: 'delivery', match, delivery: deliveryResult.delivery })
      if (deliveryResult.inningsCompleted) this.publish({ type: 'innings-complete', match })
      if (deliveryResult.matchCompleted) {
        this.publish({ type: 'match-complete', match })
        this.scheduleRestart()
      }
      return deliveryResult.delivery
    } finally {
      this.advancing = false
    }
  }

  private scheduleNextBall(): void {
    if (!this.running || this.interval) return
    this.interval = setInterval(() => {
      if (this.running && this.state.status === 'live') void this.advance().catch(() => {
        this.logger.error('Delivery failed to commit. Retrying on the next tick.')
      })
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
    const next = createDemoMatch(this.state.runId + 1)
    next.revision = this.state.revision
    try {
      if (this.eventStore.reset) await this.eventStore.reset(next, this.state.runId)
      else await this.eventStore.initialize(next)
    } catch {
      this.logger.error('Failed to initialize the next demo run')
      this.scheduleRestart()
      return
    }
    this.state = next
    this.publish({ type: 'reset', match: structuredClone(next) })
    if (this.running) this.scheduleNextBall()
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

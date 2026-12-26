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
import { errorDetails } from '../utils/errors.js'
import { applyDelivery, createDemoMatch, createNextOutcome, scorecardOvers } from './matchEngine.js'
import { AIService } from './ai/aiService.js'

export type MatchUpdate =
  | { type: 'delivery'; match: MatchState; delivery: BallDelivery }
  | { type: 'innings-complete'; match: MatchState }
  | { type: 'match-complete'; match: MatchState }
  | { type: 'reset'; match: MatchState }
  | { type: 'commentary-updated'; match: MatchState; delivery: BallDelivery }
  | { type: 'prediction-window' | 'prediction-settled' | 'leaderboard-updated' | 'chat-message' | 'chat-moderation';
      match: MatchState; data: unknown }

type Listener = (update: MatchUpdate) => void

export class MatchService {
  private state = createDemoMatch()
  private readonly listeners = new Set<Listener>()
  private interval: NodeJS.Timeout | undefined
  private nextDeliveryAt: number | undefined
  private restartTimer: NodeJS.Timeout | undefined
  private running = false
  private advancing?: Promise<BallDelivery | null>
  private resetting?: Promise<void>
  private following = false

  constructor(
    private readonly eventStore: EventStore,
    private readonly logger: Logger,
    private readonly intervalMs = 1_800,
    private readonly restartDelayMs = 15_000,
    private readonly random: () => number = Math.random,
    private readonly ai?: AIService,
  ) {}

  get persistenceMode(): EventStore['mode'] {
    return this.eventStore.mode
  }

  get isRunning(): boolean {
    return this.running
  }

  predictionSecondsLeft(): number {
    return Math.max(0, Math.ceil(((this.nextDeliveryAt ?? Date.now() + this.intervalMs) - Date.now()) / 1000))
  }

  async initialize(): Promise<void> {
    this.state = await this.eventStore.initialize(structuredClone(this.state))
  }

  start(): void {
    if (this.running) return
    this.running = true
    if (this.state.status === 'complete') return this.scheduleRestart()
    this.scheduleNextBall()
  }

  async stop(): Promise<void> {
    this.running = false
    if (this.interval) clearTimeout(this.interval)
    if (this.restartTimer) clearTimeout(this.restartTimer)
    this.interval = undefined
    this.nextDeliveryAt = undefined
    this.restartTimer = undefined
    await Promise.allSettled([this.advancing, this.resetting])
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

  async history(id: string, since: number) {
    if (id !== this.state.id) return null
    return this.eventStore.history(id, since)
  }

  publish(type: Extract<MatchUpdate['type'],
    'prediction-window' | 'prediction-settled' | 'leaderboard-updated' | 'chat-message' | 'chat-moderation'>,
  data: unknown, matchId = this.state.id): void {
    if (matchId !== this.state.id) return
    this.publishUpdate({ type, match: structuredClone(this.state), data })
  }

  getCommentary(id: string): CommentaryEntry[] | null {
    if (id !== this.state.id) return null
    return structuredClone(this.state.commentary)
  }

  advance(kind?: DeliveryKind): Promise<BallDelivery | null> {
    return this.advanceOnce(kind, false)
  }

  private advanceOnce(kind: DeliveryKind | undefined, automatic: boolean) {
    if (this.advancing || this.resetting || this.state.status !== 'live') return Promise.resolve(null)
    this.advancing = this.commit(kind, automatic).finally(() => { this.advancing = undefined })
    return this.advancing
  }

  // After a lost compare-and-set, follow the winner until it stops making progress.
  private async catchUp() {
    const saved = await this.eventStore.initialize(structuredClone(this.state))
    if (saved.revision === this.state.revision && saved.runId === this.state.runId) return false
    this.state = saved
    this.following = true
    this.publishUpdate({ type: 'reset', match: structuredClone(saved) })
    if (saved.status === 'complete') this.scheduleRestart()
    else this.scheduleNextBall()
    return true
  }

  private async commit(kind: DeliveryKind | undefined, automatic: boolean): Promise<BallDelivery | null> {
    if (automatic && this.following) {
      if (await this.catchUp() || !this.running) return null
      this.following = false
    }
    const started = performance.now()
    const next = structuredClone(this.state)
    const deliveryResult = applyDelivery(next, kind ?? createNextOutcome(next, this.random))
    const writing = performance.now()
    try {
      await this.eventStore.persistDelivery(next, deliveryResult.delivery)
    } catch (error) {
      const { code } = errorDetails(error)
      // Also covers a lost response after COMMIT on the next attempt.
      if ((code === 'P2025' || code === 'P2002') && await this.catchUp()) return null
      throw error
    }
    const committed = performance.now()
    this.state = next
    const match = structuredClone(next)
    this.publishUpdate({ type: 'delivery', match, delivery: deliveryResult.delivery })
    const frame = match.innings.at(-1)!
    const last = match.deliveries.at(-1)
    const startedOver = last?.innings === frame.number ? last.overNumber : 0
    const eligibleOver = startedOver + 1
    const windowLocked = match.status !== 'live' || eligibleOver > 20
    this.publishUpdate({
      type: 'prediction-window', match,
      data: {
        over: windowLocked ? null : eligibleOver,
        eligibleOver: windowLocked ? null : eligibleOver,
        runId: match.runId, innings: frame.number, status: windowLocked ? match.status : 'open',
        secondsLeft: windowLocked ? 0 : this.predictionSecondsLeft(),
        locked: windowLocked, options: ['0-5', '6-10', '11+'],
      },
    })
    if (deliveryResult.inningsCompleted) this.publishUpdate({ type: 'innings-complete', match })
    if (deliveryResult.delivery.legal && deliveryResult.delivery.ballNumber === 6 || deliveryResult.inningsCompleted) {
      const delivery = deliveryResult.delivery
      const overRuns = match.deliveries.filter(ball =>
        ball.innings === delivery.innings && ball.overNumber === delivery.overNumber,
      ).reduce((sum, ball) => sum + ball.totalRuns, 0)
      this.publishUpdate({
        type: 'prediction-settled', match,
        data: {
          runId: match.runId, innings: delivery.innings, over: delivery.overNumber,
          actualRuns: overRuns, bucket: overRuns <= 5 ? '0-5' : overRuns <= 10 ? '6-10' : '11+',
        },
      })
      this.publishUpdate({ type: 'leaderboard-updated', match, data: { runId: match.runId } })
    }
    if (deliveryResult.matchCompleted) {
      this.publishUpdate({ type: 'match-complete', match })
      this.scheduleRestart()
    }
    if (this.ai) void this.enhanceCommentary(match, deliveryResult.delivery)
    const finished = performance.now()
    this.logger.info({
      seq: match.revision, runId: match.runId, automatic,
      processingMs: +(writing - started + finished - committed).toFixed(2),
      writeMs: +(committed - writing).toFixed(2),
      totalMs: +(finished - started).toFixed(2),
    }, 'Delivery committed')
    return deliveryResult.delivery
  }

  private scheduleNextBall(delay = this.intervalMs): void {
    if (!this.running || this.interval || this.state.status !== 'live') return
    this.interval = setTimeout(async () => {
      this.interval = undefined
      this.nextDeliveryAt = undefined
      if (!this.running || this.state.status !== 'live') return
      const started = performance.now()
      try {
        // Wait for a manual delivery if one owns this tick. Never queue up missed balls.
        await (this.advancing ?? this.advanceOnce(undefined, true))
        this.scheduleNextBall(Math.max(0, this.intervalMs - (performance.now() - started)))
      } catch (error) {
        this.logger.error(errorDetails(error), 'Delivery failed to commit. Retrying on the next tick.')
        this.scheduleNextBall()
      }
    }, delay)
    this.nextDeliveryAt = Date.now() + delay
  }

  private scheduleRestart(): void {
    if (this.interval) clearTimeout(this.interval)
    this.interval = undefined
    this.nextDeliveryAt = undefined
    if (!this.running || this.restartTimer) return
    this.restartTimer = setTimeout(() => {
      this.restartTimer = undefined
      this.resetting = this.restartDemo().catch(error => {
        this.logger.error(errorDetails(error), 'Failed to initialize the next demo run')
        this.scheduleRestart()
      }).finally(() => { this.resetting = undefined })
    }, this.restartDelayMs)
  }

  private async restartDemo(): Promise<void> {
    if (!this.running) return
    const next = createDemoMatch(this.state.runId + 1)
    next.revision = this.state.revision
    try {
      await this.eventStore.reset(next, this.state.runId)
    } catch (error) {
      if (errorDetails(error).code === 'P2025' && await this.catchUp()) return
      throw error
    }
    this.following = false
    this.state = next
    this.publishUpdate({ type: 'reset', match: structuredClone(next) })
    if (this.running) this.scheduleNextBall()
  }

  private async enhanceCommentary(match: MatchState, delivery: BallDelivery): Promise<void> {
    if (!this.ai?.isAvailable) return
    try {
      const enhanced = await this.ai.commentary(match, delivery)
      if (!enhanced) return
      if (this.state.runId !== delivery.runId || this.state.revision < delivery.sequence) return
      if (!await this.eventStore.updateCommentary?.(
        delivery.matchId, delivery.runId, delivery.sequence, enhanced.text,
        enhanced.provider, enhanced.model,
      )) return
      delivery.commentary = enhanced.text
      delivery.aiEnhanced = true
      const ball = this.state.deliveries.find(row => row.sequence === delivery.sequence)
      if (ball) ball.commentary = enhanced.text
      const entry = this.state.commentary.find(row => row.sequence === delivery.sequence)
      if (entry) entry.text = enhanced.text
      this.publishUpdate({
        type: 'commentary-updated',
        match: structuredClone(this.state),
        delivery: structuredClone(delivery),
      })
    } catch (error) {
      this.logger.error(errorDetails(error), 'AI commentary enhancement failed')
    }
  }

  private publishUpdate(update: MatchUpdate): void {
    for (const listener of this.listeners) {
      try {
        listener(update)
      } catch (error) {
        this.logger.error({ ...errorDetails(error), updateType: update.type }, 'Match update subscriber failed')
      }
    }
  }
}

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { AppConfig } from '../config/env.js'
import type { BallDelivery, InningsState, MatchState } from '../types/match.js'
import type { EventStore } from './eventStore.js'
import { MemoryEventStore } from './memoryEventStore.js'

export class SupabaseEventStore implements EventStore {
  readonly mode = 'supabase' as const
  private readonly client: SupabaseClient

  constructor(url: string, serviceRoleKey: string) {
    this.client = createClient(url, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
  }

  async initialize(match: MatchState): Promise<void> {
    const { error } = await this.client.from('matches').upsert({
      id: match.id,
      home_team: match.teams[0].name,
      away_team: match.teams[1].name,
      format: match.format,
      status: match.status,
      current_innings: match.inningsNumber,
      target: match.target,
      result: match.result,
      run_id: match.runId,
    })
    if (error) throw new Error('Failed to initialize the demo match in Supabase', { cause: error })
    await this.persistInnings(match)
  }

  async persistDelivery(match: MatchState, delivery: BallDelivery): Promise<void> {
    await this.persistInnings(match)
    const { error: ballError } = await this.client.from('balls').upsert({
      id: delivery.id,
      match_id: delivery.matchId,
      run_id: delivery.runId,
      innings_number: delivery.innings,
      sequence: delivery.sequence,
      over_number: delivery.overNumber,
      ball_number: delivery.ballNumber,
      batter_id: delivery.batterId,
      bowler_id: delivery.bowlerId,
      kind: delivery.kind,
      batter_runs: delivery.batterRuns,
      extras: delivery.extras,
      total_runs: delivery.totalRuns,
      legal: delivery.legal,
      wickets: delivery.wickets,
      commentary: delivery.commentary,
      occurred_at: delivery.occurredAt,
    }, { onConflict: 'id' })
    if (ballError) throw new Error('Failed to persist a ball event in Supabase', { cause: ballError })

    const { error: matchError } = await this.client.from('matches').upsert({
      id: match.id,
      home_team: match.teams[0].name,
      away_team: match.teams[1].name,
      format: match.format,
      status: match.status,
      current_innings: match.inningsNumber,
      target: match.target,
      result: match.result,
      run_id: match.runId,
    })
    if (matchError) throw new Error('Failed to update the demo match in Supabase', { cause: matchError })
    await this.persistInnings(match)
  }

  private async persistInnings(match: MatchState): Promise<void> {
    const rows = match.innings.map((innings: InningsState) => ({
      id: `${match.id}-${match.runId}-${innings.number}`,
      match_id: match.id,
      run_id: match.runId,
      innings_number: innings.number,
      batting_team: innings.battingTeam,
      bowling_team: innings.bowlingTeam,
      runs: innings.runs,
      wickets: innings.wickets,
      legal_balls: innings.legalBalls,
      target: innings.target,
      extras: innings.extras,
      completed: innings.completed,
    }))
    const { error } = await this.client.from('innings').upsert(rows, {
      onConflict: 'id',
    })
    if (error) throw new Error('Failed to persist innings in Supabase', { cause: error })
  }
}

export function createEventStore(config: AppConfig): EventStore {
  if (!config.SUPABASE_URL || !config.SUPABASE_SERVICE_ROLE_KEY) return new MemoryEventStore()
  return new SupabaseEventStore(config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY)
}

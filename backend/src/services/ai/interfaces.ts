import type { DeliveryKind, MatchState } from '../../types/match.js'

export interface CommentaryContext {
  batterName: string
  bowlerName: string
  kind: DeliveryKind
  batterRuns: number
  totalRuns: number
  wickets: number
  overNumber: number
  ballNumber: number
}

export interface CommentaryProvider {
  generate(context: CommentaryContext): string
}

export interface AskMatchProvider {
  answer(question: string, match: MatchState): Promise<string>
}

export interface ChatModerationProvider {
  moderate(message: string): Promise<{
    decision: 'approve' | 'reject' | 'hold'
    reason: string
  }>
}

import type { ApiResponse, BallDelivery, LiveMatch, MatchSummary } from './types'
import type { PredictionBucket } from '../centre/fanData'

export type Ranking = {
  id?: string
  rank: number
  name: string
  points: number
  correct: number
  settled?: number
  accuracy?: number
  streak?: number
}
export type MatchInsight = {
  summary: string
  momentum: 'India' | 'Australia' | 'Even'
  topBatters: Array<{ name: string; runs: number; balls: number }>
  topWicketTaker: { name: string; wickets: number } | null
  keyEvents: string[]
  revision: number
  runId: number
  provider: string
  model: string
}
export type AskAnswer = { answer: string, source: 'gemini' | 'rule-based', revision: number, runId: number }
export type Credentials = { email: string, password: string }
export type AuthUser = { id: string; email: string; name: string; role: string }
export type AuthResponse = { user: AuthUser; token: string }
export type PredictionRequest = { over: number, bucket: PredictionBucket }
export type PredictionResult = { over: number, locked: boolean, points: number | null; status?: string }
export type PredictionWindow = {
  over: number | null
  eligibleOver: number | null
  runId: number
  innings: number
  status: string
  secondsLeft: number
  locked: boolean
  options: PredictionBucket[]
}
export type PredictionHistoryItem = {
  id: string
  over: number
  innings?: number
  bucket: PredictionBucket
  status: string
  result?: { actualRuns?: number; correct?: boolean; points?: number } | null
}
export type PageResult<T> = {
  items: T[]
  page: number
  limit: number
  total: number
  pages?: number
  totalPages?: number
}
export type ChatMessage = {
  id: string
  author?: string
  authorName?: string
  userId?: string
  message: string
  createdAt: string
  status?: 'approved' | 'held' | 'rejected' | 'pending'
}
export type ChatModeration = { id: string; status: 'approved' | 'held' | 'rejected'; reason?: string | null }
export type FanStats = {
  rank: number | null
  name?: string
  points: number
  correct: number
  settled: number
  accuracy: number
  streak: number
}
export type CurrentFan = {
  user: AuthUser
  avatarInitials: string
  stats: FanStats
}

export class MatchApiError extends Error {
  readonly status: number
  readonly payload?: unknown
  constructor(status: number, message: string, payload?: unknown) {
    super(message)
    this.status = status
    this.payload = payload
    this.name = 'MatchApiError'
  }
}

export type RealtimeEvent =
  | { id: number; type: 'prediction:window'; data: PredictionWindow }
  | { id: number; type: 'prediction:settled'; data: unknown }
  | { id: number; type: 'leaderboard:updated'; data: unknown }
  | { id: number; type: 'chat:message'; data: ChatMessage }
  | { id: number; type: 'chat:moderation'; data: ChatModeration }

export function createMatchClient(origin: string, request: typeof fetch = fetch, token?: string) {
  async function api<T>(
    path: string, body?: object, signal?: AbortSignal, method?: 'GET' | 'POST',
  ): Promise<T> {
    const response = await request(new URL('/api' + path, origin), {
      signal,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body || method ? {
        method: method ?? 'POST',
        ...(body ? { body: JSON.stringify(body) } : {}),
      } : {}),
    })
    if (!response.ok) {
      let payload: unknown
      try { payload = await response.json() } catch { /* Response may not include JSON. */ }
      const message = typeof payload === 'object' && payload !== null && 'message' in payload
        ? String(payload.message) : `Match API returned ${response.status}`
      throw new MatchApiError(response.status, message, payload)
    }
    return response.json()
  }

  return {
    health: () => api<unknown>('/health'),
    signup: (user: Credentials & { name: string }) => api<ApiResponse<AuthResponse>>('/auth/signup', user),
    login: (user: Credentials) => api<ApiResponse<AuthResponse>>('/auth/login', user),
    me: (signal?: AbortSignal) => api<ApiResponse<CurrentFan>>('/me', undefined, signal),
    meStats: (signal?: AbortSignal) => api<ApiResponse<FanStats>>('/me/stats', undefined, signal),
    signout: () => api<ApiResponse<{ signedOut: boolean }>>('/me/signout', {}, undefined, 'POST'),
    globalLeaderboard: (page = 1, limit = 20, signal?: AbortSignal) =>
      api<ApiResponse<Ranking[] | PageResult<Ranking>>>(`/leaderboard/global?page=${page}&limit=${limit}`, undefined, signal),
    matches: () => api<ApiResponse<MatchSummary[]>>('/matches'),
    match(id: string) {
      const path = '/matches/' + encodeURIComponent(id)
      return {
        snapshot: (signal?: AbortSignal) => api<ApiResponse<LiveMatch>>(path, undefined, signal),
        balls: (since: number, signal?: AbortSignal) =>
          api<ApiResponse<BallDelivery[]>>(`${path}/balls?since=${since}`, undefined, signal),
        predictionWindow: (signal?: AbortSignal) =>
          api<ApiResponse<PredictionWindow>>(`${path}/prediction-window`, undefined, signal),
        predictionHistory: (page = 1, limit = 20, signal?: AbortSignal) =>
          api<ApiResponse<PageResult<PredictionHistoryItem>>>(`${path}/predictions/history?page=${page}&limit=${limit}`, undefined, signal),
        predict: (pick: PredictionRequest) => api<ApiResponse<PredictionResult>>(path + '/predictions', pick),
        leaderboard: (signal?: AbortSignal) => api<ApiResponse<Ranking[]>>(path + '/leaderboard', undefined, signal),
        chatHistory: (page = 1, limit = 30, signal?: AbortSignal) =>
          api<ApiResponse<PageResult<ChatMessage>>>(`${path}/chat?page=${page}&limit=${limit}&order=oldest`, undefined, signal),
        chat: (message: string) => api<ApiResponse<ChatMessage & { status: string; moderationReason?: string | null }>>(path + '/chat', { message }),
        reportChat: (messageId: string, reason: string) =>
          api<ApiResponse<unknown>>(`${path}/chat/${encodeURIComponent(messageId)}/report`, { reason }),
        ask: (question: string) => api<ApiResponse<AskAnswer>>(path + '/ask', { question }),
        insights: (signal?: AbortSignal) => api<ApiResponse<MatchInsight>>(path + '/insights', undefined, signal),
        simulate: () => api<unknown>(path + '/simulate', {}),
        connect(since: number) {
          const url = new URL('/ws', origin)
          url.protocol = ['https:', 'wss:'].includes(url.protocol) ? 'wss:' : 'ws:'
          url.search = new URLSearchParams({ matchId: id, since: String(since) }).toString()
          return new WebSocket(url)
        },
      }
    },
  }
}

import type { ApiResponse, BallDelivery, LiveMatch, MatchSummary } from './types'
import type { PredictionBucket } from '../centre/fanData'

export type Ranking = { rank: number; name: string; correct: number; points: number }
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
export type PredictionRequest = { over: number, bucket: PredictionBucket }
export type PredictionResult = { over: number, locked: boolean, points: number | null }

// Optional HTTP and native WebSocket transport for the hackathon contract.
// Pass an authenticated fetch implementation when the auth flow is available.
export function createMatchClient(origin: string, request: typeof fetch = fetch, token?: string) {
  async function api<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
    const response = await request(new URL('/api' + path, origin), {
      signal,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body && {
        method: 'POST', body: JSON.stringify(body),
      }),
    })
    if (!response.ok) throw new Error(`Match API returned ${response.status}`)
    return response.json()
  }

  return {
    health: () => api<unknown>('/health'),
    signup: (user: Credentials & { name: string }) => api<unknown>('/auth/signup', user),
    login: (user: Credentials) => api<unknown>('/auth/login', user),
    matches: () => api<ApiResponse<MatchSummary[]>>('/matches'),
    match(id: string) {
      const path = '/matches/' + encodeURIComponent(id)
      return {
        snapshot: (signal?: AbortSignal) => api<ApiResponse<LiveMatch>>(path, undefined, signal),
        balls: (since: number, signal?: AbortSignal) =>
          api<ApiResponse<BallDelivery[]>>(`${path}/balls?since=${since}`, undefined, signal),
        predict: (pick: PredictionRequest) => api<ApiResponse<PredictionResult>>(path + '/predictions', pick),
        leaderboard: (signal?: AbortSignal) => api<ApiResponse<Ranking[]>>(path + '/leaderboard', undefined, signal),
        chat: (message: string) => api<unknown>(path + '/chat', { message }),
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

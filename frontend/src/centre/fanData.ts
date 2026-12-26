import { chase, score, target, type Delivery } from './fixture'

export const buckets = ['0-5', '6-10', '11+'] as const
export type PredictionBucket = typeof buckets[number]
export interface Prediction {
  over: number
  bucket: PredictionBucket
}

export interface LeaderboardEntry {
  name: string
  points: number
  correct: number
  current?: boolean
}

export interface ChatMessage {
  id: string
  author: string
  text: string
}

export const chatHistory: ChatMessage[] = [
  { id: '1', author: 'Asha', text: 'One big over could settle this.' },
  { id: '2', author: 'Ravi', text: 'I’m backing the bowlers here.' },
  { id: '3', author: 'Zoe', text: 'Who’s bowling the last over?' },
]

export const pastPicks: Prediction[] = [
  { over: 16, bucket: '11+' },
  { over: 15, bucket: '6-10' },
  { over: 14, bucket: '0-5' },
]

export function total(balls: Delivery[]) {
  return balls.reduce((sum, ball) => sum + ball.runs, 0)
}

// Demo only. Connected clients must use server-issued locks and results.
export function demoResult(pick: Prediction, balls: Delivery[], upcoming: number) {
  const played = balls.filter(ball => ball.over === pick.over)
  if (played.length > 0 && played.length < 6 && total(balls) < target) {
    return { ...pick, result: 'Locked', points: 0 }
  }
  if (!played.length) {
    return { ...pick, result: pick.over < upcoming ? 'Locked' : 'Submitted', points: 0 }
  }
  const runs = total(played)
  const bucket = runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+'
  return { ...pick, result: runs + (runs === 1 ? ' run' : ' runs'), points: pick.bucket === bucket ? 10 : 0 }
}

export function demoStandings(points: number): LeaderboardEntry[] {
  const entries = [
    { name: 'Asha', points: 90, correct: 9 },
    { name: 'Ravi', points: 70, correct: 7 },
    { name: 'Zoe', points: 50, correct: 5 },
    { name: 'Pranav', points: 30, correct: 3 },
    { name: 'You', points, correct: points / 10, current: true },
    { name: 'Tara', points: 10, correct: 1 },
  ]
  return entries.sort((a, b) => b.points - a.points)
}

export const questions = [
  'How many runs does India need?',
  'How many boundaries so far?',
  'What is the current run rate?',
]

export interface Reply {
  question: string
  text: string
  source?: string
}

export async function previewReply(question: string, balls: Delivery[]): Promise<Reply> {
  await new Promise(resolve => setTimeout(resolve, 450))
  if (!balls.length) throw new Error('Scorecard unavailable')
  const { runs, overs, rate } = score(balls)
  const remaining = chase.length - balls.length
  const source = 'India innings · ' + overs + ' ov'
  const normalized = question.toLowerCase().replace(/[?.!]/g, '').trim()
  const matches = (index: number) => questions[index].toLowerCase().slice(0, -1) === normalized
  let text: string
  if (matches(0) || /^(chase|target|runs needed|how many runs (needed|to win))$/.test(normalized)) {
    text = runs >= target ? 'India reached the target of ' + target + '.'
      : remaining === 0 ? 'India finished on ' + runs + ' chasing ' + target + '.'
      : 'India need ' + (target - runs) + ' from ' + remaining + (remaining === 1 ? ' ball.' : ' balls.')
  } else if (matches(1) || normalized === 'boundaries') {
    const fours = balls.filter(ball => ball.runs === 4).length
    const sixes = balls.filter(ball => ball.runs === 6).length
    text = 'India have hit ' + (fours + sixes) + ' boundaries (' + fours + ' fours and ' + sixes + ' sixes).'
  } else if (matches(2) || /^(current run rate|run rate|crr)$/.test(normalized)) {
    text = 'India average ' + rate.toFixed(2) + ' runs per over (' + runs + ' runs off ' + balls.length + ' balls).'
  } else {
    return { question, text: 'This preview only covers the chase, boundaries and current run rate. Try a suggested question.' }
  }
  return { question, text, source }
}

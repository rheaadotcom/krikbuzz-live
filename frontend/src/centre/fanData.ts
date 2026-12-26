import type { LiveMatch } from '../live/types'
import { currentBalls, overs } from '../live/match.ts'

export const buckets = ['0-5', '6-10', '11+'] as const
export type PredictionBucket = typeof buckets[number]
export interface Prediction {
  over: number
  innings: number
  bucket: PredictionBucket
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

export function nextOver(match: LiveMatch) {
  if (match.status === 'complete') return null
  const next = (currentBalls(match).at(-1)?.overNumber ?? 0) + 1
  return next <= 20 ? next : null
}

// Local practice only. A wide or no-ball never closes the over.
export function demoResult(pick: Prediction, match: LiveMatch) {
  const played = match.deliveries.filter(ball => ball.innings === pick.innings && ball.overNumber === pick.over)
  const complete = match.innings[pick.innings - 1].completed
  if (!played.length) return { ...pick, result: complete ? 'Unplayed' : 'Submitted', points: 0 }
  if (!complete && played.filter(ball => ball.legal).length < 6) return { ...pick, result: 'Locked', points: 0 }
  const runs = played.reduce((sum, ball) => sum + ball.totalRuns, 0)
  const bucket = runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+'
  return { ...pick, result: runs + (runs === 1 ? ' run' : ' runs'), points: pick.bucket === bucket ? 10 : 0 }
}

export const questions = [
  'What’s the score?',
  'How many boundaries so far?',
  'What is the current run rate?',
]

export interface Reply {
  question: string
  text: string
  source?: string
}

export function previewReply(question: string, match: LiveMatch): Reply {
  const frame = match.innings.at(-1)!
  const team = match.teams.find(team => team.code === frame.battingTeam)!.name
  const source = team + ' innings · ' + overs(frame.legalBalls) + ' ov'
  const normalized = question.toLowerCase().replace(/[?.!]/g, '').trim()
  let text: string
  if (/score|chase|target|need|win/.test(normalized)) {
    text = match.summary
  } else if (/boundar|four|six/.test(normalized)) {
    const balls = currentBalls(match)
    const fours = balls.filter(ball => ball.kind === 'four').length
    const sixes = balls.filter(ball => ball.kind === 'six').length
    text = `${team} · ${fours + sixes} boundaries (${fours} fours, ${sixes} sixes).`
  } else if (/run rate|crr/.test(normalized)) {
    text = `${team} average ${match.currentRunRate} runs per over (${frame.runs} runs off ${frame.legalBalls} legal balls).`
  } else {
    return { question, text: 'This preview covers the score, boundaries and current run rate. Try a suggested question.' }
  }
  return { question, text, source }
}

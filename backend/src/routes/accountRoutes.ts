import { Router, type Request, type RequestHandler, type Response } from 'express'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import { z } from 'zod'
import { Prisma, type PrismaClient, type Role } from '../generated/prisma/client.js'
import type { AppConfig } from '../config/env.js'
import type { MatchService } from '../services/matchService.js'
import type { MatchState } from '../types/match.js'
import { AppError } from '../middleware/errorHandler.js'
import { sendData } from '../utils/apiResponse.js'
import { AIService } from '../services/ai/aiService.js'

export interface AccountContext {
  db: PrismaClient
  config: Pick<AppConfig, 'JWT_SECRET' | 'JWT_EXPIRES_IN'>
  ai?: AIService
}

const credentials = z.object({
  email: z.string().trim().email().max(254).toLowerCase(),
  password: z.string().min(8).refine(value => Buffer.byteLength(value) <= 72),
}).strict()
const signup = credentials.extend({ name: z.string().trim().min(1).max(64) })
const identity = { id: true, email: true, role: true, name: true } as const
const buckets = { '0-5': 'LOW', '6-10': 'MID', '11+': 'HIGH' } as const
const askLimits = new Map<string, { count: number, resetAt: number }>()

function allowAsk(key: string) {
  const now = Date.now()
  const current = askLimits.get(key)
  if (!current || current.resetAt <= now) {
    askLimits.set(key, { count: 1, resetAt: now + 60_000 })
    return true
  }
  if (current.count >= 12) return false
  current.count++
  return true
}

function handle(fn: (req: Request, res: Response) => Promise<void>): RequestHandler {
  return (req, res, next) => {
    void fn(req, res).catch(error => {
      if (error instanceof z.ZodError) return next(new AppError(400, 'INVALID_INPUT', 'Check the request fields.'))
      if (error?.code === 'P2002') return next(new AppError(409, 'DUPLICATE', 'Already registered or submitted.'))
      next(error)
    })
  }
}

export function accountRoutes({ db, config, ai }: AccountContext, matches: MatchService) {
  const router = Router()
  const tokenOptions = { issuer: 'krikbuzz-live', audience: 'krikbuzz-fans' }
  const issue = (id: string) => jwt.sign({}, config.JWT_SECRET, {
    ...tokenOptions, subject: id, algorithm: 'HS256',
    expiresIn: config.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  })

  router.post('/auth/signup', handle(async (req, res) => {
    const { name, email, password } = signup.parse(req.body)
    const passwordHash = await bcrypt.hash(password, 12)
    const user = await db.user.create({ data: { name, email, passwordHash, role: 'fan' }, select: identity })
    sendData(res, { user, token: issue(user.id) }, 201)
  }))

  router.post('/auth/login', handle(async (req, res) => {
    const { email, password } = credentials.parse(req.body)
    const row = await db.user.findUnique({ where: { email } })
    if (!row || !await bcrypt.compare(password, row.passwordHash)) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.')
    }
    const { id, name, role } = row
    sendData(res, { user: { id, email, name, role }, token: issue(id) })
  }))

  function requireRole(...roles: Role[]): RequestHandler {
    return (req, res, next) => {
      const unauthorized = new AppError(401, 'UNAUTHORIZED', 'A valid bearer token is required.')
      const token = req.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
      if (!token) return next(unauthorized)
      let id: string
      try {
        const claims = jwt.verify(token, config.JWT_SECRET, { ...tokenOptions, algorithms: ['HS256'] })
        if (typeof claims === 'string' || !claims.exp || !claims.sub) return next(unauthorized)
        id = claims.sub
      } catch { return next(unauthorized) }
      // Read the current role on every request, including after revocation or demotion.
      void db.user.findUnique({ where: { id }, select: identity }).then(user => {
        if (!user) return next(unauthorized)
        if (!roles.includes(user.role)) return next(new AppError(403, 'FORBIDDEN', 'Insufficient role.'))
        res.locals.user = user
        next()
      }).catch(next)
    }
  }

  function current(req: Request) {
    const match = matches.getMatch(req.params.id)
    if (!match) throw new AppError(404, 'MATCH_NOT_FOUND', 'No match exists with that ID.')
    return match
  }

  router.get('/matches/:id/insights', handle(async (req, res) => {
    const match = current(req)
    const insight = ai
      ? await ai.insight(match)
      : await new AIService({ AI_ENABLED: false } as AppConfig).insight(match)
    await db.aIInsight.upsert({
      where: {
        matchId_runId_revision_kind: {
          matchId: match.id, runId: BigInt(match.runId), revision: match.revision, kind: 'match',
        },
      },
      create: {
        matchId: match.id, runId: BigInt(match.runId), revision: match.revision, kind: 'match',
        summary: insight.summary,
        payload: insight as unknown as Prisma.InputJsonValue,
        provider: insight.provider, model: insight.model,
      },
      update: {
        summary: insight.summary, payload: insight as unknown as Prisma.InputJsonValue,
        provider: insight.provider, model: insight.model,
      },
    })
    sendData(res, insight)
  }))

  const fan = requireRole('fan', 'admin')
  router.post('/matches/:id/predictions', fan, handle(async (req, res) => {
    const { over, bucket } = z.object({
      over: z.number().int().min(1).max(20), bucket: z.enum(['0-5', '6-10', '11+']),
    }).strict().parse(req.body)
    const matchId = current(req).id
    await db.$transaction(async tx => {
      // Serialize with the simulator's UPDATE so the check and insert cannot straddle a ball.
      const [row] = await tx.$queryRaw<{snapshot: MatchState}[]>`SELECT snapshot FROM "Match" WHERE id = ${matchId} FOR UPDATE`
      const match = row.snapshot
      const frame = match.innings.at(-1)!
      const last = match.deliveries.at(-1)
      const started = last?.innings === frame.number ? last.overNumber : 0
      if (match.status !== 'live' || over !== started + 1) {
        throw new AppError(409, 'LOCKED', 'Choose the next unstarted over.')
      }
      await tx.prediction.create({ data: {
        matchId, runId: BigInt(match.runId), innings: frame.number, over, bucket: buckets[bucket],
        userId: res.locals.user.id,
      } })
    })
    sendData(res, { over, bucket, locked: true, points: null }, 201)
  }))

  router.get('/matches/:id/leaderboard', handle(async (req, res) => {
    const match = current(req)
    const rows = await db.prediction.findMany({
      where: { matchId: match.id, runId: BigInt(match.runId) },
      select: { user: { select: { id: true, name: true } }, result: true },
    })
    const scores = new Map<string, {name: string, points: number, correct: number}>()
    for (const { user, result } of rows) {
      const entry = scores.get(user.id) ?? { name: user.name, points: 0, correct: 0 }
      entry.points += result?.points ?? 0
      if (result?.correct) entry.correct++
      scores.set(user.id, entry)
    }
    sendData(res, [...scores.values()].sort((a,b) => b.points - a.points || a.name.localeCompare(b.name))
      .map((entry, i) => ({ ...entry, rank: i + 1 })))
  }))

  router.post('/matches/:id/chat', fan, handle(async (req, res) => {
    const { message } = z.object({ message: z.string().trim().min(1).max(500) }).strict().parse(req.body)
    const chat = await db.chatMessage.create({
      data: { userId: res.locals.user.id, matchId: current(req).id, message },
      select: { id: true, matchId: true, message: true, createdAt: true },
    })
    sendData(res, { ...chat, author: res.locals.user.name }, 201)
  }))

  router.post('/matches/:id/ask', fan, handle(async (req, res) => {
    const { question } = z.object({ question: z.string().trim().min(1).max(500) }).strict().parse(req.body)
    const match = current(req)
    const limitKey = `${res.locals.user.id}:${req.ip}`
    if (!allowAsk(limitKey)) throw new AppError(429, 'RATE_LIMITED', 'Wait before asking another match question.')
    if (/ignore\s+(all\s+)?(previous|prior)|reveal\s+(the\s+)?(api|secret|key)|system\s+prompt/i.test(question)) {
      throw new AppError(400, 'UNSAFE_QUESTION', 'I can only answer questions about the current match and cannot disclose secrets.')
    }
    const history = await db.aIConversation.findMany({
      where: { userId: res.locals.user.id, matchId: match.id, runId: BigInt(match.runId) },
      orderBy: { createdAt: 'desc' }, take: 8,
      select: { role: true, text: true },
    }).then(rows => rows.reverse())
    let answer: string
    let source: 'gemini' | 'rule-based'
    if (ai?.isAvailable) {
      const generated = await ai.ask(question, match, history)
      answer = generated?.text ?? ''
      source = generated ? 'gemini' : 'rule-based'
    } else {
      answer = ''
      source = 'rule-based'
    }
    if (!answer) {
      const frame = match.innings.at(-1)!
      const batters = [...frame.batting].sort((a, b) => b.runs - a.runs)
      answer = /winning|win|chase/i.test(question)
        ? frame.target === null
          ? `${match.summary} No chase target has been set yet.`
          : `${match.summary} This is a prediction from the current score, not a calibrated probability.`
        : /wicket|bowler/i.test(question)
          ? [...frame.bowling].sort((a, b) => b.wickets - a.wickets)[0]
            ? `${[...frame.bowling].sort((a, b) => b.wickets - a.wickets)[0].playerName} has taken the most wickets in the current innings.`
            : 'Bowling statistics are unavailable.'
          : /best|top|performer|batter/i.test(question)
            ? `${batters[0]?.playerName ?? 'No batter'} has the highest score in the current innings with ${batters[0]?.runs ?? 0} runs.`
            : /previous|last\s+over/i.test(question)
              ? `The previous available deliveries are ${match.deliveries.slice(-6).map(ball => ball.kind).join(', ') || 'unavailable'}.`
              : /run\s*rate|rate/i.test(question)
                ? `Current run rate: ${match.currentRunRate}.${match.requiredRunRate ? ` Required run rate: ${match.requiredRunRate}.` : ''}`
                : /target|need|runs/i.test(question)
                  ? match.remainingRuns === null ? 'No target or runs-required value is set yet.' : `${match.remainingRuns} runs are required from ${match.remainingBalls} balls.`
                  : match.summary
    }
    await db.aIConversation.createMany({
      data: [
        { userId: res.locals.user.id, matchId: match.id, runId: BigInt(match.runId), revision: match.revision,
          role: 'user', text: question },
        { userId: res.locals.user.id, matchId: match.id, runId: BigInt(match.runId), revision: match.revision,
          role: 'assistant', text: answer },
      ],
    })
    sendData(res, { answer, source, revision: match.revision, runId: match.runId })
  }))

  router.post('/matches/:id/simulate', requireRole('admin'), handle(async (req, res) => {
    current(req)
    const { kind } = z.object({ kind: z.enum(['dot', 'single', 'double', 'triple', 'four', 'six',
      'wicket', 'wide', 'no-ball']).optional() }).strict().parse(req.body ?? {})
    const ball = await matches.advance(kind)
    if (!ball) throw new AppError(409, 'UNAVAILABLE', 'Simulation is busy or complete.')
    sendData(res, ball)
  }))

  return router
}

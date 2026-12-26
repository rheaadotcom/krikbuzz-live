import { Router, type Request, type RequestHandler, type Response } from 'express'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import { z } from 'zod'
import type { PrismaClient, Role } from '../generated/prisma/client.js'
import type { AppConfig } from '../config/env.js'
import type { MatchService } from '../services/matchService.js'
import type { MatchState } from '../types/match.js'
import { AppError } from '../middleware/errorHandler.js'
import { sendData } from '../utils/apiResponse.js'

export interface AccountContext {
  db: PrismaClient
  config: Pick<AppConfig, 'JWT_SECRET' | 'JWT_EXPIRES_IN'>
}

const credentials = z.object({
  email: z.string().trim().email().max(254).toLowerCase(),
  password: z.string().min(8).refine(value => Buffer.byteLength(value) <= 72),
}).strict()
const signup = credentials.extend({ name: z.string().trim().min(1).max(64) })
const identity = { id: true, email: true, role: true, name: true } as const
const buckets = { '0-5': 'LOW', '6-10': 'MID', '11+': 'HIGH' } as const

function handle(fn: (req: Request, res: Response) => Promise<void>): RequestHandler {
  return (req, res, next) => {
    void fn(req, res).catch(error => {
      if (error instanceof z.ZodError) return next(new AppError(400, 'INVALID_INPUT', 'Check the request fields.'))
      if (error?.code === 'P2002') return next(new AppError(409, 'DUPLICATE', 'Already registered or submitted.'))
      next(error)
    })
  }
}

export function accountRoutes({ db, config }: AccountContext, matches: MatchService) {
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
    const answer = /rate/i.test(question) ? `Current run rate: ${match.currentRunRate}`
      : /target/i.test(question) ? `Target: ${match.target ?? 'not yet set'}`
      : /score|need|runs|wickets|overs/i.test(question) ? match.summary : 'Ask about the score, target or run rate.'
    sendData(res, { answer, source: 'scorecard', revision: match.revision })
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

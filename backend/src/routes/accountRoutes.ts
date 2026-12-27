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
import type { MatchInsight } from '../services/ai/aiService.js'
import { randomUUID } from 'node:crypto'
import type { Logger } from 'pino'
import { errorDetails } from '../utils/errors.js'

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
const bucketNames = { LOW: '0-5', MID: '6-10', HIGH: '11+' } as const
const chatPosts = new Map<string, number>()

type ScoreRow = {
  user: { id: string; name: string }
  result: { points: number; correct: boolean } | null
  status?: string
  createdAt?: Date
}

function scoreRows(rows: ScoreRow[]) {
  const scores = new Map<string, {
    id: string; name: string; points: number; correct: number; settled: number
    streak: number; _dates: Array<{ createdAt?: Date; correct: boolean }>
  }>()
  for (const row of rows) {
    const entry = scores.get(row.user.id) ?? {
      id: row.user.id, name: row.user.name, points: 0, correct: 0, settled: 0, streak: 0, _dates: [],
    }
    if (row.result && (row.status === undefined || row.status === 'settled')) {
      entry.points += row.result.points
      entry.correct += Number(row.result.correct)
      entry.settled++
      entry._dates.push({ createdAt: row.createdAt, correct: row.result.correct })
    }
    scores.set(row.user.id, entry)
  }
  return [...scores.values()].map(({ _dates, ...entry }) => {
    const ordered = _dates.sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0))
    for (const item of ordered) {
      if (!item.correct) break
      entry.streak++
    }
    return { ...entry, accuracy: entry.settled ? Math.round(entry.correct / entry.settled * 10000) / 100 : 0 }
  }).sort((a, b) =>
    b.points - a.points || b.correct - a.correct || b.accuracy - a.accuracy ||
    b.streak - a.streak || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
  ).map((entry, index) => ({ ...entry, rank: index + 1 }))
}

function pagination(query: Request['query']) {
  const parsed = z.object({
    page: z.coerce.number().int().min(1).max(1_000_000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }).parse(query)
  return { ...parsed, skip: (parsed.page - 1) * parsed.limit }
}

function quickModeration(message: string): { decision: 'approve' | 'reject' | 'hold'; reason: string } {
  if (/https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b[\w-]+\.(?:com|net|org|io|co|in|dev|gg|ly)(?:\/\S*)?\b/i.test(message)) {
    return { decision: 'reject', reason: 'Links are not allowed in match chat.' }
  }
  if (/\b(kill|murder|hurt|attack)\s+(you|them|him|her|yourself)\b|\b(?:i|we)(?:'ll| will)\s+(?:kill|murder|hurt|attack)\b/i.test(message)) {
    return { decision: 'reject', reason: 'Threatening content is not allowed.' }
  }
  if (/go back to (?:your|their) country|(?:race|religion|ethnicity).{0,30}(?:inferior|subhuman|should die)|\b(?:hate|despise)\s+(?:all\s+)?(?:immigrants|refugees|muslims|jews|christians|hindus|sikhs|atheists)\b/i.test(message)) {
    return { decision: 'reject', reason: 'Hateful content is not allowed.' }
  }
  if (/\b(?:fuck|shit|bitch|asshole|bastard|cunt|idiot|moron|stupid|dumbass)\b/i.test(message)) {
    return { decision: 'reject', reason: 'Abusive language is not allowed.' }
  }
  if (/(.)\1{9,}/i.test(message) || /(\b\w+\b)(?:\s+\1){4,}/i.test(message)) {
    return { decision: 'reject', reason: 'Spam is not allowed.' }
  }
  if (/^[\p{L}\p{N}\s,.'!?-]{1,120}$/u.test(message)) {
    return { decision: 'approve', reason: 'Passed automatic screening.' }
  }
  return { decision: 'hold', reason: 'Message needs a moderator review.' }
}

async function allowDatabaseThrottle(db: PrismaClient, key: string, limit: number, windowMs: number) {
  const throttle = (db as unknown as {
    securityThrottle?: {
      findUnique(args: unknown): Promise<{ count: number; resetAt: Date } | null>
      upsert(args: unknown): Promise<unknown>
      update(args: unknown): Promise<unknown>
    }
  }).securityThrottle
  if (!throttle) return true
  const now = Date.now()
  const resetAt = new Date(now + windowMs)
  const current = await throttle.findUnique({ where: { key } })
  if (!current || current.resetAt.getTime() <= now) {
    await throttle.upsert({ where: { key }, create: { key, count: 1, resetAt }, update: { count: 1, resetAt } })
    return true
  }
  if (current.count >= limit) return false
  await throttle.update({ where: { key }, data: { count: { increment: 1 } } })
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

export function accountRoutes({ db, config, ai }: AccountContext, matches: MatchService, logger: Logger) {
  const router = Router()
  const tokenOptions = { issuer: 'krikbuzz-live', audience: 'krikbuzz-fans' }
  const issue = (id: string) => jwt.sign({ jti: randomUUID() }, config.JWT_SECRET, {
    ...tokenOptions, subject: id, algorithm: 'HS256',
    expiresIn: config.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  })

  router.post('/auth/signup', handle(async (req, res) => {
    if (!await allowDatabaseThrottle(db, `signup:${req.ip}`, 10, 60 * 60 * 1000)) {
      throw new AppError(429, 'SIGNUP_RATE_LIMITED', 'Too many signup attempts. Try again later.')
    }
    const { name, email, password } = signup.parse(req.body)
    const passwordHash = await bcrypt.hash(password, 12)
    const user = await db.user.create({ data: { name, email, passwordHash, role: 'fan' }, select: identity })
    sendData(res, { user, token: issue(user.id) }, 201)
  }))

  router.post('/auth/login', handle(async (req, res) => {
    const { email, password } = credentials.parse(req.body)
    if (!await allowDatabaseThrottle(db, `login:${email}:${req.ip}`, 10, 15 * 60 * 1000)) {
      throw new AppError(429, 'LOGIN_RATE_LIMITED', 'Too many login attempts. Try again later.')
    }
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
        const revocations = (db as unknown as {
          jWTRevocation?: { findUnique(args: unknown): Promise<{ jti: string } | null> }
        }).jWTRevocation
        const authorize = () => {
          void db.user.findUnique({ where: { id }, select: identity }).then(user => {
            if (!user) return next(unauthorized)
            if (!roles.includes(user.role)) return next(new AppError(403, 'FORBIDDEN', 'Insufficient role.'))
            res.locals.user = user
            next()
          }).catch(next)
        }
        if (!claims.jti) {
          if (revocations) return next(unauthorized)
          authorize()
          return
        }
        const jti = String(claims.jti)
        if (!revocations) authorize()
        else void revocations.findUnique({ where: { jti } }).then(revoked => {
          if (revoked) return next(unauthorized)
          authorize()
        }).catch(next)
        return
      } catch { return next(unauthorized) }
    }
  }

  function current(req: Request) {
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(req.params.id)) {
      throw new AppError(400, 'INVALID_MATCH_ID', 'The match ID is invalid.')
    }
    const match = matches.getMatch(req.params.id)
    if (!match) throw new AppError(404, 'MATCH_NOT_FOUND', 'No match exists with that ID.')
    return match
  }

  router.get('/matches/:id/insights', handle(async (req, res) => {
    const match = current(req)
    let insight: MatchInsight
    try {
      insight = ai
        ? await ai.insight(match)
        : await new AIService({ AI_ENABLED: false } as AppConfig).insight(match)
    } catch (error) {
      logger.warn(errorDetails(error), 'AI match insight failed; using deterministic fallback')
      insight = await new AIService({ AI_ENABLED: false } as AppConfig).insight(match)
    }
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
  const scores = async (userId?: string) => {
    const rows = await db.prediction.findMany({
      where: userId ? { userId } : { status: 'settled', result: { isNot: null } },
      select: {
        user: { select: { id: true, name: true } }, status: true, createdAt: true,
        result: { select: { points: true, correct: true } },
      },
    })
    return scoreRows(rows as ScoreRow[])
  }

  router.get('/me', fan, handle(async (_req, res) => {
    const user = res.locals.user
    const [stats, global] = await Promise.all([scores(user.id), scores()])
    const own = stats[0] ?? { points: 0, correct: 0, settled: 0, streak: 0, accuracy: 0 }
    sendData(res, {
      user,
      avatarInitials: user.name.split(/\s+/).filter(Boolean).map((part: string) => part[0]).join('').slice(0, 2).toUpperCase(),
      stats: { ...own, rank: global.find(row => row.id === user.id)?.rank ?? null },
    })
  }))

  router.post('/me/signout', fan, handle(async (req, res) => {
    const token = req.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
    if (token) {
      try {
        const claims = jwt.verify(token, config.JWT_SECRET, { ...tokenOptions, algorithms: ['HS256'] })
        if (typeof claims !== 'string' && claims.jti && claims.exp) {
          await db.jWTRevocation.create({
            data: {
              jti: String(claims.jti),
              userId: res.locals.user.id,
              expiresAt: new Date(claims.exp * 1000),
            },
          }).catch(() => undefined)
        }
      } catch { /* The middleware already validated the token. */ }
    }
    sendData(res, { signedOut: true })
  }))

  router.get('/me/stats', fan, handle(async (_req, res) => {
    const user = res.locals.user
    const [own, global] = await Promise.all([scores(user.id), scores()])
    const stats = own[0] ?? { points: 0, correct: 0, settled: 0, streak: 0, accuracy: 0 }
    sendData(res, { ...stats, rank: global.find(row => row.id === user.id)?.rank ?? null })
  }))

  router.get('/leaderboard/global', handle(async (_req, res) => sendData(res, await scores())))

  router.get('/matches/:id/prediction-window', handle(async (req, res) => {
    const match = current(req)
    const frame = match.innings.at(-1)!
    const last = match.deliveries.at(-1)
    const started = last?.innings === frame.number ? last.overNumber : 0
    const over = started + 1
    const locked = match.status !== 'live' || over > 20
    sendData(res, {
      over: locked ? null : over,
      eligibleOver: locked ? null : over,
      runId: match.runId,
      innings: frame.number,
      status: locked ? match.status : 'open',
      secondsLeft: locked ? 0 : matches.predictionSecondsLeft(),
      locked,
      options: ['0-5', '6-10', '11+'],
    })
  }))

  router.get('/matches/:id/predictions/history', fan, handle(async (req, res) => {
    const match = current(req)
    const { page, limit, skip } = pagination(req.query)
    const where = { matchId: match.id, userId: res.locals.user.id }
    const [rows, total] = await Promise.all([
      db.prediction.findMany({
        where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip, take: limit,
        select: { id: true, runId: true, innings: true, over: true, bucket: true, status: true,
          createdAt: true, result: { select: { actualRuns: true, correct: true, points: true } } },
      }),
      db.prediction.count({ where }),
    ])
    sendData(res, {
      items: rows.map(row => ({ ...row, runId: Number(row.runId), bucket: bucketNames[row.bucket], result: row.result })),
      page, limit, total, totalPages: Math.ceil(total / limit),
    })
  }))

  router.post('/matches/:id/predictions', fan, handle(async (req, res) => {
    const { over, bucket } = z.object({
      over: z.number().int().min(1).max(20), bucket: z.enum(['0-5', '6-10', '11+']),
    }).strict().parse(req.body)
    const matchId = current(req).id
    let predictionData: { runId: number; innings: number }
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
      predictionData = { runId: match.runId, innings: frame.number }
    })
    const result = { over, bucket, locked: true, points: null, ...predictionData! }
    sendData(res, result, 201)
  }))

  router.get('/matches/:id/leaderboard', handle(async (req, res) => {
    const match = current(req)
    const rows = await db.prediction.findMany({
      where: { matchId: match.id, runId: BigInt(match.runId) },
      select: { user: { select: { id: true, name: true } }, result: { select: { points: true, correct: true } },
        status: true, createdAt: true },
    })
    sendData(res, scoreRows(rows as ScoreRow[]))
  }))

  router.get('/matches/:id/chat', handle(async (req, res) => {
    const match = current(req)
    const { page, limit, skip } = pagination(req.query)
    const order = z.enum(['newest', 'oldest']).default('newest').parse(req.query.order)
    const where = { matchId: match.id, status: 'approved' as const }
    const [rows, total] = await Promise.all([
      db.chatMessage.findMany({
        where, orderBy: { createdAt: order === 'newest' ? 'desc' : 'asc' }, skip, take: limit,
        select: { id: true, matchId: true, message: true, createdAt: true, user: { select: { name: true } } },
      }),
      db.chatMessage.count({ where }),
    ])
    sendData(res, {
      items: rows.map(({ user, ...row }) => ({ ...row, author: user.name })),
      page, limit, total, totalPages: Math.ceil(total / limit), order,
    })
  }))

  router.post('/matches/:id/chat', fan, handle(async (req, res) => {
    const { message } = z.object({ message: z.string().trim().min(1).max(500) }).strict().parse(req.body)
    const matchId = current(req).id
    const userId = res.locals.user.id
    const now = new Date()
    const restricted = await db.chatRestriction.findFirst({
      where: { userId, expiresAt: { gt: now } }, orderBy: { expiresAt: 'desc' },
    })
    if (restricted) throw new AppError(429, 'CHAT_RESTRICTED', 'Chat is temporarily unavailable.')

    const key = `${userId}:${matchId}`
    const lastPost = chatPosts.get(key) ?? 0
    const persistedRecent = await db.chatMessage.findFirst({
      where: { userId, matchId, createdAt: { gte: new Date(now.getTime() - 3_000) } },
      select: { id: true },
    })
    if (lastPost > now.getTime() - 3_000 || persistedRecent) {
      await db.chatRestriction.create({ data: {
        userId, reason: 'Repeated chat flooding.', expiresAt: new Date(now.getTime() + 60_000), createdBy: 'system',
      } })
      throw new AppError(429, 'CHAT_RATE_LIMITED', 'Wait before sending another chat message.')
    }

    const duplicate = await db.chatMessage.findFirst({
      where: {
        userId, matchId, message: { equals: message, mode: 'insensitive' },
        createdAt: { gte: new Date(now.getTime() - 60_000) },
      },
      select: { id: true },
    })
    if (duplicate) {
      await db.chatRestriction.create({ data: {
        userId, reason: 'Repeated duplicate chat message.', expiresAt: new Date(now.getTime() + 60_000), createdBy: 'system',
      } })
      throw new AppError(429, 'CHAT_DUPLICATE', 'Do not repeat the same message.')
    }
    chatPosts.set(key, now.getTime())

    let decision = quickModeration(message)
    if (decision.decision === 'hold' && ai?.isAvailable) {
      try {
        const advisory = await ai.moderate(message)
        if (advisory?.decision === 'reject') {
          decision = { decision: 'hold', reason: 'AI-assisted review flagged this message for moderator review.' }
        }
      } catch (error) {
        logger.warn(errorDetails(error), 'AI chat moderation failed; holding message for review')
      }
    }
    const status = decision.decision === 'approve' ? 'approved'
      : decision.decision === 'reject' ? 'rejected' : 'held'
    const chat = await db.chatMessage.create({
      data: {
        userId, matchId, message, status, moderationReason: decision.reason,
        moderatedAt: now, moderatedBy: 'system',
      },
      select: { id: true, matchId: true, message: true, status: true, moderationReason: true, createdAt: true },
    })
    if (status === 'rejected') {
      const recentRejections = await db.chatMessage.count({
        where: { userId, matchId, status: 'rejected', createdAt: { gte: new Date(now.getTime() - 10 * 60_000) } },
      })
      if (recentRejections >= 2) {
        await db.chatRestriction.create({ data: {
          userId, reason: 'Repeated rejected chat messages.', expiresAt: new Date(now.getTime() + 15 * 60_000),
          createdBy: 'system',
        } })
      }
      throw new AppError(403, 'CHAT_REJECTED', 'This message does not meet the chat guidelines.')
    }
    const response = { ...chat, status, author: res.locals.user.name }
    if (status === 'approved') {
      matches.publish('chat-message', response, matchId)
      sendData(res, response, 201)
    } else {
      sendData(res, response, 202)
    }
  }))

  router.post('/matches/:id/chat/:messageId/report', fan, handle(async (req, res) => {
    const matchId = current(req).id
    const messageId = z.string().uuid().parse(req.params.messageId)
    const { reason } = z.object({ reason: z.string().trim().min(1).max(240) }).strict().parse(req.body)
    const message = await db.chatMessage.findFirst({ where: { id: messageId, matchId }, select: { id: true } })
    if (!message) throw new AppError(404, 'CHAT_MESSAGE_NOT_FOUND', 'No chat message exists with that ID.')
    const report = await db.chatReport.create({
      data: { messageId, reporterId: res.locals.user.id, reason },
      select: { id: true, messageId: true, reason: true, createdAt: true },
    })
    sendData(res, report, 201)
  }))

  router.post('/matches/:id/chat/:messageId/moderate', requireRole('admin'), handle(async (req, res) => {
    const matchId = current(req).id
    const messageId = z.string().uuid().parse(req.params.messageId)
    const { status, reason } = z.object({
      status: z.enum(['approved', 'rejected', 'held']),
      reason: z.string().trim().max(240).optional(),
    }).strict().parse(req.body)
    const exists = await db.chatMessage.findFirst({ where: { id: messageId, matchId }, select: { id: true } })
    if (!exists) throw new AppError(404, 'CHAT_MESSAGE_NOT_FOUND', 'No chat message exists with that ID.')
    const chat = await db.chatMessage.update({
      where: { id: messageId },
      data: { status, moderationReason: reason ?? null, moderatedAt: new Date(), moderatedBy: res.locals.user.id },
      select: { id: true, matchId: true, message: true, status: true, moderationReason: true,
        createdAt: true, user: { select: { name: true } } },
    })
    const event = { id: chat.id, status, reason: chat.moderationReason }
    matches.publish('chat-moderation', event, matchId)
    if (status === 'approved') {
      matches.publish('chat-message', {
        id: chat.id, matchId, message: chat.message, createdAt: chat.createdAt, author: chat.user.name,
      }, matchId)
    }
    const { user, ...payload } = chat
    sendData(res, { ...payload, author: user.name })
  }))

  router.post('/matches/:id/ask', fan, handle(async (req, res) => {
    const { question } = z.object({ question: z.string().trim().min(1).max(500) }).strict().parse(req.body)
    const match = current(req)
    const limitKey = `${res.locals.user.id}:${req.ip}`
    if (!await allowDatabaseThrottle(db, `ask:${limitKey}`, 12, 60_000)) {
      throw new AppError(429, 'RATE_LIMITED', 'Wait before asking another match question.')
    }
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
      try {
        const generated = await ai.ask(question, match, history)
        answer = generated?.text ?? ''
        source = generated ? 'gemini' : 'rule-based'
      } catch (error) {
        logger.warn(errorDetails(error), 'AI match question failed; using rule-based fallback')
        answer = ''
        source = 'rule-based'
      }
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

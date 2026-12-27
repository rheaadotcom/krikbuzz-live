import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomBytes, randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'
import bcrypt from 'bcrypt'
import { createApp } from '../dist/app.js'
import { MatchService } from '../dist/services/matchService.js'
import { MemoryEventStore } from '../dist/services/memoryEventStore.js'
import { createLogger } from '../dist/utils/logger.js'

// Only persistence is stubbed. Exercise the real HTTP, hashing, JWT and role middleware.
test('signup, login, server roles and fan contracts', async t => {
  const logger = createLogger('silent')
  const matches = new MatchService(new MemoryEventStore(), logger)
  const config = { JWT_SECRET: randomBytes(32).toString('hex'), JWT_EXPIRES_IN: '1d' }
  let account
  let prediction
  const chats = []
  const restrictions = []
  const reports = []
  const revocations = new Set()
  const ai = {
    isAvailable: false,
    ask: async () => { throw new Error('Simulated Gemini failure') },
    insight: async () => { throw new Error('Simulated Gemini failure') },
    moderate: async () => { throw new Error('Simulated Gemini failure') },
  }
  const db = {
    user: {
      create({ data }) {
        if (account) throw Object.assign(new Error(), { code: 'P2002' })
        account = { ...data, id: randomUUID() }
        return { id: account.id, email: data.email, name: data.name, role: data.role }
      },
      async findUnique({ where }) {
        return account && (where.id === account.id || where.email === account.email) ? account : null
      },
    },
    $transaction: fn => fn(db),
    $queryRaw: () => [{ snapshot: matches.getMatch('demo') }],
    prediction: {
      create({ data }) {
        if (prediction) throw Object.assign(new Error(), { code: 'P2002' })
        prediction = data
      },
      findMany: () => [{
        id: randomUUID(), runId: 1n, innings: 1, over: 1, bucket: 'LOW', status: 'settled',
        createdAt: new Date(), user: account, result: { actualRuns: 4, correct: true, points: 10 },
      }],
      count: () => 1,
    },
    chatMessage: {
      create: ({ data }) => {
        const row = { ...data, id: randomUUID(), createdAt: new Date(), user: account }
        chats.push(row)
        return row
      },
      findFirst: async ({ where }) => chats.find(row =>
        (!where.id || row.id === where.id) &&
        (!where.matchId || row.matchId === where.matchId) &&
        (!where.userId || row.userId === where.userId) &&
        (!where.createdAt || row.createdAt >= where.createdAt.gte) &&
        (!where.message || row.message.toLowerCase() === where.message.equals.toLowerCase())
      ) ?? null,
      findMany: async ({ where }) => chats
        .filter(row => row.matchId === where.matchId && row.status === where.status)
        .map(row => ({ ...row, user: { name: row.user.name } })),
      count: async ({ where }) => chats.filter(row =>
        row.matchId === where.matchId && row.status === where.status &&
        (!where.createdAt || row.createdAt >= where.createdAt.gte)
      ).length,
      update: async ({ where, data }) => {
        const row = chats.find(item => item.id === where.id)
        Object.assign(row, data)
        return { ...row, user: { name: row.user.name } }
      },
    },
    chatRestriction: {
      findFirst: async ({ where }) => restrictions.find(row =>
        row.userId === where.userId && row.expiresAt > where.expiresAt.gt
      ) ?? null,
      create: async ({ data }) => { restrictions.push(data); return data },
    },
    chatReport: {
      create: async ({ data }) => {
        if (reports.some(row => row.messageId === data.messageId && row.reporterId === data.reporterId)) {
          throw Object.assign(new Error(), { code: 'P2002' })
        }
        const row = { ...data, id: randomUUID(), createdAt: new Date() }
        reports.push(row)
        return row
      },
    },
    aIConversation: {
      findMany: async () => [],
      createMany: () => ({ count: 2 }),
    },
    aIInsight: {
      upsert: () => ({ id: randomUUID() }),
    },
    securityThrottle: {
      findUnique: async () => null,
      upsert: async () => ({ count: 1 }),
      update: async () => ({ count: 2 }),
    },
    jWTRevocation: {
      findUnique: async ({ where }) => revocations.has(where.jti) ? { jti: where.jti } : null,
      create: async ({ data }) => { revocations.add(data.jti); return data },
    },
  }
  const server = createApp(matches, logger, 'http://localhost:5173', { db, config, ai }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port + '/api/'
  async function post(path, body, status, token) {
    const res = await fetch(base + path, { method: 'POST',
      headers: { 'content-type': 'application/json', ...(token && { authorization: 'Bearer ' + token }) },
      body: JSON.stringify(body),
    })
    assert.equal(res.status, status, path)
    return (await res.json()).data
  }
  const login = { email: 'Fan@example.com', password: randomBytes(18).toString('hex') }
  const form = { ...login, name: 'Fan' }
  await post('auth/signup', { ...form, role: 'admin' }, 400)
  await post('auth/signup', { ...form, password: 'x'.repeat(73) }, 400)
  const signup = await post('auth/signup', form, 201)
  assert.equal(signup.user.role, 'fan')
  assert.equal(signup.user.passwordHash, undefined)
  assert.ok(await bcrypt.compare(login.password, account.passwordHash))
  await post('auth/signup', form, 409)
  await post('auth/login', { ...login, password: 'incorrect' }, 401)
  const { token } = await post('auth/login', login, 200)
  assert.equal(jwt.verify(token, config.JWT_SECRET).sub, account.id)
  const path = 'matches/demo/'
  const window = await (await fetch(base + path + 'prediction-window')).json()
  assert.equal(window.data.over, 1)
  assert.equal(window.data.locked, false)
  const expired = jwt.sign({ sub: account.id }, config.JWT_SECRET, {
    expiresIn: -1, issuer: 'krikbuzz-live', audience: 'krikbuzz-fans',
  })
  await post(path + 'simulate', {}, 401)
  await post(path + 'simulate', {}, 401, token + 'x')
  await post(path + 'simulate', {}, 401, expired)
  await post(path + 'simulate', {}, 403, token)
  const pick = { over: 1, bucket: '0-5' }
  await post(path + 'predictions', pick, 201, token)
  assert.equal(prediction.bucket, 'LOW')
  await post(path + 'predictions', pick, 409, token)
  const hello = await post(path + 'chat', { message: 'hello' }, 201, token)
  assert.equal(hello.author, 'Fan')
  assert.equal(hello.status, 'approved')
  const history = await (await fetch(base + path + 'chat?order=oldest&limit=5')).json()
  assert.equal(history.data.items.length, 1)
  assert.equal(history.data.items[0].author, 'Fan')
  const predictionHistory = await (await fetch(base + path + 'predictions/history', {
    headers: { authorization: 'Bearer ' + token },
  })).json()
  assert.equal(predictionHistory.data.items.length, 1)
  assert.equal(predictionHistory.data.items[0].status, 'settled')
  const global = (await (await fetch(base + 'leaderboard/global')).json()).data[0]
  assert.equal(global.rank, 1)
  assert.equal(global.settled, 1)
  assert.equal(global.accuracy, 100)
  assert.equal(global.streak, 1)
  assert.equal((await (await fetch(base + 'me', { headers: { authorization: 'Bearer ' + token } })).json()).data.avatarInitials, 'F')
  assert.equal((await (await fetch(base + 'me/stats', {
    headers: { authorization: 'Bearer ' + token },
  })).json()).data.rank, 1)
  assert.equal((await fetch(base + path + 'chat?limit=101')).status, 400)
  await new Promise(resolve => setTimeout(resolve, 3_100))
  await post(path + 'chat', { message: 'Visit https://example.invalid' }, 403, token)
  await new Promise(resolve => setTimeout(resolve, 3_100))
  ai.isAvailable = true
  const held = await post(path + 'chat', { message: 'Cheering with emoji 🏏' }, 202, token)
  assert.equal(held.status, 'held')
  const insight = await (await fetch(base + path + 'insights')).json()
  assert.equal(insight.data.provider, 'rule-based')
  assert.equal((await post(path + 'ask', { question: 'score?' }, 200, token)).source, 'rule-based')
  await post(path + `chat/${held.id}/report`, { reason: 'Please review' }, 201, token)
  account.role = 'admin'
  await post(path + `chat/${held.id}/moderate`, { status: 'approved', reason: 'Reviewed' }, 200, token)
  const approvedHistory = await (await fetch(base + path + 'chat?order=oldest')).json()
  assert.equal(approvedHistory.data.total, 2)
  assert.equal((await (await fetch(base + path + 'leaderboard')).json()).data[0].points, 10)
  account.role = 'admin'
  await post(path + 'simulate', { kind: 'four' }, 200, token)
  await post(path + 'predictions', pick, 409, token)
  await post(path + 'simulate', { kind: 'dot' }, 200, token)
  const balls = await (await fetch(base + path + 'balls?since=1')).json()
  assert.deepEqual(balls.data.map(d => d.sequence), [2])
  assert.equal((await fetch(base + path + 'balls?since=-1')).status, 400)
  account.role = 'fan'
  await post(path + 'simulate', {}, 403, token)
  assert.equal((await post('me/signout', {}, 200, token)).signedOut, true)
  assert.equal((await fetch(base + 'me', { headers: { authorization: 'Bearer ' + token } })).status, 401)
})

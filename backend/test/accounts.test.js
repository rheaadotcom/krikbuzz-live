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
      findMany: () => [{ user: account, result: { correct: true, points: 10 } }],
    },
    chatMessage: { create: ({ data }) => ({ ...data, id: randomUUID() }) },
    aIConversation: {
      findMany: async () => [],
      createMany: () => ({ count: 2 }),
    },
    aIInsight: {
      upsert: () => ({ id: randomUUID() }),
    },
  }
  const server = createApp(matches, logger, 'http://localhost:5173', { db, config }).listen(0, '127.0.0.1')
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
  assert.equal((await post(path + 'chat', { message: 'hello' }, 201, token)).author, 'Fan')
  assert.equal((await post(path + 'ask', { question: 'score?' }, 200, token)).source, 'rule-based')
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
})

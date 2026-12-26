import assert from 'node:assert/strict'
import test from 'node:test'
import { Prisma } from '../dist/generated/prisma/client.js'
import { prepareDatabase } from '../dist/services/database.js'
import { errorDetails } from '../dist/utils/errors.js'
import { createLogger } from '../dist/utils/logger.js'

const logger = createLogger('silent')
const columns = Object.values(Prisma.ModelName).flatMap(model =>
  Object.keys(Prisma[`${model}ScalarFieldEnum`]).map(field => ({ name: `${model}.${field}` })))

test('a cold connection retries a real read with exponential backoff and stops after three attempts', async t => {
  const delays = []
  const log = { warn: ({ delayMs }) => delays.push(delayMs) }
  let attempts = 0
  const db = {
    async $connect() { attempts++ },
    async $queryRaw() {
      if (attempts < 3) throw Object.assign(new Error(), { code: 'P1001' })
      return columns
    },
  }
  await prepareDatabase(db, log)
  assert.equal(attempts, 3)
  assert.deepEqual(delays, [500, 1000])
  attempts = 0
  db.$queryRaw = t.mock.fn(async () => { throw new Error('Connection terminated due to connection timeout') })
  await assert.rejects(prepareDatabase(db, logger), /connection timeout/)
  assert.equal(db.$queryRaw.mock.callCount(), 3)
})

test('missing schema and authentication errors fail immediately without leaking driver messages', async () => {
  let attempts = 0
  const db = {
    async $connect() { attempts++ },
    async $queryRaw() { return columns.filter(c => c.name !== 'Ball.sequence') },
  }
  await assert.rejects(prepareDatabase(db, logger), /Ball.sequence.*migrate status/)
  assert.equal(attempts, 1)
  const failure = Object.assign(new Error('sensitive data'), {
    code: 'P2010', meta: { code: '28P01', message: 'sensitive data' },
  })
  db.$queryRaw = async () => { throw failure }
  await assert.rejects(prepareDatabase(db, logger), failure)
  assert.equal(attempts, 2)
  assert.deepEqual(errorDetails(failure), { code: 'P2010', cause: '28P01', detail: undefined })
  assert.equal(errorDetails({ code: 'P2010', meta: {
    driverAdapterError: { cause: { originalCode: '57P03' } },
  } }).cause, '57P03')
  assert.equal(errorDetails({ errorCode: 'P1001' }).code, 'P1001')
  assert.equal(errorDetails({ code: 'postgres://sensitive' }).code, 'UNKNOWN')
})

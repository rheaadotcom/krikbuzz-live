import { setTimeout as delay } from 'node:timers/promises'
import { PrismaPg } from '@prisma/adapter-pg'
import type { Logger } from 'pino'
import { Prisma, PrismaClient } from '../generated/prisma/client.js'
import { errorDetails, SchemaError } from '../utils/errors.js'
import { createLogger } from '../utils/logger.js'

export function openDatabase(connectionString: string, logger: Logger = createLogger()) {
  const adapter = new PrismaPg({
    connectionString, max: 6, connectionTimeoutMillis: 15_000, idleTimeoutMillis: 30_000,
    query_timeout: 30_000, keepAlive: true, enableChannelBinding: true,
  }, {
    onPoolError: error => logger.warn(errorDetails(error), 'Idle PostgreSQL connection failed'),
    onConnectionError: error => logger.warn(errorDetails(error), 'PostgreSQL transaction connection failed'),
  })
  return new PrismaClient({ adapter, transactionOptions: { maxWait: 30_000, timeout: 60_000 } })
}

const transient = new Set([
  'P1001', 'P1002', 'P1008', 'P1017', 'P2024', 'P2037', 'ECONNRESET', 'ECONNREFUSED',
  'EAI_AGAIN', 'ETIMEDOUT', '08001', '08006', '57P01', '57P03', '53300',
])

export async function prepareDatabase(db: PrismaClient, logger: Logger) {
  for (let attempt = 1; ; attempt++) {
    try {
      await db.$connect()
      // PrismaPg opens sockets lazily. Warm the pool and verify the schema in one read.
      const columns = await db.$queryRaw<{ name: string }[]>`
        SELECT table_name || '.' || column_name AS name
        FROM information_schema.columns WHERE table_schema = 'public'
      `
      const present = new Set(columns.map(column => column.name))
      // This schema uses the Prisma model and scalar field names directly in PostgreSQL.
      for (const model of Object.values(Prisma.ModelName)) {
        for (const field of Object.keys(Prisma[`${model}ScalarFieldEnum`])) {
          if (!present.has(`${model}.${field}`)) {
            throw new SchemaError(`Missing or inaccessible ${model}.${field}. Check permissions and prisma migrate status.`)
          }
        }
      }
      return
    } catch (error) {
      const details = errorDetails(error)
      if (attempt >= 3 || !transient.has(details.cause ?? details.code)) throw error
      const delayMs = 500 * 2 ** (attempt - 1)
      logger.warn({ ...details, attempt, delayMs }, 'Retrying Neon connection')
      await delay(delayMs)
    }
  }
}

export async function withDatabase(
  connectionString: string, logger: Logger, run: (db: PrismaClient) => Promise<void>,
) {
  const db = openDatabase(connectionString, logger)
  try {
    await prepareDatabase(db, logger)
    await run(db)
  } finally {
    await db.$disconnect()
  }
}

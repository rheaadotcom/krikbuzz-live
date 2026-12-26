import { withDatabase } from '../src/services/database.js'
import { PrismaEventStore } from '../src/services/prismaEventStore.js'
import { createDemoMatch } from '../src/services/matchEngine.js'
import { loadDatabaseConfig } from '../src/config/env.js'
import { errorDetails } from '../src/utils/errors.js'
import { createLogger } from '../src/utils/logger.js'

const logger = createLogger()
try {
  await withDatabase(loadDatabaseConfig().DATABASE_URL, logger, async db => {
    const saved = await new PrismaEventStore(db).initialize(createDemoMatch())
    logger.info({ matchId: saved.id, revision: saved.revision }, 'Demo match ready.')
  })
} catch (error) {
  logger.error(errorDetails(error), 'Demo seed failed')
  process.exitCode = 1
}

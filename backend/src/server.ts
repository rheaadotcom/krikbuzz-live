import { once } from 'node:events'
import { createServer } from 'node:http'
import { createApp } from './app.js'
import { loadConfig } from './config/env.js'
import { createSocketServer } from './realtime/socketServer.js'
import { MatchService } from './services/matchService.js'
import { withDatabase } from './services/database.js'
import { PrismaEventStore } from './services/prismaEventStore.js'
import { createLogger } from './utils/logger.js'
import { errorDetails } from './utils/errors.js'

function waitForShutdown() {
  return new Promise<NodeJS.Signals>(resolve => {
    function stop(signal: NodeJS.Signals) {
      process.off('SIGINT', stop)
      process.off('SIGTERM', stop)
      resolve(signal)
    }
    process.once('SIGINT', stop)
    process.once('SIGTERM', stop)
  })
}

let stage = 'configuration'
try {
  const config = loadConfig()
  const logger = createLogger(config.LOG_LEVEL)
  stage = 'database readiness'
  await withDatabase(config.DATABASE_URL, logger, async db => {
    stage = 'demo initialization'
    const matches = new MatchService(new PrismaEventStore(db), logger,
      config.SIMULATION_INTERVAL_MS, config.SIMULATION_RESTART_MS)
    await matches.initialize()

    stage = 'HTTP listen'
    const server = createServer(createApp(matches, logger, config.CLIENT_ORIGIN, { db, config }))
    server.listen(config.PORT, '0.0.0.0')
    await once(server, 'listening')
    const io = createSocketServer(server, matches, logger, config.CLIENT_ORIGIN)
    try {
      matches.start()
      logger.info({ port: config.PORT, persistence: matches.persistenceMode }, 'Krikbuzz Live backend started')
      const signal = await waitForShutdown()
      logger.info({ signal }, 'Shutting down backend')
    } finally {
      stage = 'shutdown'
      const stopped = matches.stop()
      for (const client of io.clients) client.terminate()
      io.close()
      await Promise.all([stopped, new Promise<void>(resolve => server.close(() => resolve()))])
    }
  })
  logger.info('Backend stopped')
} catch (error) {
  createLogger().fatal({ stage, ...errorDetails(error) }, 'Backend failed')
  process.exitCode = 1
}

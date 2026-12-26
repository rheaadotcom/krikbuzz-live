import { createServer } from 'node:http'
import { createApp } from './app.js'
import { loadConfig } from './config/env.js'
import { createSocketServer } from './realtime/socketServer.js'
import { MatchService } from './services/matchService.js'
import { openDatabase } from './services/database.js'
import { PrismaEventStore } from './services/prismaEventStore.js'
import { createLogger } from './utils/logger.js'

async function main(): Promise<void> {
  const config = loadConfig()
  const logger = createLogger(config.LOG_LEVEL)
  const db = openDatabase(config.DATABASE_URL)
  const eventStore = new PrismaEventStore(db)
  const matches = new MatchService(eventStore, logger)
  await matches.initialize()

  const app = createApp(matches, logger, config.CLIENT_ORIGIN, { db, config })
  const httpServer = createServer(app)
  const io = createSocketServer(httpServer, matches, logger, config.CLIENT_ORIGIN)

  httpServer.listen(config.PORT, '0.0.0.0', () => {
    matches.start()
    logger.info({
      port: config.PORT,
      persistence: matches.persistenceMode,
      clientOrigin: config.CLIENT_ORIGIN,
    }, 'Krikbuzz Live backend started')
  })

  const shutdown = (signal: string) => {
    logger.info({ signal }, 'Shutting down backend')
    matches.stop()
    for (const client of io.clients) client.terminate()
    io.close()
    httpServer.close(() => {
      void db.$disconnect().then(() => logger.info('Backend stopped'))
    })
  }
  process.once('SIGINT', () => shutdown('SIGINT'))
  process.once('SIGTERM', () => shutdown('SIGTERM'))
}

void main().catch(error => {
  console.error(error instanceof Error && error.message.startsWith('Missing or invalid configuration')
    ? error.message : 'Startup failed. Check Neon connectivity and migrations.')
  process.exitCode = 1
})

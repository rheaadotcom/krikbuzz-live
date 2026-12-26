import { accountRoutes, type AccountContext } from './routes/accountRoutes.js'
import cors from 'cors'
import express, { type Express, type RequestHandler } from 'express'
import type { Logger } from 'pino'
import { healthController } from './controllers/healthController.js'
import { createMatchRouter } from './routes/matchRoutes.js'
import type { MatchService } from './services/matchService.js'
import { AppError, createErrorHandler, notFoundHandler } from './middleware/errorHandler.js'

function requestLogger(logger: Logger): RequestHandler {
  return (request, response, next) => {
    const startedAt = Date.now()
    response.once('finish', () => {
      logger.info({
        method: request.method,
        path: request.path,
        statusCode: response.statusCode,
        durationMs: Date.now() - startedAt,
      }, 'http_request')
    })
    next()
  }
}

export function createApp(
  matches: MatchService,
  logger: Logger,
  clientOrigins: string,
  accounts?: AccountContext,
): Express {
  const app = express()
  const allowedOrigins = clientOrigins.split(',').map(origin => origin.trim()).filter(Boolean)

  app.use(cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true)
        return
      }
      callback(new AppError(403, 'CORS_ORIGIN_DENIED', 'This origin is not allowed.'))
    },
  }))
  app.use(express.json({ limit: '16kb' }))
  app.use(requestLogger(logger))
  app.get('/api/health', healthController(matches))
  app.use('/api/matches', createMatchRouter(matches))
  if (accounts) app.use('/api', accountRoutes(accounts, matches))
  app.use(notFoundHandler())
  app.use(createErrorHandler(logger))

  return app
}

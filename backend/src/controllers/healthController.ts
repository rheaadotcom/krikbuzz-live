import type { RequestHandler } from 'express'
import type { MatchService } from '../services/matchService.js'
import { sendData } from '../utils/apiResponse.js'

export function healthController(matches: MatchService): RequestHandler {
  return (_request, response) => {
    sendData(response, {
      status: 'ok',
      simulation: matches.isRunning ? 'running' : 'stopped',
      persistence: matches.persistenceMode,
      timestamp: new Date().toISOString(),
    })
  }
}

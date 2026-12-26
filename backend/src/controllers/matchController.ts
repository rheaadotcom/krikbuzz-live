import type { RequestHandler } from 'express'
import { z } from 'zod'
import type { MatchService } from '../services/matchService.js'
import { sendData, sendError } from '../utils/apiResponse.js'

const matchIdSchema = z.string().min(1).max(64).regex(/^[a-z0-9-]+$/)

function readMatchId(id: string, response: Parameters<RequestHandler>[1]): string | null {
  const parsed = matchIdSchema.safeParse(id)
  if (!parsed.success) {
    sendError(response, 400, 'INVALID_MATCH_ID', 'Match IDs may contain lowercase letters, digits, and hyphens.')
    return null
  }
  return parsed.data
}

export function listMatches(matches: MatchService): RequestHandler {
  return (_request, response) => sendData(response, matches.listMatches())
}

export function getMatch(matches: MatchService): RequestHandler {
  return (request, response) => {
    const id = readMatchId(request.params.id, response)
    if (!id) return
    const match = matches.getMatch(id)
    if (!match) {
      sendError(response, 404, 'MATCH_NOT_FOUND', 'No match exists with that ID.')
      return
    }
    sendData(response, match)
  }
}

export function getScorecard(matches: MatchService): RequestHandler {
  return (request, response) => {
    const id = readMatchId(request.params.id, response)
    if (!id) return
    const scorecard = matches.getScorecard(id)
    if (!scorecard) {
      sendError(response, 404, 'MATCH_NOT_FOUND', 'No match exists with that ID.')
      return
    }
    sendData(response, scorecard)
  }
}

export function getBalls(matches: MatchService): RequestHandler {
  return (request, response) => {
    const id = readMatchId(request.params.id, response)
    if (!id) return
    const balls = matches.getBalls(id)
    if (!balls) {
      sendError(response, 404, 'MATCH_NOT_FOUND', 'No match exists with that ID.')
      return
    }
    const cursor = z.string().regex(/^\d+$/).transform(Number).refine(Number.isSafeInteger)
      .safeParse(request.query.since ?? '0')
    if (!cursor.success) {
      sendError(response, 400, 'INVALID_CURSOR', 'since must be a non-negative integer.')
      return
    }
    sendData(response, balls.filter(ball => ball.sequence > cursor.data))
  }
}

export function getCommentary(matches: MatchService): RequestHandler {
  return (request, response) => {
    const id = readMatchId(request.params.id, response)
    if (!id) return
    const commentary = matches.getCommentary(id)
    if (!commentary) {
      sendError(response, 404, 'MATCH_NOT_FOUND', 'No match exists with that ID.')
      return
    }
    sendData(response, commentary)
  }
}

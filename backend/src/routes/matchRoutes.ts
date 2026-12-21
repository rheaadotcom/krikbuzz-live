import { Router } from 'express'
import {
  getBalls,
  getCommentary,
  getMatch,
  getScorecard,
  listMatches,
} from '../controllers/matchController.js'
import type { MatchService } from '../services/matchService.js'

export function createMatchRouter(matches: MatchService): Router {
  const router = Router()
  router.get('/', listMatches(matches))
  router.get('/:id/scorecard', getScorecard(matches))
  router.get('/:id/balls', getBalls(matches))
  router.get('/:id/commentary', getCommentary(matches))
  router.get('/:id', getMatch(matches))
  return router
}

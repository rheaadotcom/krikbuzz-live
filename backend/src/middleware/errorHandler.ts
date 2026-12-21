import type { ErrorRequestHandler, RequestHandler } from 'express'
import type { Logger } from 'pino'
import { sendError } from '../utils/apiResponse.js'

export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'AppError'
  }
}

export function notFoundHandler(): RequestHandler {
  return (_request, response) => {
    sendError(response, 404, 'NOT_FOUND', 'The requested resource was not found.')
  }
}

export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, request, response, _next) => {
    if (error instanceof AppError) {
      sendError(response, error.status, error.code, error.message)
      return
    }
    logger.error({ err: error, method: request.method, path: request.path }, 'Unhandled request error')
    sendError(response, 500, 'INTERNAL_ERROR', 'An unexpected error occurred.')
  }
}

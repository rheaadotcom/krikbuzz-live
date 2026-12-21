import type { Response } from 'express'
import type { ApiFailure, ApiSuccess } from '../types/match.js'

export function sendData<T>(response: Response<ApiSuccess<T>>, data: T, status = 200): void {
  response.status(status).json({ data })
}

export function sendError(
  response: Response<ApiFailure>,
  status: number,
  code: string,
  message: string,
): void {
  response.status(status).json({ error: { code, message } })
}

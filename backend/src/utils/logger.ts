import pino from 'pino'

export function createLogger(level: pino.LevelWithSilent = 'info') {
  return pino({
    level,
    base: { service: 'krikbuzz-live-api' },
    redact: {
      paths: ['req.headers.authorization', 'JWT_SECRET', 'DATABASE_URL', 'DIRECT_URL', 'password', 'passwordHash', 'token'],
      censor: '[REDACTED]',
    },
  })
}

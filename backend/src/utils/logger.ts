import pino from 'pino'

export function createLogger(level: pino.Level = 'info') {
  return pino({
    level,
    base: { service: 'krikbuzz-live-api' },
    redact: {
      paths: ['req.headers.authorization', 'SUPABASE_SERVICE_ROLE_KEY'],
      censor: '[REDACTED]',
    },
  })
}

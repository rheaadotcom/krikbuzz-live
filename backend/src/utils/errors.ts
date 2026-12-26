import { ConfigurationError } from '../config/env.js'

export class SchemaError extends Error {}

const hints: Record<string, string> = {
  P1000: 'Check Neon credentials and role.',
  P1001: 'Check the Neon endpoint, DNS and network access.',
  P1011: 'Check the TLS certificate and hostname.',
  P2024: 'Check pool usage and long-running queries.',
  P2028: 'Check transaction acquisition time and duration.',
  P2037: 'Check connection limits and pool usage.',
  EADDRINUSE: 'The configured port is already in use.',
}

// Driver messages, stacks and Prisma metadata can contain connection strings or query data.
function codeOf(value: unknown): string | undefined {
  if (!value || typeof value !== 'object') return
  const { code, errorCode, originalCode } = value as { code?: unknown; errorCode?: unknown; originalCode?: unknown }
  const id = code ?? errorCode ?? originalCode
  if (typeof id === 'string' && /^[A-Z0-9_]{4,48}$/.test(id)) return id
  if (value instanceof Error && /connection timeout|timeout exceeded when trying to connect|query read timeout/i.test(value.message)) {
    return 'ETIMEDOUT'
  }
}

export function errorDetails(error: unknown) {
  if (error instanceof ConfigurationError) return { code: 'INVALID_CONFIG', detail: error.message }
  if (error instanceof SchemaError) return { code: 'SCHEMA_MISMATCH', detail: error.message }
  const nested = error as { meta?: { driverAdapterError?: { cause?: unknown } }; cause?: unknown } | null
  const cause = codeOf(nested?.meta?.driverAdapterError?.cause) ?? codeOf(nested?.meta) ?? codeOf(nested?.cause)
  const code = codeOf(error) ?? cause ?? 'UNKNOWN'
  return { code, cause: cause !== code ? cause : undefined, detail: hints[code] }
}

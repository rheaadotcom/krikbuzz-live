import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { z } from 'zod'

// Both src/config and dist/config are two levels below the backend env file.
dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) })

function neonUrl(pooled: boolean) {
  return z.string().transform((value, ctx) => {
    const url = URL.parse(value)
    const params = url?.searchParams
    if (!url || !params || !['postgres:', 'postgresql:'].includes(url.protocol)
      || !url.hostname.endsWith('.neon.tech') || url.hostname.split('.')[0].endsWith('-pooler') !== pooled
      || url.pathname.length < 2 || url.hash || params.has('host') || params.has('ssl')
      || params.getAll('sslmode').length !== 1 || !['require', 'verify-full'].includes(params.get('sslmode')!)
      || params.getAll('sslaccept').some(mode => mode !== 'strict')) {
      ctx.addIssue({ code: 'custom', message: 'Expected a Neon PostgreSQL URL with verified TLS' })
      return z.NEVER
    }
    // pg parses SSL settings from the URL in preference to a separate ssl object.
    params.set('sslmode', 'verify-full')
    if (!pooled) {
      params.set('sslaccept', 'strict')
      if (!params.has('connect_timeout')) params.set('connect_timeout', '15')
    }
    return url.toString()
  })
}

const database = z.object({ DATABASE_URL: neonUrl(true), DIRECT_URL: neonUrl(false) })
const schema = database.extend({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  SIMULATION_INTERVAL_MS: z.coerce.number().int().min(100).max(3000).default(1800),
  SIMULATION_RESTART_MS: z.coerce.number().int().min(0).max(60000).default(15000),
  CLIENT_ORIGIN: z.string().url().default('http://localhost:5173'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  JWT_SECRET: z.string().trim().min(32),
  JWT_EXPIRES_IN: z.string().regex(/^[1-9]\d{0,5}[smhd]$/).default('1d'),
  AI_PROVIDER: z.enum(['gemini', 'mock']).default('gemini'),
  GEMINI_API_KEY: z.string().trim().optional(),
  GEMINI_MODEL: z.string().trim().min(1).default('gemini-2.5-flash'),
  AI_ENABLED: z.enum(['true', 'false']).transform(value => value === 'true').default('false'),
  AI_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(10000),
})

export class ConfigurationError extends Error {}

function validate<T extends { DATABASE_URL?: string; DIRECT_URL: string }>(
  schema: z.ZodType<T, z.ZodTypeDef, unknown>, source: NodeJS.ProcessEnv,
): T {
  const config = schema.safeParse(source)
  if (!config.success) throw new ConfigurationError('Missing or invalid configuration: ' +
    config.error.issues.map(issue => issue.path.join('.')).join(', '))
  const { DATABASE_URL, DIRECT_URL } = config.data
  if (DATABASE_URL && DIRECT_URL) {
    const pooled = new URL(DATABASE_URL)
    const direct = new URL(DIRECT_URL)
    if (pooled.hostname.replace('-pooler.', '.') !== direct.hostname || pooled.pathname !== direct.pathname) {
      throw new ConfigurationError('DATABASE_URL and DIRECT_URL must target the same Neon endpoint and database')
    }
  }
  return config.data
}

// The CLI also supports offline validate/generate and direct-only migration jobs.
export function migrationUrl(source: NodeJS.ProcessEnv = process.env) {
  if (!source.DIRECT_URL) return undefined
  return validate(database.partial({ DATABASE_URL: true }), source).DIRECT_URL
}

export function loadDatabaseConfig(source: NodeJS.ProcessEnv = process.env) {
  return validate(database, source)
}

export type AppConfig = z.infer<typeof schema>
export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  return validate(schema, source)
}

import 'dotenv/config'
import { z } from 'zod'

const neonUrl = z.string().url().refine(value => {
  try {
    const url = new URL(value)
    return ['postgres:', 'postgresql:'].includes(url.protocol) && url.hostname.endsWith('.neon.tech')
      && ['require', 'verify-full'].includes(url.searchParams.get('sslmode') ?? '')
  } catch { return false }
}, 'Expected a Neon PostgreSQL URL with TLS')

const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CLIENT_ORIGIN: z.string().url().default('http://localhost:5173'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: neonUrl,
  DIRECT_URL: neonUrl.refine(url => !url.includes('-pooler.'), 'Use a direct Neon endpoint'),
  JWT_SECRET: z.string().trim().min(32),
  JWT_EXPIRES_IN: z.string().regex(/^[1-9]\d{0,5}[smhd]$/).default('1d'),
})

export type AppConfig = z.infer<typeof schema>
export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const config = schema.safeParse(source)
  if (!config.success) throw new Error('Missing or invalid configuration: ' +
    config.error.issues.map(issue => issue.path.join('.')).join(', '))
  return config.data
}

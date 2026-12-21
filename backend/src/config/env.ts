import 'dotenv/config'
import { z } from 'zod'

const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CLIENT_ORIGIN: z.string().url().default('http://localhost:5173'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  SUPABASE_URL: z.string().url().optional().or(z.literal('')),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional().or(z.literal('')),
}).superRefine((value, context) => {
  const hasUrl = Boolean(value.SUPABASE_URL)
  const hasKey = Boolean(value.SUPABASE_SERVICE_ROLE_KEY)
  if (hasUrl !== hasKey) {
    context.addIssue({
      code: 'custom',
      message: 'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured together',
      path: [hasUrl ? 'SUPABASE_SERVICE_ROLE_KEY' : 'SUPABASE_URL'],
    })
  }
})

export type AppConfig = z.infer<typeof schema>

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  return schema.parse(source)
}

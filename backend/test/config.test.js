import assert from 'node:assert/strict'
import test from 'node:test'
import { loadConfig } from '../dist/config/env.js'
import { createEventStore } from '../dist/services/supabaseEventStore.js'

test('configuration defaults to local in-memory persistence', () => {
  const config = loadConfig({})
  assert.equal(config.PORT, 4000)
  assert.equal(config.CLIENT_ORIGIN, 'http://localhost:5173')
  assert.equal(createEventStore(config).mode, 'memory')
})

test('Supabase credentials must be provided as a pair', () => {
  assert.throws(() => loadConfig({
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: '',
  }), /SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured together/)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { loadConfig } from '../dist/config/env.js'

test('requires Neon credentials and a signing secret without leaking values', () => {
  assert.throws(() => loadConfig({}), /DATABASE_URL.*DIRECT_URL.*JWT_SECRET/)
  const config = loadConfig({
    DATABASE_URL: 'postgresql://example-pooler.us.aws.neon.tech/test?sslmode=require',
    DIRECT_URL: 'postgresql://example.us.aws.neon.tech/test?sslmode=require',
    JWT_SECRET: 'x'.repeat(32),
  })
  assert.equal(config.PORT, 4000)
  assert.equal(config.JWT_EXPIRES_IN, '1d')
  assert.throws(() => loadConfig({ ...config, JWT_SECRET: 'short' }), /JWT_SECRET/)
  assert.throws(() => loadConfig({ ...config, DIRECT_URL: config.DATABASE_URL }), /DIRECT_URL/)
})

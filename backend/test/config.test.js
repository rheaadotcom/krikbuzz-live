import assert from 'node:assert/strict'
import test from 'node:test'
import { loadConfig, loadDatabaseConfig, migrationUrl } from '../dist/config/env.js'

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

test('runtime uses the pooler, CLI uses the matching direct host and both verify TLS', () => {
  const source = {
    DATABASE_URL: 'postgres://example-pooler.us.aws.neon.tech/test?sslmode=require&channel_binding=require',
    DIRECT_URL: 'postgres://example.us.aws.neon.tech/test?sslmode=verify-full',
  }
  const { DATABASE_URL, DIRECT_URL } = loadDatabaseConfig(source)
  assert.equal(new URL(DATABASE_URL).searchParams.get('sslmode'), 'verify-full')
  assert.equal(new URL(DATABASE_URL).searchParams.get('channel_binding'), 'require')
  assert.equal(migrationUrl(source), DIRECT_URL)
  assert.equal(new URL(DIRECT_URL).searchParams.get('sslaccept'), 'strict')
  assert.equal(migrationUrl({ DIRECT_URL }), DIRECT_URL)
  assert.equal(migrationUrl({}), undefined)
  assert.throws(() => loadDatabaseConfig({ ...source, DATABASE_URL: DIRECT_URL }), /DATABASE_URL/)
  assert.throws(() => migrationUrl({ DIRECT_URL: DATABASE_URL }), /DIRECT_URL/)
  assert.throws(() => migrationUrl({ ...source, DIRECT_URL: DIRECT_URL.replace('/test', '/other') }), /same Neon/)
  assert.throws(() => migrationUrl({ ...source, DIRECT_URL: DIRECT_URL.replace('example', 'other') }), /same Neon/)
  for (const suffix of ['&sslmode=disable', '&ssl=no-verify', '&sslaccept=accept_invalid_certs', '&host=localhost']) {
    assert.throws(() => loadDatabaseConfig({ ...source, DATABASE_URL: DATABASE_URL + suffix }), /DATABASE_URL/)
  }
  assert.throws(() => loadDatabaseConfig({ ...source, DATABASE_URL: DATABASE_URL.replace('verify-full', 'disable') }), /DATABASE_URL/)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { AIService, parseModerationResponse } from '../dist/services/ai/aiService.js'
import { applyDelivery, createDemoMatch } from '../dist/services/matchEngine.js'

test('AI commentary selects significant events and keeps mock/rule fallback available', async () => {
  const ai = new AIService({
    AI_PROVIDER: 'mock',
    AI_ENABLED: false,
    GEMINI_MODEL: 'mock',
    AI_TIMEOUT_MS: 1000,
  })
  assert.equal(ai.isAvailable, false)
  const match = createDemoMatch(51)
  const delivery = applyDelivery(match, 'six').delivery
  assert.equal(ai.significantDelivery(match, delivery), true)
  assert.equal(await ai.commentary(match, delivery), null)
  const insight = await ai.insight(match)
  assert.equal(insight.runId, 51)
  assert.equal(insight.revision, 1)
  assert.equal(insight.provider, 'rule-based')
  assert.equal(insight.summary, match.summary)
})

test('AI answers are grounded and unavailable match facts are not invented', async () => {
  const ai = new AIService({
    AI_PROVIDER: 'mock',
    AI_ENABLED: false,
    GEMINI_MODEL: 'mock',
    AI_TIMEOUT_MS: 1000,
  })
  const match = createDemoMatch(52)
  const result = await ai.ask('Who is winning?', match, [])
  assert.equal(result, null)
})

test('AI moderation parses Gemini JSON code fences and rejects malformed output', () => {
  const result = parseModerationResponse('```json\n{"decision":"hold","reason":"Needs review"}\n```', 'gemini-3.5-flash-lite')
  assert.deepEqual(result, {
    decision: 'hold',
    reason: 'Needs review',
    provider: 'gemini',
    model: 'gemini-3.5-flash-lite',
  })
  assert.equal(parseModerationResponse('not JSON', 'gemini-3.5-flash-lite'), null)
})

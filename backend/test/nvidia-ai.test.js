import test from 'node:test'
import assert from 'node:assert/strict'
import { enrichWithAI } from '../src/integrations/ai.client.js'
import { aiConfiguration } from '../src/integrations/ai-config.js'
import { analyzeSources } from '../src/services/source-analysis.js'
const model = 'z-ai/glm-5.3-flash'
const fixture = () => analyzeSources('test', [{ repository: { id: 1, fullName: 'owner/test', url: 'https://github.com/owner/test' }, commit: 'a'.repeat(40), paths: ['src/a.js'], files: [{ path: 'src/a.js', text: 'const x = 1;' }] }])
const empty = { summary: 'Разбор проверок', components: [], recommendations: [], limitations: [], riskAssessments: [] }

test('NVIDIA sends Bearer key to the fixed build.nvidia.com endpoint and preserves graph', async () => {
  const snapshot = fixture(), edges = JSON.stringify(snapshot.edges)
  await enrichWithAI(snapshot, { key: 'nvapi-test', model, fetchImpl: async (url, options) => {
    assert.equal(url, 'https://integrate.api.nvidia.com/v1/chat/completions')
    assert.equal(options.headers.Authorization, 'Bearer nvapi-test')
    assert.equal(options.redirect, 'error')
    const body = JSON.parse(options.body)
    assert.equal(body.model, model); assert.equal(body.stream, false); assert.equal(body.tools, undefined)
    return Response.json({ model, choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(empty) } }] })
  } })
  assert.equal(snapshot.meta.ai.provider, 'nvidia')
  assert.equal(snapshot.meta.ai.status, 'completed')
  assert.equal(snapshot.meta.ai.actualModel, model)
  assert.equal(JSON.stringify(snapshot.edges), edges)
})

test('NVIDIA reasoning output in <think> tags is ignored before parsing JSON', async () => {
  const snapshot = fixture()
  await enrichWithAI(snapshot, { key: 'nvapi-test', model: 'deepseek-ai/deepseek-r1', fetchImpl: async () => Response.json({ choices: [{ finish_reason: 'stop', message: { content: '<think>рассуждение {не json}</think>\n```json\n' + JSON.stringify(empty) + '\n```' } }] }) })
  assert.equal(snapshot.meta.ai.status, 'completed')
})

test('NVIDIA missing key or invalid model never sends request', async () => {
  for (const options of [{ key: '', model }, { key: 'test', model: '' }, { key: 'test', model: 'https://other.example/model' }, { key: 'test\nsecret', model }]) {
    const snapshot = fixture()
    await enrichWithAI(snapshot, { ...options, fetchImpl: async () => assert.fail('invalid config must not make request') })
    assert.notEqual(snapshot.meta.ai.status, 'completed')
  }
  assert.equal(aiConfiguration({ key: 'test', model }).error, null)
  assert.equal(aiConfiguration({ key: 'test' }).model, model)
})

test('NVIDIA errors preserve existing reports without fallback requests', async () => {
  for (const status of [401, 402, 403, 404, 429, 500]) {
    const snapshot = fixture(), before = JSON.stringify(snapshot.reports)
    let calls = 0
    await enrichWithAI(snapshot, { key: 'test', model, fetchImpl: async () => { calls++; return new Response('', { status }) } })
    assert.equal(calls, 1)
    assert.equal(snapshot.meta.ai.status, 'unavailable')
    assert.match(snapshot.meta.ai.reason, /NVIDIA/)
    assert.equal(JSON.stringify(snapshot.reports), before)
  }
})

test('NVIDIA distinguishes timeout from invalid JSON and retains findings', async () => {
  for (const [failureCode, fetchImpl] of [
    ['timeout', async () => { throw new DOMException('timeout', 'TimeoutError') }],
    ['invalid_response', async () => Response.json({ choices: [{ finish_reason: 'stop', message: { content: 'invalid JSON' } }] })],
  ]) {
    const snapshot = fixture(), before = JSON.stringify(snapshot.reports)
    await enrichWithAI(snapshot, { key: 'test', model, fetchImpl })
    assert.equal(snapshot.meta.ai.failureCode, failureCode)
    assert.equal(snapshot.meta.ai.status, failureCode === 'timeout' ? 'unavailable' : 'invalid_response')
    assert.ok(snapshot.meta.ai.completedAt > 0)
    assert.equal(JSON.stringify(snapshot.reports), before)
  }
})

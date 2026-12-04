import test from 'node:test'
import assert from 'node:assert/strict'
import { requestAI } from '../src/integrations/ai-transport.js'
const reset = () => Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } })
test('network reset is retried with same payload, bounded pauses and no provider change', async () => {
  let calls = 0
  const pauses = [], options = { body: 'same payload', signal: AbortSignal.timeout(1000) }
  const result = await requestAI('https://fixed.example', options, { retry: true, wait: async ms => pauses.push(ms), fetchImpl: async (url, opts) => {
    assert.equal(url, 'https://fixed.example'); assert.equal(opts, options)
    if (++calls < 3) throw reset()
    return Response.json({ ok: true })
  } })
  assert.equal(calls, 3); assert.deepEqual(pauses, [500, 1500]); assert.equal(JSON.parse(result.text).ok, true)
})
test('persistent reset stops after three attempts; cancellation never sends another request', async () => {
  let calls = 0
  await assert.rejects(requestAI('https://fixed.example', {}, { retry: true, wait: async () => {}, fetchImpl: async () => { calls++; throw reset() } }))
  assert.equal(calls, 3)
  const controller = new AbortController(); calls = 0
  await assert.rejects(requestAI('https://fixed.example', { signal: controller.signal }, { retry: true, wait: async () => controller.abort(), fetchImpl: async () => { calls++; throw reset() } }))
  assert.equal(calls, 1)
})
test('payment, auth and HTTP failures are never retried', async () => {
  for (const status of [401,402,403,429,500,503]) {
    let calls = 0
    const result = await requestAI('https://fixed.example', {}, { retry: true, fetchImpl: async () => { calls++; return new Response('', { status }) } })
    assert.equal(calls, 1); assert.equal(result.response.status, status)
  }
})
test('connection reset while reading response is retried, invalid JSON is returned for validation without retry', async () => {
  let calls = 0
  const result = await requestAI('https://fixed.example', {}, { retry: true, wait: async () => {}, fetchImpl: async () => ++calls === 1 ? new Response(new ReadableStream({ start(c) { c.error(reset()) } })) : new Response('bad json') })
  assert.equal(calls, 2); assert.equal(result.text, 'bad json')
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { enrichWithAI } from '../src/integrations/ai.client.js'
import { analyzeSources } from '../src/services/source-analysis.js'
import { validateSnapshot } from '../src/analysis/snapshot-validation.js'
import { selectFiles, redact } from '../src/analysis/file-selection.js'
import { classifyComponent } from '../src/analysis/component-classifier.js'

const repository = { id: 1, fullName: 'owner/test', url: 'https://github.com/owner/test', defaultBranch: 'main' }
function fixture() { return analyzeSources('test', [{ repository, commit: 'a'.repeat(40), paths: ['src/a.js', 'lib/b.js', 'README'], files: [{ path: 'src/a.js', text: "import '../lib/b.js';" }, { path: 'lib/b.js', text: "import '../src/a.js';" }, { path: 'README', text: 'Public source' }] }]) }

test('bounded selection excludes secrets, symlinks, lockfiles and distributes source folders', () => {
  const paths = ['README', 'package.json', '.env.json', 'key.pem', 'node_modules/a.js', 'secret.json', 'package-lock.json', ...Array.from({ length: 30 }, (_, i) => `frontend/${i}.js`), 'backend/server.js']
  const tree = paths.map((path) => ({ path, type: 'blob', size: 10, mode: '100644' }))
  tree.push({ path: 'symlink.js', type: 'blob', size: 10, mode: '120000' })
  const first = selectFiles(tree), second = selectFiles([...tree].reverse())
  assert.equal(first.selected.length, 33)
  assert.ok(first.selected.some((f) => f.path === 'README'))
  assert.ok(first.selected.some((f) => f.path === 'backend/server.js'))
  assert.ok(!first.selected.some((f) => /secret|symlink|lock|\.env|\.pem|node_modules/.test(f.path)))
  assert.deepEqual(first, second)
  assert.equal(redact('password="sensitivevalue"'), 'password="[REDACTED]"')
  assert.equal(redact('nvapi-' + 'x'.repeat(60)), '[REDACTED]')
})
test('classifier uses exact path segments and service-directory precedence', () => {
  assert.equal(classifyComponent('routes').role, 'router')
  assert.equal(classifyComponent('services/tests').role, 'test')
  assert.equal(classifyComponent('models').type, 'module')
  assert.equal(classifyComponent('mycontrollers').role, 'module')
  assert.equal(classifyComponent('public').type, 'frontend')
})
test('snapshot contract validates real graph with cycles, rejects dangling edges and invalid types', () => {
  const snapshot = fixture()
  assert.equal(validateSnapshot(snapshot), snapshot)
  assert.ok(snapshot.reports.some((r) => r.title.includes('Циклическая')))
  assert.ok(snapshot.nodes.every((n) => n.health === undefined))
  const invalid = structuredClone(snapshot); invalid.edges[0].to = 'missing'
  assert.throws(() => validateSnapshot(invalid))
  const invalidType = structuredClone(snapshot); invalidType.nodes[0].type = 'unknown'
  assert.throws(() => validateSnapshot(invalidType))
})

test('manifests with the same path remain isolated between legacy multi-repository inputs', () => {
  const inputs = ['left', 'right'].map((side, index) => ({ repository: { ...repository, id: index + 10, fullName: `owner/${side}` }, commit: 'a'.repeat(40), paths: ['package.json'], files: [{ path: 'package.json', text: JSON.stringify({ dependencies: { [`${side}-only`]: '^1.0.0' } }) }] }))
  const snapshot = validateSnapshot(analyzeSources('legacy', inputs))
  const left = snapshot.nodes.find((n) => n.packageName === 'left-only'), right = snapshot.nodes.find((n) => n.packageName === 'right-only')
  assert.ok(snapshot.edges.some((e) => e.from === 'repo-10' && e.to === left.id))
  assert.ok(snapshot.edges.some((e) => e.from === 'repo-11' && e.to === right.id))
  assert.ok(!snapshot.edges.some((e) => e.from === 'repo-11' && e.to === left.id))
  assert.ok(!snapshot.edges.some((e) => e.from === 'repo-10' && e.to === right.id))
})
test('AI disabled makes no call; valid response enriches descriptions without changing graph', async () => {
  const snapshot = fixture(); let calls = 0
  await enrichWithAI(snapshot, { key: '', fetchImpl: async () => { calls++; throw Error() } })
  assert.equal(calls, 0); assert.equal(snapshot.meta.ai.status, 'disabled')
  const nodes = snapshot.nodes.map((n) => n.id), edges = JSON.stringify(snapshot.edges)
  const proof = snapshot.evidence[0], component = proof.componentIds[0]
  await enrichWithAI(snapshot, { key: 'test-key', fetchImpl: async (url, options) => {
    calls++
    const body = JSON.parse(options.body)
    assert.equal(url, 'https://integrate.api.nvidia.com/v1/chat/completions')
    assert.equal(options.headers.Authorization, 'Bearer test-key')
    assert.equal(body.chat_template_kwargs, undefined)
    assert.equal(body.stream, false)
    assert.equal(body.model, 'z-ai/glm-5.3-flash'); assert.equal(body.tools, undefined)
    assert.ok(body.messages.reduce((n, m) => n + m.content.length, 0) <= 24000)
    return Response.json({ model: 'z-ai/glm-5.3-flash', choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ summary: 'Резюме ограниченной выборки', components: [{ id: component, description: 'Описание по файлу', evidenceIds: [proof.id] }], recommendations: [{ title: 'Проверить модуль', severity: 'advice', componentIds: [component], evidenceIds: [proof.id], description: 'Наблюдение', impact: 'Возможное влияние', recommendation: 'Проверить вручную', conclusion: 'Гипотеза' }], limitations: ['Неполная выборка'] }) } }] })
  } })
  assert.equal(snapshot.meta.ai.provider, 'nvidia'); assert.equal(snapshot.meta.ai.actualModel, 'z-ai/glm-5.3-flash')
  assert.equal(calls, 1); assert.equal(snapshot.meta.ai.status, 'completed')
  assert.ok(snapshot.reports.some((r) => r.origin === 'ai'))
  assert.equal(snapshot.stats.find((stat) => stat.metric === 'reports').value, snapshot.reports.length)
  assert.deepEqual(snapshot.nodes.map((n) => n.id), nodes); assert.equal(JSON.stringify(snapshot.edges), edges)
  validateSnapshot(snapshot)
})
test('AI unknown IDs and invented evidence are dropped; invalid model, malformed and upstream failures fall back', async () => {
  const snapshot = fixture()
  await enrichWithAI(snapshot, { key: 'test', fetchImpl: async () => Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ summary: 'Summary', components: [{ id: 'invented', description: 'No', evidenceIds: ['fake'] }], recommendations: [], limitations: [] }) } }] }) })
  assert.equal(snapshot.meta.ai.discarded, 1)
  for (const status of [401, 402, 403, 429, 451, 500]) {
    const sample = fixture(); await enrichWithAI(sample, { key: 'test', fetchImpl: async () => new Response('', { status }) })
    assert.equal(sample.meta.ai.status, 'unavailable'); validateSnapshot(sample)
    assert.ok(sample.meta.ai.reason.includes(String(status)))
  }
  const malformed = fixture(); await enrichWithAI(malformed, { key: 'test', fetchImpl: async () => Response.json({ choices: [{ finish_reason: 'stop', message: { content: 'not json' } }] }) }); assert.equal(malformed.meta.ai.status, 'invalid_response')
  const transport = fixture(); await enrichWithAI(transport, { key: 'test', fetchImpl: async () => { throw Error('timeout') } }); assert.equal(transport.meta.ai.status, 'unavailable')
  const invalid = fixture(); await enrichWithAI(invalid, { key: 'test', model: 'https://other.example/model', fetchImpl: async () => { assert.fail('must not call invalid model') } }); assert.equal(invalid.meta.ai.status, 'unavailable')
})

test('AI assesses only existing findings with their own evidence and preserves scanner priority', async () => {
  const snapshot = fixture(), proof = snapshot.evidence[0]
  snapshot.reports.push({ id: 'tool-report', node: proof.componentIds[0], affected: proof.componentIds, severity: 'medium', title: 'Tool observation', evidence: [proof] })
  await enrichWithAI(snapshot, { key: 'test-key', fetchImpl: async (url, options) => {
    assert.ok(JSON.parse(JSON.parse(options.body).messages[1].content).findings.some(f => f.id === 'tool-report'))
    return Response.json({ model: 'test/model:free', choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ summary: 'Результаты проверок', components: [], recommendations: [], limitations: [], riskAssessments: [{ reportId: 'tool-report', severity: 'high', reason: 'Приоритет на основании указанного доказательства', evidenceIds: [proof.id] }, { reportId: 'invented', severity: 'critical', reason: 'Not real', evidenceIds: [proof.id] }] }) } }] })
  } })
  const report = snapshot.reports.find(r => r.id === 'tool-report')
  assert.equal(report.severity, 'high')
  assert.equal(report.riskAssessment.originalSeverity, 'medium')
  assert.equal(snapshot.meta.ai.discarded, 1)
})

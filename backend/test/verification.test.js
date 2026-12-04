import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeFindings, attachVerification, executionOutcome } from '../src/verification/report-adapters.js'
import { verifyRepository } from '../src/verification/runner.js'
import { archiveFixture } from './fixture-archive.js'
import { analyzeSources } from '../src/services/source-analysis.js'
import { validateSnapshot } from '../src/analysis/snapshot-validation.js'

const repository = { id: 22, fullName: 'owner/source', url: 'https://github.com/owner/source' }
test('scanner adapters retain file/priority but never persist secret values', () => {
  const findings = normalizeFindings('gitleaks', [{ File: 'config.js', StartLine: 3, RuleID: 'github-pat', Secret: 'never persist', Match: 'secret value' }])
  assert.equal(findings[0].severity, 'high')
  assert.equal(findings[0].file, 'config.js')
  assert.ok(!JSON.stringify(findings).includes('never persist'))
  assert.equal(normalizeFindings('osv', { results: [{ source: { path: '/work/package-lock.json' }, packages: [{ package: { name: 'pkg', version: '1' }, vulnerabilities: [{ id: 'TEST-1', database_specific: { severity: 'CRITICAL' } }] }] }] })[0].severity, 'critical')
})
test('environment errors are distinguished from failed assertions', () => {
  assert.equal(executionOutcome({ code: 1, output: 'MongoBinaryDownload getaddrinfo EAI_AGAIN' }, 'Тесты', '.').status, 'blocked')
  assert.equal(executionOutcome({ code: 1, output: 'AssertionError: expected 1 to equal 2' }, 'Тесты', '.').status, 'failed')
  assert.equal(executionOutcome({ code: 0 }, 'Тесты', '.').status, 'passed')
})
test('execution findings map to components of the right repository and pass snapshot contract', () => {
  const inputs = [repository, { ...repository, id: 33, fullName: 'owner/second' }].map(repository => ({ repository, commit: 'a'.repeat(40), paths: ['src/a.js'], files: [{ path: 'src/a.js', text: 'const x = 1;' }] }))
  const snapshot = analyzeSources('test', inputs)
  attachVerification(snapshot, { id: 'run-test', repositories: [{ repository: 'owner/second', repositoryId: 33, steps: [{ tool: 'semgrep', label: 'Semgrep', findings: [{ title: 'Finding', file: '/work/src/a.js', line: 1, severity: 'medium' }] }] }] })
  const report = snapshot.reports.at(-1)
  assert.ok(report.node.startsWith('repo-33'))
  assert.equal(report.runId, 'run-test')
  assert.equal(report.evidence[0].origin, 'verification')
  validateSnapshot(snapshot)
})
test('missing Docker returns an explicit unavailable result without downloading code', async t => {
  const previous = process.env.RUNNER_ENABLED; process.env.RUNNER_ENABLED = 'true'
  t.after(() => { process.env.RUNNER_ENABLED = previous })
  const result = await verifyRepository({ repository, commit: 'a'.repeat(40) }, { exec: async () => ({ code: 1 }), fetchImpl: async () => assert.fail('must not fetch') })
  assert.equal(result.steps[0].status, 'unavailable')
})
test('sandbox execution is bounded and cleaned after a failed archive preparation', async t => {
  const previous = process.env.RUNNER_ENABLED; process.env.RUNNER_ENABLED = 'true'
  t.after(() => { process.env.RUNNER_ENABLED = previous })
  const calls = []
  const result = await verifyRepository({ repository, commit: 'a'.repeat(40) }, {
    fetchImpl: async (_, options) => { assert.equal(options.headers, undefined); return new Response(archiveFixture({ 'test.js': 'test' })) },
    exec: async (command, args) => { calls.push(args); return args[0] === 'run' ? { code: 1, output: '', stderr: '' } : { code: 0, output: '', stderr: '' } },
  })
  assert.equal(result.steps[0].status, 'error')
  const run = calls.find(args => args[0] === 'run')
  assert.ok(run.includes('--read-only')); assert.ok(run.includes('--cap-drop=ALL')); assert.equal(run[run.indexOf('--network') + 1], 'none')
  assert.ok(!run.join(' ').includes('docker.sock')); assert.ok(!run.includes('--privileged'))
  assert.ok(calls.some(args => args[0] === 'volume' && args[1] === 'rm'))
  assert.ok(calls.some(args => args[0] === 'rm' && args[1] === '-f'))
})

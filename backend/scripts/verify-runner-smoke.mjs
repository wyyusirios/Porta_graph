import assert from 'node:assert/strict'
import { verifyRepository } from '../src/verification/runner.js'
import { archiveFixture } from '../test/fixture-archive.js'
const files = {
  'package.json': JSON.stringify({ name: 'runner-smoke', type: 'module', scripts: { test: 'node --test', build: 'node --check index.js', lint: 'node --check index.js' } }),
  'index.js': "export const value = 1; eval('1');",
  'smoke.test.js': "import test from 'node:test'; import assert from 'node:assert/strict'; test('passes',()=>assert.equal(1,1)); test('intentional failure',()=>assert.equal(1,2));",
}
const tar = archiveFixture(files)
const result = await verifyRepository({ repository: { id: 999, fullName: 'fixture/smoke', url: 'https://github.com/fixture/smoke' }, commit: 'a'.repeat(40), paths: Object.keys(files) }, { fetchImpl: async () => new Response(tar) })
for (const step of result.steps) console.log(JSON.stringify({ tool: step.tool, status: step.status, tests: step.tests, message: step.message }))
assert.equal(result.steps.find(s => s.tool === 'source').status, 'passed')
assert.equal(result.steps.find(s => s.tool === 'semgrep').status, 'issues')
assert.equal(result.steps.find(s => s.tool === 'gitleaks').status, 'passed')
assert.equal(result.steps.find(s => s.tool === 'build').status, 'passed')
assert.equal(result.steps.find(s => s.tool === 'test').status, 'failed')
assert.deepEqual(result.steps.find(s => s.tool === 'test').tests, { total: 2, passed: 1, failed: 1, skipped: 0 })
assert.equal(result.steps.find(s => s.tool === 'test').cases.length, 2)
assert.ok(result.steps.find(s => s.tool === 'test').cases.some(c => c.title === 'passes' && c.status === 'passed'))
assert.ok(result.steps.find(s => s.tool === 'test').cases.some(c => c.title === 'intentional failure' && c.status === 'failed'))
console.log('Real Docker smoke checks passed: scanners, test counts, failing test and successful build.')

import test from 'node:test'
import assert from 'node:assert/strict'
import { verificationSummary } from '../src/verificationSummary.js'
test('unsupported projects show no executions, not a fictional successful test count', () => {
  const result = verificationSummary([{ steps: [{ tool: 'source', status: 'passed', files: 200 }, { tool: 'gitleaks', status: 'passed' }, { tool: 'inspect', status: 'unsupported' }] }])
  assert.equal(result.executedChecks, 1)
  assert.equal(result.files, 200)
  assert.equal(result.counts.total, 0)
  assert.match(result.explanation, /не запускались/)
})
test('unknown counts and pending test results are explicitly distinguished', () => {
  assert.equal(verificationSummary([{ steps: [{ tool: 'test', status: 'passed', exitCode: 0 }] }]).unknown, true)
  assert.equal(verificationSummary([{ steps: [] }], true).waiting, true)
  const result = verificationSummary([{ steps: [{ tool: 'test', status: 'blocked', exitCode: 1, tests: { total: 30, passed: 4, failed: 26, skipped: 0 } }] }])
  assert.equal(result.counts.total, 30)
  assert.equal(result.executedChecks, 1)
})

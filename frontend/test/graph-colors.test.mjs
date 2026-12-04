import test from 'node:test'
import assert from 'node:assert/strict'
import { graphVisuals, reportsForNode, riskColors, typeColors } from '../src/graph/graphColors.js'
import { formatAge } from '../src/formatAge.js'

test('risk colors use highest reported priority, affected components and grouped packages without mutating graph', () => {
  assert.equal(riskColors.advice, '#38BDF8')
  assert.equal(riskColors.checked, '#4ADE80')
  assert.notEqual(riskColors.medium, riskColors.advice)
  const nodes = [{ id: 'db', type: 'database' }, { id: 'service', type: 'service' }, { id: 'clean', type: 'module' }, { id: 'group', synthetic: true, type: 'library', packages: [{ id: 'pkg' }] }]
  const reports = [{ id: 'a', node: 'service', affected: ['db'], severity: 'advice' }, { id: 'b', node: 'db', severity: 'critical' }, { id: 'c', node: 'pkg', severity: 'high' }, { id: 'unlinked', node: 'missing', severity: 'critical' }]
  const original = JSON.stringify({ nodes, reports })
  const types = graphVisuals(nodes, reports)
  assert.equal(types.get('db').color, typeColors.database)
  const risks = graphVisuals(nodes, reports, 'risks')
  assert.equal(risks.get('db').color, riskColors.critical)
  assert.equal(risks.get('db').count, 2)
  assert.equal(risks.get('service').risk, 'advice')
  assert.equal(risks.get('group').risk, 'high')
  assert.equal(risks.get('clean').risk, 'none')
  assert.equal(reportsForNode(nodes[3], reports).length, 1)
  assert.equal(JSON.stringify({ nodes, reports }), original)
})
test('elapsed time formats minutes as hours and minutes across boundaries', () => {
  const now = 100000000
  for (const [minutes, label] of [[0, 'только что'], [59, '59 мин назад'], [60, '1 ч назад'], [61, '1 ч 1 мин назад'], [422, '7 ч 2 мин назад'], [1440, '24 ч назад']]) assert.equal(formatAge(now - minutes * 60000, now), label)
  assert.equal(formatAge(null, now), 'готовый снимок')
  assert.equal(formatAge('invalid', now), 'готовый снимок')
  assert.equal(formatAge(now + 60000, now), 'только что')
})

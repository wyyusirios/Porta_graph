import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeGraph } from '../src/graph/normalizeGraph.js'
import { projectGraph } from '../src/graph/graphProjection.js'
import { layoutGraph, CARD_WIDTH, CARD_HEIGHT } from '../src/graph/graphLayout.js'
import { readFile } from 'node:fs/promises'

const snapshot = {
  meta: { kind: 'real', repository: { fullName: 'owner/repo' } },
  nodes: [
    { id: 'root', type: 'module', role: 'root', path: '.' },
    { id: 'a', type: 'module', name: 'Очень длинное название компонента с кириллицей', role: 'controller' },
    { id: 'b', type: 'mystery', name: 'Изолированный', role: 'unknown' },
    { id: 'test', type: 'infra', name: 'Тесты', role: 'test' },
    { id: 'pkg', type: 'library', packageName: '@scope/long-package-name', role: 'library' },
  ],
  edges: [
    { id: 'import', from: 'root', to: 'a', relationKind: 'import', evidence: { file: 'app.js', line: 1 } },
    { id: 'cycle', from: 'a', to: 'root', relationKind: 'import' },
    { id: 'dep1', from: 'root', to: 'pkg', relationKind: 'declared_dependency' },
    { id: 'dep2', from: 'a', to: 'pkg', relationKind: 'declared_dependency' },
  ],
}
test('legacy normalization preserves IDs and source snapshot, handles unknown types and names', () => {
  const original = JSON.stringify(snapshot)
  const graph = normalizeGraph(snapshot)
  assert.equal(graph.nodes[0].name, 'owner/repo')
  assert.equal(graph.nodes[2].type, 'module')
  assert.equal(graph.nodes[2].role, 'module')
  assert.equal(graph.nodes[4].name, '@scope/long-package-name')
  assert.deepEqual(graph.nodes.map((n) => n.id), snapshot.nodes.map((n) => n.id))
  assert.equal(JSON.stringify(snapshot), original)
})
test('projection groups declarations separately per owner; all mode restores exact graph', () => {
  const graph = normalizeGraph(snapshot), before = JSON.stringify(graph)
  const projected = projectGraph(graph)
  assert.equal(projected.nodes.filter((n) => n.synthetic).length, 2)
  assert.equal(projected.aggregated, 1)
  assert.equal(projected.hidden, 1)
  assert.deepEqual(projected.edges.filter((e) => e.synthetic).flatMap((e) => e.originalEdgeIds).sort(), ['dep1', 'dep2'])
  const full = projectGraph(graph, { libraries: 'all', service: true })
  assert.deepEqual(full.nodes, graph.nodes)
  assert.deepEqual(full.edges, graph.edges)
  assert.equal(JSON.stringify(graph), before)
  const hidden = projectGraph(graph, { libraries: 'hidden' })
  assert.ok(hidden.edges.every((edge) => hidden.nodes.some((n) => n.id === edge.from) && hidden.nodes.some((n) => n.id === edge.to)))
})
test('unknown or actual import relation to package is never dropped by aggregation', () => {
  const graph = normalizeGraph({ ...snapshot, edges: [...snapshot.edges, { id: 'actual', from: 'a', to: 'pkg', relationKind: 'import' }] })
  const projected = projectGraph(graph)
  assert.ok(projected.nodes.some((n) => n.id === 'pkg'))
  assert.ok(projected.edges.some((e) => e.id === 'actual'))
})
test('Dagre layout is deterministic, finite, non-overlapping with cycle and isolated node', () => {
  const graph = normalizeGraph(snapshot), before = JSON.stringify(graph)
  const first = layoutGraph(graph.nodes, graph.edges), second = layoutGraph([...graph.nodes].reverse(), [...graph.edges].reverse())
  assert.deepEqual(first, second)
  assert.equal(first.warning, null)
  for (const n of first.nodes) assert.ok(Number.isFinite(n.position.x) && Number.isFinite(n.position.y))
  for (let i = 0; i < first.nodes.length; i++) for (let j = i + 1; j < first.nodes.length; j++) {
    const a = first.nodes[i].position, b = first.nodes[j].position
    assert.ok(a.x + CARD_WIDTH <= b.x || b.x + CARD_WIDTH <= a.x || a.y + CARD_HEIGHT <= b.y || b.y + CARD_HEIGHT <= a.y)
  }
  assert.equal(JSON.stringify(graph), before)
  assert.equal(layoutGraph([{ id: 'single' }], []).nodes.length, 1)
  assert.deepEqual(layoutGraph([], []).nodes, [])
})

test('both saved demo schemas normalize and lay out without changing IDs or stored coordinates', async () => {
  for (const name of ['omega', 'shopflow']) {
    const snapshot = JSON.parse(await readFile(new URL(`../../backend/data/${name}.json`, import.meta.url), 'utf8'))
    const before = JSON.stringify(snapshot)
    const graph = normalizeGraph(snapshot)
    const full = projectGraph(graph, { libraries: 'all', service: true })
    const layout = layoutGraph(full.nodes, full.edges)
    assert.equal(layout.nodes.length, snapshot.nodes.length)
    assert.equal(layout.warning, null)
    assert.deepEqual(full.edges.map((e) => e.id), snapshot.edges.map((e) => e.id))
    assert.equal(JSON.stringify(snapshot), before)
  }
})

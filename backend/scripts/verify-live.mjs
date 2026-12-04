import { mkdirSync, writeFileSync } from 'node:fs'
import { loadRepository } from '../src/integrations/github-source.client.js'
import { analyzeSources } from '../src/services/source-analysis.js'
import { enrichWithAI } from '../src/integrations/ai.client.js'
import { validateSnapshot } from '../src/analysis/snapshot-validation.js'
import { normalizeGraph } from '../../frontend/src/graph/normalizeGraph.js'
import { projectGraph } from '../../frontend/src/graph/graphProjection.js'
import { layoutGraph } from '../../frontend/src/graph/graphLayout.js'

const directory = new URL('../bd/verification/', import.meta.url)
mkdirSync(directory, { recursive: true })
for (const url of process.argv.slice(2)) {
  const input = await loadRepository({ url })
  const snapshot = validateSnapshot(await enrichWithAI(analyzeSources(input.repository.fullName, [input])))
  const graph = normalizeGraph(snapshot), visible = projectGraph(graph), layout = layoutGraph(visible.nodes, visible.edges)
  const summary = { repository: input.repository.fullName, commitSha: input.commit, coverage: snapshot.meta.coverage, ai: snapshot.meta.ai,
    nodes: graph.nodes.length, edges: graph.edges.length, visibleNodes: visible.nodes.length, visibleEdges: visible.edges.length, aggregatedPackages: visible.aggregated,
    reports: snapshot.reports.length, warnings: snapshot.meta.warnings, names: graph.nodes.map((n) => ({ id: n.id, name: n.name, role: n.role })), layoutWarning: layout.warning }
  const file = input.repository.fullName.replaceAll('/', '--')
  writeFileSync(new URL(`${file}.json`, directory), JSON.stringify(snapshot, null, 2))
  writeFileSync(new URL(`${file}-summary.json`, directory), JSON.stringify(summary, null, 2))
  console.log(JSON.stringify(summary, null, 2))
}
